-- One pair per academic year and section; existing individual assignments remain
-- unchanged until the HOD explicitly assigns a pair to that section.
create table public.section_mentor_assignments (
 academic_year int not null check(academic_year between 1 and 4),
 section text not null check(section=upper(btrim(section)) and length(section) between 1 and 10),
 mentor_one_id bigint not null references public.profiles(id) on delete restrict,
 mentor_two_id bigint not null references public.profiles(id) on delete restrict,
 primary key(academic_year,section), check(mentor_one_id<>mentor_two_id)
);
alter table public.section_mentor_assignments enable row level security;
revoke all on public.section_mentor_assignments from public,anon,authenticated;
grant select,insert,update on public.section_mentor_assignments to authenticated;
grant all on public.section_mentor_assignments to service_role;
create policy section_mentors_hod on public.section_mentor_assignments for all to authenticated
 using((select public.my_role())='hod' and (select public.allowed_google_session()))
 with check((select public.my_role())='hod' and (select public.allowed_google_session()));

alter table public.students add column secondary_mentor_id bigint references public.profiles(id) on delete set null;
create index students_secondary_mentor_idx on public.students(secondary_mentor_id);
create index students_section_year_idx on public.students(academic_year,upper(btrim(section)));
create index section_mentor_one_idx on public.section_mentor_assignments(mentor_one_id);
create index section_mentor_two_idx on public.section_mentor_assignments(mentor_two_id);

-- This trigger runs before the existing primary mentor role validator. The
-- pair is authoritative for configured sections, including future enrollments.
create function public.sync_student_section_mentors() returns trigger
language plpgsql security invoker set search_path=public as $$
declare pair public.section_mentor_assignments%rowtype;
begin
 select * into pair from public.section_mentor_assignments
 where academic_year=coalesce((new.semester+1)/2,new.enrollment_year) and section=upper(btrim(new.section));
 if found then
  new.mentor_id=pair.mentor_one_id;new.secondary_mentor_id=pair.mentor_two_id;
 else
  if tg_op='UPDATE' then
   if old.secondary_mentor_id is not null and new.mentor_id is not distinct from old.mentor_id then new.mentor_id=null;end if;
  end if;
  new.secondary_mentor_id=null;
 end if;
 return new;
end$$;
create trigger a_section_student_mentors before insert or update of semester,enrollment_year,section,mentor_id,secondary_mentor_id on public.students
 for each row execute function public.sync_student_section_mentors();

create function public.apply_section_mentors() returns trigger
language plpgsql security invoker set search_path=public as $$
begin
 if not exists(select 1 from public.profiles where id=new.mentor_one_id and role='faculty') or not exists(select 1 from public.profiles where id=new.mentor_two_id and role='faculty') then raise exception 'Two distinct faculty mentors required';end if;
 if tg_op='UPDATE' then
  if (old.academic_year,old.section) is distinct from (new.academic_year,new.section) then raise exception 'Section key cannot be changed';end if;
 end if;
 update public.students set mentor_id=new.mentor_one_id,secondary_mentor_id=new.mentor_two_id
 where academic_year=new.academic_year and upper(btrim(section))=new.section;
 return new;
end$$;
create trigger section_mentor_pair_apply after insert or update on public.section_mentor_assignments for each row execute function public.apply_section_mentors();
revoke all on function public.sync_student_section_mentors(),public.apply_section_mentors() from public,anon,authenticated;

-- Extend the central RLS checks used by achievements, assessments and activity.
create or replace function public.can_view_student(sid bigint) returns boolean language sql stable security definer set search_path=public as $$
 select my_role()='hod' or sid=my_id() or (my_role()='faculty' and exists(select 1 from students where user_id=sid and my_id() in (mentor_id,secondary_mentor_id)))
$$;
create or replace function public.can_manage_assessment(sid bigint) returns boolean language sql stable security definer set search_path=public as $$
 select my_role()='hod' or (my_role()='faculty' and can_view_student(sid))
$$;
alter policy profiles_read on public.profiles using(my_role()='hod' or id=my_id() or (role='student' and can_view_student(id)) or (role='faculty' and exists(select 1 from students where user_id=my_id() and profiles.id in (mentor_id,secondary_mentor_id))) or (role='faculty' and my_role()='faculty' and exists(select 1 from students where my_id() in (mentor_id,secondary_mentor_id) and profiles.id in (mentor_id,secondary_mentor_id))));
revoke all on function public.can_view_student(bigint),public.can_manage_assessment(bigint) from public,anon;
grant execute on function public.can_view_student(bigint),public.can_manage_assessment(bigint) to authenticated,service_role;


