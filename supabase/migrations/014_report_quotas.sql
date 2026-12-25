create table skill360_internal.report_quota(
 user_id uuid not null references auth.users(id) on delete cascade,action text not null,
 window_at timestamptz not null,requests int not null,primary key(user_id,action)
);
revoke all on skill360_internal.report_quota from public,anon,authenticated;
create function public.consume_report_quota(p_action text) returns boolean language plpgsql security definer set search_path=public as $$
declare bucket timestamptz=date_trunc('minute',now());hits int;maximum int;
begin
 if not allowed_google_session() or my_role() is null or p_action not in ('analytics','report') then return false;end if;
 maximum=case when p_action='report' then 5 else 30 end;
 insert into skill360_internal.report_quota(user_id,action,window_at,requests) values(auth.uid(),p_action,bucket,1)
 on conflict(user_id,action) do update set window_at=bucket,requests=case when report_quota.window_at=bucket then report_quota.requests+1 else 1 end returning requests into hits;
 return hits<=maximum;
end$$;
revoke all on function public.consume_report_quota(text) from public;
grant execute on function public.consume_report_quota(text) to authenticated;
