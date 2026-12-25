-- Preserve the source academic year while students select their own semester.
alter table public.students alter column semester drop not null;
alter table public.students add column enrollment_year int check(enrollment_year between 1 and 4);
alter table public.students add constraint student_year_or_semester check(semester is not null or enrollment_year is not null);
alter table public.students add column academic_year int generated always as (coalesce((semester+1)/2,enrollment_year)) stored;

create or replace function public.allowed_google_session() returns boolean language sql stable security definer set search_path=public as $$
 select (public.google_identity_session() or (public.password_identity_session() and exists(
 select 1 from auth.users u where u.id=auth.uid() and coalesce(u.raw_app_meta_data->'must_change_password','false'::jsonb)<>'true'::jsonb)))
 and not exists(select 1 from students s where s.user_id=my_id() and s.semester is null)
$$;
create function public.student_enrollment() returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('semester',s.semester,'academic_year',s.academic_year)
 from students s where s.user_id=my_id() and my_role()='student' and can_authenticate_session()
$$;
create function public.complete_student_enrollment(selected_semester int) returns boolean language plpgsql security definer set search_path=public as $$begin
 if not can_authenticate_session() or my_role() is distinct from 'student' then raise exception 'Student account required';end if;
 update students set semester=selected_semester where user_id=my_id() and semester is null and selected_semester between 1 and 8 and (selected_semester+1)/2=enrollment_year;
 if not found then raise exception 'Choose a semester in your enrolled academic year';end if;
 return true;
end$$;
revoke all on function public.student_enrollment(),public.complete_student_enrollment(int) from public,anon;
grant execute on function public.student_enrollment(),public.complete_student_enrollment(int) to authenticated;

-- Atomically write application profile and student fields under the caller's RLS.
create or replace function public.save_person(payload jsonb, target_id bigint default null) returns bigint
language plpgsql security invoker set search_path=public as $$
declare pid bigint; target_role text;
begin
 if my_role()<>'hod' then raise exception 'HOD required'; end if;
 target_role=payload->>'role';
 if target_role not in ('student','faculty') then raise exception 'Invalid role';end if;
 if target_id is null then
  insert into profiles(auth_id,name,email,role) values((payload->>'auth_id')::uuid,payload->>'name',payload->>'email',target_role) returning id into pid;
 else
  update profiles set name=payload->>'name',email=payload->>'email' where id=target_id and role=target_role returning id into pid;
  if pid is null then raise exception 'Profile not found';end if;
 end if;
 if target_role='student' then
  insert into students(user_id,roll,semester,section,mentor_id,enrollment_year) values(pid,payload->>'roll',(payload->>'semester')::int,payload->>'section',(payload->>'mentor_id')::bigint,(payload->>'academic_year')::int)
  on conflict(user_id) do update set roll=excluded.roll,semester=excluded.semester,section=excluded.section,mentor_id=excluded.mentor_id,enrollment_year=coalesce(excluded.enrollment_year,students.enrollment_year);
 end if;
 return pid;
end$$;
revoke all on function public.save_person(jsonb,bigint) from public;
grant execute on function public.save_person(jsonb,bigint) to authenticated;

