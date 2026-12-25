-- Invoker views/functions preserve the caller's RLS, including the Google gate.
create view public.student_analytics with(security_invoker=true) as
select s.user_id student_id,u.name,u.email,s.roll,s.semester,((s.semester+1)/2) "year",s.section,s.mentor_id,m.name mentor,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='approved') approved,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='pending') pending,
 (select count(*) from achievements a where a.student_id=s.user_id and a.status='rejected') rejected,
 (select count(distinct category) from achievements a where a.student_id=s.user_id and a.status='approved') verified_categories,
 (select to_jsonb(a) from academic_assessments a where a.student_id=s.user_id order by a.semester desc limit 1) latest_assessment,
 coalesce((select sum(minutes) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) practice_minutes_30d,
 coalesce((select sum(problems) from study_activities a where a.student_id=s.user_id and a.activity_date>=((now() at time zone 'Asia/Kolkata')::date-29)),0) problems_30d,
 (select count(*) from github_events e where e.student_id=s.user_id and e.occurred_at>=now()-interval '30 days') github_events_30d
from students s join profiles u on u.id=s.user_id left join profiles m on m.id=s.mentor_id;
grant select on public.student_analytics to authenticated,service_role;
revoke all on public.student_analytics from anon;
create function public.analytics_dashboard(p_year int default null,p_semester int default null,p_mentor bigint default null,p_student bigint default null,p_search text default '',p_offset int default 0,p_limit int default 25) returns jsonb
language plpgsql security invoker set search_path=public as $$declare result jsonb;begin
 if not allowed_google_session() or my_role() is null then raise exception 'Access denied';end if;
 if p_limit not between 1 and 100 or p_offset<0 or length(p_search)>100 or (p_year is not null and p_year not between 1 and 4) or (p_semester is not null and p_semester not between 1 and 8) then raise exception 'Invalid filters';end if;
 with filtered as materialized(select * from student_analytics where (p_year is null or "year"=p_year) and (p_semester is null or semester=p_semester) and (p_mentor is null or mentor_id=p_mentor) and (p_student is null or student_id=p_student) and strpos(lower(name||' '||roll||' '||email),lower(coalesce(p_search,'')))>0),
 years as(select y."year",count(f.student_id) students,coalesce(sum(f.approved),0) approved from generate_series(1,4) y("year") left join filtered f on f."year"=y."year" group by y."year"),
 mentors as(select mentor_id,coalesce(mentor,'Unassigned') mentor,count(*) students,coalesce(sum(approved),0) approved,coalesce(sum(pending),0) pending from filtered group by mentor_id,mentor order by count(*) desc,mentor limit 20),
 categories as(select a.category,count(*) approved from achievements a join filtered f on f.student_id=a.student_id where a.status='approved' group by a.category order by approved desc,a.category),
 page as(select * from filtered order by semester,name,student_id limit p_limit offset p_offset)
 select jsonb_build_object('total',(select count(*) from filtered),'summary',(select jsonb_build_object('students',count(*),'approved',coalesce(sum(approved),0),'pending',coalesce(sum(pending),0),'rejected',coalesce(sum(rejected),0),'unassigned',count(*) filter(where mentor_id is null),'practice_minutes_30d',coalesce(sum(practice_minutes_30d),0),'problems_30d',coalesce(sum(problems_30d),0),'github_events_30d',coalesce(sum(github_events_30d),0)) from filtered),
 'years',coalesce((select jsonb_agg(to_jsonb(y) order by "year") from years y),'[]'::jsonb),'mentors',coalesce((select jsonb_agg(to_jsonb(m)) from mentors m),'[]'::jsonb),'categories',coalesce((select jsonb_agg(to_jsonb(c)) from categories c),'[]'::jsonb),'records',coalesce((select jsonb_agg(to_jsonb(p)) from page p),'[]'::jsonb)) into result;return result;
end$$;
create function public.export_report(p_kind text,p_year int default null,p_semester int default null,p_mentor bigint default null,p_student bigint default null,p_search text default '') returns setof jsonb
language plpgsql security invoker set search_path=public as $$begin
 if not allowed_google_session() or my_role() is null then raise exception 'Access denied';end if;
 if p_kind not in ('students','achievements','assessments','self-study','github') or length(p_search)>100 or (p_year is not null and p_year not between 1 and 4) or (p_semester is not null and p_semester not between 1 and 8) then raise exception 'Invalid report filters';end if;
 return query with filtered as materialized(select * from student_analytics where (p_year is null or "year"=p_year) and (p_semester is null or semester=p_semester) and (p_mentor is null or mentor_id=p_mentor) and (p_student is null or student_id=p_student) and strpos(lower(name||' '||roll||' '||email),lower(coalesce(p_search,'')))>0),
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
create index achievements_status_student_idx on public.achievements(student_id,status,category);
create index study_recent_idx on public.study_activities(student_id,activity_date desc);
