-- A student can read the current month's public standings, never the full roster.
create or replace function public.student_monthly_leaders()
returns table(academic_year integer, student_name text, score numeric, year_rank bigint)
language sql stable security definer set search_path=pg_catalog,public as $$
 with cycle as (
   select date_trunc('month',now() at time zone 'Asia/Kolkata')::date as period
   where public.my_role()='student' and public.allowed_google_session()
 ), roster as (
 select s.user_id,p.name,s.academic_year yr,
 coalesce(v.easy,0) e,coalesce(v.medium,0) m,coalesce(v.hard,0) h,
 coalesce(v.percentile,0) pct,coalesce(v.active_days,0) days,
 (select count(*)::int from coding_attendance a join coding_contests c on c.id=a.contest_id where a.student_id=s.user_id and c.contest_date>=period and c.contest_date<period+interval '1 month' and not (c.platform='LeetCode' and c.kind='External' and exists(select 1 from leetcode_monthly l where l.student_id=s.user_id and l.month=period))) + coalesce((select l.contests from leetcode_monthly l where l.student_id=s.user_id and l.month=period),0) attended
 from cycle cross join students s join profiles p on p.id=s.user_id left join coding_performance v on v.user_id=s.user_id and v.month=period
 where s.academic_year between 1 and 4
 ), scored as (
 select r.*,round(30*least(1.0,(e+m+h)::numeric/k.problem_targets[yr])+20*least(1.0,attended::numeric/k.contest_target)
 +20*coalesce((e+2.0*m+3.0*h)/nullif(3.0*(e+m+h),0),0)+20*pct/100+10*least(1.0,days::numeric/20),2) points
 from roster r cross join coding_scoring k
 ), placed as (
   select yr,name,points,
     dense_rank() over(partition by yr order by points desc) as standing,
     row_number() over(partition by yr order by points desc,user_id) as slot
   from scored where points>0
 )
 select yr,name,points,standing from placed where slot<=5 order by yr,slot
$$;
revoke all on function public.student_monthly_leaders() from public, anon;
grant execute on function public.student_monthly_leaders() to authenticated;
