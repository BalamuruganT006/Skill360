-- Server-only scheduled claim. Manual refresh retains its existing 15-minute cooldown.
create function public.claim_due_github_sync(sid bigint default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare candidate record; token uuid; attempt timestamptz;
begin
 select a.student_id,a.username into candidate
 from public.study_accounts a join public.students s on s.user_id=a.student_id
 left join public.github_sync_state st on st.student_id=a.student_id
 where a.platform='GitHub' and s.semester is not null and (sid is null or a.student_id=sid)
 and (st.last_attempt_at is null or st.last_attempt_at<now()-interval '6 hours')
 order by st.last_attempt_at nulls first,a.student_id limit 1 for update of a skip locked;
 if not found then return null;end if;
 insert into public.github_sync_state(student_id) values(candidate.student_id) on conflict do nothing;
 select last_attempt_at into attempt from public.github_sync_state where student_id=candidate.student_id for update;
 if attempt>now()-interval '6 hours' then return null;end if;
 token=gen_random_uuid();
 update public.github_sync_state set last_attempt_at=now(),claim_id=token where student_id=candidate.student_id;
 return jsonb_build_object('student_id',candidate.student_id,'username',candidate.username,'claim_id',token);
end$$;
revoke all on function public.claim_due_github_sync(bigint) from public,anon,authenticated;
grant execute on function public.claim_due_github_sync(bigint) to service_role;
