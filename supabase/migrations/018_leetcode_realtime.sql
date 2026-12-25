-- Synced monthly values are authoritative only for months returned by an authorized feed.
create table public.leetcode_monthly (
 student_id bigint not null references public.students(user_id) on delete cascade,
 month date not null check(extract(day from month)=1), username text not null,
 easy int not null check(easy between 0 and 10000), medium int not null check(medium between 0 and 10000), hard int not null check(hard between 0 and 10000),
 rating int check(rating between 0 and 100000), global_rank int check(global_rank>0), ranked_users int check(ranked_users>0),
 active_days int not null check(active_days between 0 and 31), contests int not null check(contests between 0 and 100),
 synced_at timestamptz not null default now(), primary key(student_id,month),
 check((global_rank is null and ranked_users is null) or (global_rank is not null and ranked_users is not null and global_rank<=ranked_users)),
 check(active_days<=extract(day from month+interval '1 month - 1 day'))
);
create table public.leetcode_sync_state (
 student_id bigint primary key references public.students(user_id) on delete cascade,
 username text not null, last_attempt_at timestamptz, last_synced_at timestamptz, claim_id uuid, status text not null default 'pending' check(status in ('pending','syncing','synced','failed'))
);
create table public.coding_revision(id int primary key check(id=1), revision bigint not null default 0);
insert into public.coding_revision(id) values(1);
alter table public.leetcode_monthly enable row level security;
alter table public.leetcode_sync_state enable row level security;
alter table public.coding_revision enable row level security;
create policy lc_month_read on public.leetcode_monthly for select to authenticated using(public.allowed_google_session() and public.can_view_student(student_id));
create policy lc_state_read on public.leetcode_sync_state for select to authenticated using(public.allowed_google_session() and public.can_view_student(student_id));
create policy revision_read on public.coding_revision for select to authenticated using(public.allowed_google_session());
revoke all on public.leetcode_monthly,public.leetcode_sync_state,public.coding_revision from anon,authenticated;
grant select on public.leetcode_monthly,public.leetcode_sync_state,public.coding_revision to authenticated;
grant all on public.leetcode_monthly,public.leetcode_sync_state,public.coding_revision to service_role;
-- Only a revision counter is sent over Realtime, including when a peer's rank changes.
create function public.bump_coding_revision() returns trigger language plpgsql security definer set search_path=public as $$begin
 update coding_revision set revision=revision+1 where id=1;return null;
end$$;
do $$declare t text;begin
 foreach t in array array['coding_monthly','coding_attendance','coding_contests','coding_scoring','leetcode_monthly','leetcode_sync_state','students','profiles','study_accounts'] loop
 execute format('create trigger coding_revision_change after insert or update or delete on public.%I for each statement execute function public.bump_coding_revision()',t);
 end loop;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='coding_revision') then
 alter publication supabase_realtime add table public.coding_revision;
 end if;
end$$;
-- Preserve history on disconnect; a previously synced month remains historical evidence.
create function public.claim_leetcode_sync(sid bigint default null) returns jsonb language plpgsql security definer set search_path=public as $$
 declare candidate record; token uuid;begin
 select a.student_id,a.username into candidate from study_accounts a left join leetcode_sync_state st on st.student_id=a.student_id
 where a.platform='LeetCode' and (sid is null or a.student_id=sid)
 and (st.last_attempt_at is null or st.last_attempt_at<now()-interval '6 hours')
 order by st.last_attempt_at nulls first,a.student_id limit 1 for update of a skip locked;
 if not found then return null;end if;
 token=gen_random_uuid();
 insert into leetcode_sync_state(student_id,username,last_attempt_at,claim_id,status) values(candidate.student_id,candidate.username,now(),token,'syncing')
 on conflict(student_id) do update set username=excluded.username,last_attempt_at=excluded.last_attempt_at,claim_id=excluded.claim_id,status='syncing';
 return jsonb_build_object('student_id',candidate.student_id,'username',candidate.username,'claim_id',token);
end$$;
create function public.complete_leetcode_sync(sid bigint,claim uuid,login text,metrics jsonb) returns boolean language plpgsql security definer set search_path=public as $$begin
 -- Lock the connected account first, in the same order as the claim function.
 perform 1 from study_accounts where student_id=sid and platform='LeetCode' and username=login for update;
 if not found then return false;end if;
 perform 1 from leetcode_sync_state where student_id=sid and claim_id=claim and username=login for update;
 if not found then return false;end if;
 if jsonb_typeof(metrics)<>'object' or (metrics->>'month')::date<>date_trunc('month',now() at time zone 'Asia/Kolkata')::date then raise exception 'Invalid month';end if;
 insert into leetcode_monthly(student_id,month,username,easy,medium,hard,rating,global_rank,ranked_users,active_days,contests)
 values(sid,(metrics->>'month')::date,login,(metrics->>'easy')::int,(metrics->>'medium')::int,(metrics->>'hard')::int,(metrics->>'rating')::int,(metrics->>'global_rank')::int,(metrics->>'ranked_users')::int,(metrics->>'active_days')::int,(metrics->>'contests')::int)
 on conflict(student_id,month) do update set username=excluded.username,easy=excluded.easy,medium=excluded.medium,hard=excluded.hard,rating=excluded.rating,global_rank=excluded.global_rank,ranked_users=excluded.ranked_users,active_days=excluded.active_days,contests=excluded.contests,synced_at=now();
 update leetcode_sync_state set status='synced',last_synced_at=now(),claim_id=null where student_id=sid;return true;
end$$;
revoke all on function public.claim_leetcode_sync(bigint),public.complete_leetcode_sync(bigint,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.claim_leetcode_sync(bigint),public.complete_leetcode_sync(bigint,uuid,text,jsonb) to service_role;
create or replace view public.coding_performance with(security_invoker=true) as
 with effective as (
 select m.student_id,m.month,m.platform,m.easy,m.medium,m.hard,m.rating,m.global_rank,m.ranked_users,m.active_days from public.coding_monthly m
 where m.platform<>'LeetCode' or not exists(select 1 from public.leetcode_monthly l where l.student_id=m.student_id and l.month=m.month)
 union all
 select student_id,month,'LeetCode',easy,medium,hard,rating,global_rank,ranked_users,active_days from public.leetcode_monthly
 ) select s.user_id,s.roll,p.name,(s.semester+1)/2 as academic_year,m.month,
 coalesce(sum(m.easy),0)::int easy,coalesce(sum(m.medium),0)::int medium,coalesce(sum(m.hard),0)::int hard,
 max(m.rating) filter(where m.platform='LeetCode') rating,min(m.global_rank) filter(where m.platform='LeetCode') global_rank,
 coalesce(max(m.active_days),0) active_days,
 coalesce(max(100.0*(m.ranked_users-m.global_rank+1)/nullif(m.ranked_users,0)) filter(where m.platform='LeetCode'),0)::numeric percentile,
 coalesce(sum(m.easy+m.medium+m.hard) filter(where m.platform='LeetCode'),0)::int leetcode_problems
 from public.students s join public.profiles p on p.id=s.user_id join effective m on m.student_id=s.user_id group by s.user_id,s.roll,p.name,s.semester,m.month;

create or replace function public.coding_leaderboard(period date) returns table(
 student_id bigint, register_no text, student_name text, academic_year int, contests int,
 easy int, medium int, hard int, rating int, global_rank int, leetcode_problems int,
 score numeric, level text, year_rank bigint
) language sql stable security definer set search_path=public as $$
 with roster as (
 select s.user_id,s.roll,p.name,(s.semester+1)/2 yr,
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
