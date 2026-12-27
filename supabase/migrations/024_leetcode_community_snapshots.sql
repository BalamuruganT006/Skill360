-- Community provider exposes lifetime distinct solves. Store the observed monthly baseline separately.
create table public.leetcode_community_snapshots (
 student_id bigint not null references public.students(user_id) on delete cascade,
 month date not null check (extract(day from month)=1),
 username text not null,
 baseline_easy integer not null check (baseline_easy>=0),
 baseline_medium integer not null check (baseline_medium>=0),
 baseline_hard integer not null check (baseline_hard>=0),
 lifetime_easy integer not null check (lifetime_easy>=0),
 lifetime_medium integer not null check (lifetime_medium>=0),
 lifetime_hard integer not null check (lifetime_hard>=0),
 baseline_at timestamptz not null default now(),
 synced_at timestamptz not null default now(),
 primary key(student_id,month)
);
alter table public.leetcode_community_snapshots enable row level security;
create policy community_snapshot_read on public.leetcode_community_snapshots for select to authenticated
 using(public.allowed_google_session() and public.can_view_student(student_id));
revoke all on public.leetcode_community_snapshots from public,anon,authenticated;
grant select on public.leetcode_community_snapshots to authenticated;
grant all on public.leetcode_community_snapshots to service_role;

create function public.complete_community_leetcode_sync(sid bigint,claim uuid,login text,metrics jsonb) returns boolean
language plpgsql security definer set search_path=public as $$
declare period date := (metrics->>'month')::date; snapshot leetcode_community_snapshots%rowtype; preserve_authorized boolean;
begin
 perform 1 from study_accounts where student_id=sid and platform='LeetCode' and username=login for update;
 if not found then return false; end if;
 perform 1 from leetcode_sync_state where student_id=sid and claim_id=claim and username=login for update;
 if not found then return false; end if;
 if period is distinct from date_trunc('month',now() at time zone 'Asia/Kolkata')::date then raise exception 'Invalid month'; end if;
 select exists(select 1 from leetcode_monthly l where l.student_id=sid and l.month=period and not exists(select 1 from leetcode_community_snapshots c where c.student_id=sid and c.month=period and c.synced_at=l.synced_at)) into preserve_authorized;
 insert into leetcode_community_snapshots(student_id,month,username,baseline_easy,baseline_medium,baseline_hard,lifetime_easy,lifetime_medium,lifetime_hard)
 values(sid,period,login,(metrics->>'easy')::int,(metrics->>'medium')::int,(metrics->>'hard')::int,(metrics->>'easy')::int,(metrics->>'medium')::int,(metrics->>'hard')::int)
 on conflict(student_id,month) do update set
 baseline_easy=case when leetcode_community_snapshots.username=excluded.username then leetcode_community_snapshots.baseline_easy else excluded.baseline_easy end,
 baseline_medium=case when leetcode_community_snapshots.username=excluded.username then leetcode_community_snapshots.baseline_medium else excluded.baseline_medium end,
 baseline_hard=case when leetcode_community_snapshots.username=excluded.username then leetcode_community_snapshots.baseline_hard else excluded.baseline_hard end,
 baseline_at=case when leetcode_community_snapshots.username=excluded.username then leetcode_community_snapshots.baseline_at else now() end,
 username=excluded.username,lifetime_easy=excluded.lifetime_easy,lifetime_medium=excluded.lifetime_medium,lifetime_hard=excluded.lifetime_hard,synced_at=now()
 returning * into snapshot;
 if preserve_authorized then
  update leetcode_sync_state set status='synced',last_synced_at=now(),claim_id=null where student_id=sid;
  return true;
 end if;
 return public.complete_leetcode_sync(sid,claim,login,metrics||jsonb_build_object('easy',greatest(0,snapshot.lifetime_easy-snapshot.baseline_easy),'medium',greatest(0,snapshot.lifetime_medium-snapshot.baseline_medium),'hard',greatest(0,snapshot.lifetime_hard-snapshot.baseline_hard)));
end $$;
revoke all on function public.complete_community_leetcode_sync(bigint,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.complete_community_leetcode_sync(bigint,uuid,text,jsonb) to service_role;

