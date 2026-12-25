create table public.coding_contests (
 id bigint generated always as identity primary key,
 title text not null check(length(trim(title)) between 2 and 150),
 academic_year int not null check(academic_year between 1 and 4),
 contest_date date not null, platform text not null check(length(platform) between 1 and 50),
 topic text not null check(length(trim(topic)) between 2 and 200),
 kind text not null check(kind in ('Internal','External')),
 unique(academic_year,contest_date,title)
);
create table public.coding_monthly (
 student_id bigint not null references public.students(user_id) on delete cascade,
 month date not null check(extract(day from month)=1),
 platform text not null check(length(platform) between 1 and 50),
 easy int not null default 0 check(easy between 0 and 10000),
 medium int not null default 0 check(medium between 0 and 10000),
 hard int not null default 0 check(hard between 0 and 10000),
 rating int check(rating between 0 and 100000),
 global_rank int check(global_rank>0),
 ranked_users int check(ranked_users>0),
 active_days int not null default 0 check(active_days between 0 and 31),
 primary key(student_id,month,platform),
 check((global_rank is null and ranked_users is null) or (global_rank is not null and ranked_users is not null and global_rank<=ranked_users)),
 check(active_days<=extract(day from month+interval '1 month - 1 day'))
);
create table public.coding_attendance (
 contest_id bigint not null references public.coding_contests(id) on delete cascade,
 student_id bigint not null references public.students(user_id) on delete cascade,
 primary key(contest_id,student_id)
);
create table public.coding_scoring (
 id int primary key check(id=1), l2 int not null default 25, l3 int not null default 50, l4 int not null default 75,
 problem_targets int[] not null default array[5,7,9,9], contest_target int not null default 2 check(contest_target between 1 and 30),
 check(0<l2 and l2<l3 and l3<l4 and l4<=100),
 check(cardinality(problem_targets)=4 and array_position(problem_targets,null) is null and 1<=all(problem_targets) and 1000>=all(problem_targets))
);
insert into public.coding_scoring(id) values(1);
create index coding_month_idx on public.coding_monthly(month,student_id);
create index coding_attendance_student_idx on public.coding_attendance(student_id);
create index coding_contest_year_date_idx on public.coding_contests(academic_year,contest_date);
create function public.coding_eligible(cid bigint,sid bigint) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from coding_contests c join students s on s.user_id=sid where c.id=cid and c.academic_year=(s.semester+1)/2 and c.contest_date<=(now() at time zone 'Asia/Kolkata')::date)
$$;
revoke all on function public.coding_eligible(bigint,bigint) from public,anon;
grant execute on function public.coding_eligible(bigint,bigint) to authenticated;
do $$declare t text;begin
 foreach t in array array['coding_contests','coding_monthly','coding_attendance','coding_scoring'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy coding_gate on public.%I as restrictive for all to authenticated using((select public.allowed_google_session())) with check((select public.allowed_google_session()))',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end$$;
create policy contest_read on public.coding_contests for select to authenticated using(my_role()='hod' or exists(select 1 from public.students s where (s.semester+1)/2=academic_year and public.can_view_student(s.user_id)));
create policy contest_hod on public.coding_contests for all to authenticated using(my_role()='hod') with check(my_role()='hod');
create policy monthly_read on public.coding_monthly for select to authenticated using(can_view_student(student_id));
create policy monthly_write on public.coding_monthly for all to authenticated using(my_role()='student' and student_id=my_id()) with check(my_role()='student' and student_id=my_id() and month<=date_trunc('month',now() at time zone 'Asia/Kolkata')::date);
create policy attendance_read on public.coding_attendance for select to authenticated using(can_view_student(student_id));
create policy attendance_owner on public.coding_attendance for all to authenticated using(my_role()='student' and student_id=my_id()) with check(my_role()='student' and student_id=my_id() and coding_eligible(contest_id,student_id));
create policy scoring_read on public.coding_scoring for select to authenticated using(true);
create policy scoring_hod on public.coding_scoring for update to authenticated using(my_role()='hod') with check(my_role()='hod');
grant usage,select on sequence public.coding_contests_id_seq to authenticated,service_role;
-- Monthly performance, computed from student-reported platform totals and attendance.
create view public.coding_performance with(security_invoker=true) as
 select s.user_id,s.roll,p.name,(s.semester+1)/2 as academic_year,m.month,
 coalesce(sum(m.easy),0)::int easy,coalesce(sum(m.medium),0)::int medium,coalesce(sum(m.hard),0)::int hard,
 max(m.rating) filter(where m.platform='LeetCode') rating,min(m.global_rank) filter(where m.platform='LeetCode') global_rank,
 coalesce(max(m.active_days),0) active_days,
 coalesce(max(100.0*(m.ranked_users-m.global_rank+1)/nullif(m.ranked_users,0)) filter(where m.platform='LeetCode'),0)::numeric percentile,
 coalesce(sum(m.easy+m.medium+m.hard) filter(where m.platform='LeetCode'),0)::int leetcode_problems
 from public.students s join public.profiles p on p.id=s.user_id join public.coding_monthly m on m.student_id=s.user_id group by s.user_id,s.roll,p.name,s.semester,m.month;
grant select on public.coding_performance to authenticated,service_role;
-- Compute a ranked monthly roster centrally. The only student-visible named row is their own.
create function public.coding_leaderboard(period date) returns table(
 student_id bigint, register_no text, student_name text, academic_year int, contests int,
 easy int, medium int, hard int, rating int, global_rank int, leetcode_problems int,
 score numeric, level text, year_rank bigint
) language sql stable security definer set search_path=public as $$
 with roster as (
 select s.user_id,s.roll,p.name,(s.semester+1)/2 yr,
 coalesce(v.easy,0) e,coalesce(v.medium,0) m,coalesce(v.hard,0) h,v.rating,v.global_rank,
 coalesce(v.leetcode_problems,0) lc,coalesce(v.percentile,0) pct,coalesce(v.active_days,0) days,
 (select count(*)::int from coding_attendance a join coding_contests c on c.id=a.contest_id where a.student_id=s.user_id and c.contest_date>=period and c.contest_date<period+interval '1 month') attended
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
