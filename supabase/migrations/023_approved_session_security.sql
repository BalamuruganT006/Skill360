-- Trigger functions are internal implementation, not application RPCs.
revoke execute on function public.achievement_guard(),public.assessment_guard(),public.audit_achievement(),public.audit_assessment_change(),public.audit_study(),public.bump_coding_revision(),public.check_verified_evidence(),public.clear_github_cache(),public.study_account_guard() from public,anon,authenticated;
-- RLS helpers remain available to authenticated callers and the trusted server only.
revoke execute on function public.can_manage_assessment(bigint),public.can_view_student(bigint),public.default_ia1_max(),public.default_ia2_max(),public.my_id(),public.my_role() from public,anon;
grant execute on function public.can_manage_assessment(bigint),public.can_view_student(bigint),public.default_ia1_max(),public.default_ia2_max(),public.my_id(),public.my_role() to authenticated,service_role;
-- A verified college Google identity also needs an approved matching profile.
create or replace function public.google_identity_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
 and exists(select 1 from public.profiles a where a.auth_id=u.id and lower(a.email)=lower(u.email))
 and (u.email ~* '^[a-z0-9._%+-]+@ksrce\.ac\.in$' or exists(
 select 1 from skill360_internal.test_hod_access t join public.profiles p on p.id=t.profile_id
 where t.user_id=u.id and p.auth_id=u.id and p.role='hod' and lower(p.email)=lower(u.email)
 and t.email=lower(u.email) and t.expires_at>now())))
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"oauth"}]'::jsonb
$$;