create or replace view public.student_analytics with(security_invoker=true) as
select s.user_id student_id,u.name,u.email,s.roll,s.semester,s.academic_year "year",s.section,s.mentor_id,m.name mentor,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='approved') approved,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='pending') pending,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='rejected') rejected,
 (select count(distinct category) from achievements a where a.student_id=s.user_id and a.status='approved') verified_categories,
 (select to_jsonb(a) from academic_assessments a where a.student_id=s.user_id order by a.semester desc limit 1) latest_assessment,
 coalesce((select sum(minutes) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) practice_minutes_30d,
 coalesce((select sum(problems) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) problems_30d,
 (select count(*) from github_events e where e.student_id=s.user_id and e.occurred_at>=now()-interval '30 days') github_events_30d
from students s join profiles u on u.id=s.user_id left join profiles m on m.id=s.mentor_id;

create or replace view public.coding_performance with(security_invoker=true) as
 with effective as (
 select m.student_id,m.month,m.platform,m.easy,m.medium,m.hard,m.rating,m.global_rank,m.ranked_users,m.active_days from public.coding_monthly m
 where m.platform<>'LeetCode' or not exists(select 1 from public.leetcode_monthly l where l.student_id=m.student_id and l.month=m.month)
 union all
 select student_id,month,'LeetCode',easy,medium,hard,rating,global_rank,ranked_users,active_days from public.leetcode_monthly
 ) select s.user_id,s.roll,p.name,s.academic_year as academic_year,m.month,
 coalesce(sum(m.easy),0)::int easy,coalesce(sum(m.medium),0)::int medium,coalesce(sum(m.hard),0)::int hard,
 max(m.rating) filter(where m.platform='LeetCode') rating,min(m.global_rank) filter(where m.platform='LeetCode') global_rank,
 coalesce(max(m.active_days),0) active_days,
 coalesce(max(100.0*(m.ranked_users-m.global_rank+1)/nullif(m.ranked_users,0)) filter(where m.platform='LeetCode'),0)::numeric percentile,
 coalesce(sum(m.easy+m.medium+m.hard) filter(where m.platform='LeetCode'),0)::int leetcode_problems
 from public.students s join public.profiles p on p.id=s.user_id join effective m on m.student_id=s.user_id group by s.user_id,s.roll,p.name,s.semester,s.academic_year,m.month;

create or replace function public.coding_leaderboard(period date) returns table(
 student_id bigint, register_no text, student_name text, academic_year int, contests int,
 easy int, medium int, hard int, rating int, global_rank int, leetcode_problems int,
 score numeric, level text, year_rank bigint
) language sql stable security definer set search_path=public as $$
 with roster as (
 select s.user_id,s.roll,p.name,s.academic_year yr,
 coalesce(v.easy,0) e,coalesce(v.medium,0) m,coalesce(v.hard,0) h,v.rating,v.global_rank,
 coalesce(v.leetcode_problems,0) lc,coalesce(v.percentile,0) pct,coalesce(v.active_days,0) days,
 (select count(*)::int from coding_attendance a join coding_contests c on c.id=a.contest_id where a.student_id=s.user_id and c.contest_date>=period and c.contest_date<period+interval '1 month' and not (c.platform='LeetCode' and c.kind='External' and exists(select 1 from leetcode_monthly l where l.student_id=s.user_id and l.month=period))) + coalesce((select l.contests from leetcode_monthly l where l.student_id=s.user_id and l.month=period),0) attended
 from students s join profiles p on p.id=s.user_id left join coding_performance v on v.user_id=s.user_id and v.month=period
 where public.allowed_google_session() and (my_role() in ('hod','student') or can_view_student(s.user_id))
 ), scored as (
 select r.*,round(30*least(1.0,(e+m+h)::numeric/k.problem_targets[yr])+20*least(1.0,attended::numeric/k.contest_target)
 +20*coalesce((e+2.0*m+3.0*h)/nullif(3.0*(e+m+h),0),0)+20*pct/100+10*least(1.0,days::numeric/20),2) points,k.l2,k.l3,k.l4
 from roster r cross join coding_scoring k
 ), ranked as (
 select *,dense_rank() over(partition by yr order by points desc) pos from scored
 ) select user_id,roll,name,yr,attended,e,m,h,rating,global_rank,lc,points,
 case when points>=l4 then 'L4 – Advanced' when points>=l3 then 'L3 – Intermediate' when points>=l2 then 'L2 – Developing' else 'L1 – Beginner' end,pos
 from ranked where my_role()<>'student' or user_id=my_id() order by points desc,user_id
$$;
revoke all on function public.coding_leaderboard(date) from public,anon;
grant execute on function public.coding_leaderboard(date) to authenticated;

create or replace function public.coding_eligible(cid bigint,sid bigint) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from coding_contests c join students s on s.user_id=sid where c.id=cid and c.academic_year=s.academic_year and c.contest_date<=(now() at time zone 'Asia/Kolkata')::date)
$$;
revoke all on function public.coding_eligible(bigint,bigint) from public,anon;
grant execute on function public.coding_eligible(bigint,bigint) to authenticated;

alter policy contest_read on public.coding_contests using(my_role()='hod' or exists(select 1 from public.students s where s.academic_year=coding_contests.academic_year and public.can_view_student(s.user_id)));
create function public.require_assessment_semester() returns trigger language plpgsql set search_path=public as $$begin
 if exists(select 1 from students where user_id=new.student_id and semester is null) then raise exception 'Student must choose their semester first';end if;
 return new;
end$$;
create trigger require_assessment_semester before insert or update on public.academic_assessments for each row execute function public.require_assessment_semester();
