-- Server-managed snapshots for the two additional named coding platforms.
create table public.platform_sync_snapshots (
 student_id bigint not null references public.students(user_id) on delete cascade,
 platform text not null check(platform in ('HackerRank','CodeChef')),
 username text not null,
 last_attempt_at timestamptz not null default now(),
 last_synced_at timestamptz,
 claim_id uuid,
 status text not null default 'syncing' check(status in ('syncing','synced','failed')),
 metrics jsonb,
 primary key(student_id,platform)
);
alter table public.platform_sync_snapshots enable row level security;
create policy platform_snapshot_read on public.platform_sync_snapshots for select to authenticated
 using(public.allowed_google_session() and public.can_view_student(student_id));
revoke all on public.platform_sync_snapshots from public,anon,authenticated;
grant select on public.platform_sync_snapshots to authenticated;
grant all on public.platform_sync_snapshots to service_role;

create function public.claim_platform_sync(sid bigint, selected_platform text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare login text; token uuid:=gen_random_uuid(); saved platform_sync_snapshots%rowtype;
begin
 if selected_platform not in ('HackerRank','CodeChef') then raise exception 'Unsupported platform'; end if;
 select username into login from study_accounts where student_id=sid and platform=selected_platform for update;
 if not found then return null; end if;
 select * into saved from platform_sync_snapshots where student_id=sid and platform=selected_platform for update;
 if found and saved.last_attempt_at>now()-interval '6 hours' then return null; end if;
 insert into platform_sync_snapshots(student_id,platform,username,claim_id)
 values(sid,selected_platform,login,token)
 on conflict(student_id,platform) do update set
  username=excluded.username,claim_id=excluded.claim_id,last_attempt_at=now(),status='syncing',
  metrics=case when platform_sync_snapshots.username=excluded.username then platform_sync_snapshots.metrics end,
  last_synced_at=case when platform_sync_snapshots.username=excluded.username then platform_sync_snapshots.last_synced_at end;
 return jsonb_build_object('username',login,'claim_id',token);
end $$;

create function public.complete_platform_sync(sid bigint,selected_platform text,login text,claim uuid, snapshot jsonb) returns boolean
language plpgsql security definer set search_path=public as $$
begin
 perform 1 from study_accounts where student_id=sid and platform=selected_platform and username=login for update;
 if not found then return false; end if;
 update platform_sync_snapshots set metrics=snapshot,last_synced_at=now(),status='synced',claim_id=null
 where student_id=sid and platform=selected_platform and username=login and claim_id=claim;
 return found;
end $$;
revoke all on function public.claim_platform_sync(bigint,text),public.complete_platform_sync(bigint,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.claim_platform_sync(bigint,text),public.complete_platform_sync(bigint,text,text,uuid,jsonb) to service_role;