create or replace view public.student_analytics with(security_invoker=true) as
select s.user_id student_id,u.name,u.email,s.roll,s.semester,s.academic_year "year",s.section,s.mentor_id,case when s.secondary_mentor_id is not null then concat_ws(' / ',m.name,m2.name) else m.name end mentor,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='approved') approved,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='pending') pending,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='rejected') rejected,
 (select count(distinct category) from achievements a where a.student_id=s.user_id and a.status='approved') verified_categories,
 (select to_jsonb(a) from academic_assessments a where a.student_id=s.user_id order by a.semester desc limit 1) latest_assessment,
 coalesce((select sum(minutes) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) practice_minutes_30d,
 coalesce((select sum(problems) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) problems_30d,
 (select count(*) from github_events e where e.student_id=s.user_id and e.occurred_at>=now()-interval '30 days') github_events_30d,s.secondary_mentor_id
from students s join profiles u on u.id=s.user_id left join profiles m on m.id=s.mentor_id left join profiles m2 on m2.id=s.secondary_mentor_id;

create or replace function public.analytics_dashboard(p_year int default null,p_semester int default null,p_mentor bigint default null,p_student bigint default null,p_search text default '',p_offset int default 0,p_limit int default 25) returns jsonb
language plpgsql security invoker set search_path=public as $$declare result jsonb;begin
 if not allowed_google_session() or my_role() is null then raise exception 'Access denied';end if;
 if p_limit not between 1 and 100 or p_offset<0 or length(p_search)>100 or (p_year is not null and p_year not between 1 and 4) or (p_semester is not null and p_semester not between 1 and 8) then raise exception 'Invalid filters';end if;
 with filtered as materialized(select * from student_analytics where (p_year is null or "year"=p_year) and (p_semester is null or semester=p_semester) and (p_mentor is null or mentor_id=p_mentor or secondary_mentor_id=p_mentor) and (p_student is null or student_id=p_student) and strpos(lower(name||' '||roll||' '||email),lower(coalesce(p_search,'')))>0),
 years as(select y."year",count(f.student_id) students,coalesce(sum(f.approved),0) approved from generate_series(1,4) y("year") left join filtered f on f."year"=y."year" group by y."year"),
 mentors as(select mentor_id,coalesce(mentor,'Unassigned') mentor,count(*) students,coalesce(sum(approved),0) approved,coalesce(sum(pending),0) pending from filtered group by mentor_id,mentor order by count(*) desc,mentor limit 20),
 categories as(select a.category,count(*) approved from achievements a join filtered f on f.student_id=a.student_id where a.status='approved' group by a.category order by approved desc,a.category),
 page as(select * from filtered order by semester,name,student_id limit p_limit offset p_offset)
 select jsonb_build_object('total',(select count(*) from filtered),'summary',(select jsonb_build_object('students',count(*),'approved',coalesce(sum(approved),0),'pending',coalesce(sum(pending),0),'rejected',coalesce(sum(rejected),0),'unassigned',count(*) filter(where mentor_id is null),'practice_minutes_30d',coalesce(sum(practice_minutes_30d),0),'problems_30d',coalesce(sum(problems_30d),0),'github_events_30d',coalesce(sum(github_events_30d),0)) from filtered),
 'years',coalesce((select jsonb_agg(to_jsonb(y) order by "year") from years y),'[]'::jsonb),'mentors',coalesce((select jsonb_agg(to_jsonb(m)) from mentors m),'[]'::jsonb),'categories',coalesce((select jsonb_agg(to_jsonb(c)) from categories c),'[]'::jsonb),'records',coalesce((select jsonb_agg(to_jsonb(p)) from page p),'[]'::jsonb)) into result;return result;
end$$;
create or replace function public.export_report(p_kind text,p_year int default null,p_semester int default null,p_mentor bigint default null,p_student bigint default null,p_search text default '') returns setof jsonb
language plpgsql security invoker set search_path=public as $$begin
 if not allowed_google_session() or my_role() is null then raise exception 'Access denied';end if;
 if p_kind not in ('students','achievements','assessments','self-study','github') or length(p_search)>100 or (p_year is not null and p_year not between 1 and 4) or (p_semester is not null and p_semester not between 1 and 8) then raise exception 'Invalid report filters';end if;
 return query with filtered as materialized(select * from student_analytics where (p_year is null or "year"=p_year) and (p_semester is null or semester=p_semester) and (p_mentor is null or mentor_id=p_mentor or secondary_mentor_id=p_mentor) and (p_student is null or student_id=p_student) and strpos(lower(name||' '||roll||' '||email),lower(coalesce(p_search,'')))>0),
 rows as(
 select f.student_id sort_student,f.student_id sort_id,to_jsonb(f)-'latest_assessment' data from filtered f where p_kind='students'
 union all
 select f.student_id,a.id,jsonb_build_object('student_id',f.student_id,'name',f.name,'roll',f.roll,'semester',a.semester,'category',a.category,'subcategory',a.subcategory,'event_level',a.event_level,'title',a.title,'organization',a.organization,'activity_date',a.activity_date,'status',a.status,'review_note',a.review_note) from achievements a join filtered f on f.student_id=a.student_id where p_kind='achievements'
 union all
 select f.student_id,a.id,to_jsonb(a)||jsonb_build_object('name',f.name,'roll',f.roll) from academic_assessments a join filtered f on f.student_id=a.student_id where p_kind='assessments'
 union all
 select f.student_id,a.id,jsonb_build_object('student_id',f.student_id,'name',f.name,'roll',f.roll,'platform',a.platform,'activity_date',a.activity_date,'minutes',a.minutes,'problems',a.problems,'topic',a.topic,'note',a.note,'source','self-reported') from study_activities a join filtered f on f.student_id=a.student_id where p_kind='self-study'
 union all
 select f.student_id,f.student_id,jsonb_build_object('student_id',f.student_id,'name',f.name,'roll',f.roll,'username',g.username,'public_repos',g.public_repos,'followers',g.followers,'last_synced_at',g.last_synced_at,'cached_public_events_30d',f.github_events_30d,'source','limited public snapshot') from github_sync_state g join filtered f on f.student_id=g.student_id where p_kind='github')
 select data from rows order by sort_student,sort_id limit 5001;
end$$;
revoke all on function public.analytics_dashboard(int,int,bigint,bigint,text,int,int),public.export_report(text,int,int,bigint,bigint,text) from public;
grant execute on function public.analytics_dashboard(int,int,bigint,bigint,text,int,int),public.export_report(text,int,int,bigint,bigint,text) to authenticated;
