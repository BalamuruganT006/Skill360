-- Preserve the original, narrow Google/HOD exception predicate.
alter function public.allowed_google_session() rename to google_identity_session;
create function public.password_identity_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u join public.profiles p on p.auth_id=u.id
 where u.id=auth.uid() and p.role in ('student','faculty') and lower(p.email)=lower(u.email)
 and u.email_confirmed_at is not null and u.email ~* '^[a-z0-9._%+-]+cse[0-9]+@ksrce\.ac\.in$'
 and u.raw_app_meta_data->'password_enabled'='true'::jsonb)
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"}]'::jsonb
$$;
create function public.can_authenticate_session() returns boolean language sql stable security definer set search_path=public as $$
 select public.google_identity_session() or public.password_identity_session()
$$;
create function public.allowed_google_session() returns boolean language sql stable security definer set search_path=public as $$
 select public.google_identity_session() or (public.password_identity_session() and exists(
 select 1 from auth.users u where u.id=auth.uid() and coalesce(u.raw_app_meta_data->'must_change_password','false'::jsonb)<>'true'::jsonb))
$$;
-- Existing policies reference the original function OID; replace ALL gates explicitly.
do $$declare p record;begin
 for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and policyname='google_email_gate' loop
 execute format('alter policy %I on %I.%I using ((select public.allowed_google_session())) with check ((select public.allowed_google_session()))',p.policyname,p.schemaname,p.tablename);
 end loop;
end$$;
alter policy google_email_gate on public.profiles using (
 (select public.allowed_google_session()) or (auth_id=auth.uid() and (select public.can_authenticate_session()))
) with check ((select public.allowed_google_session()));
alter policy evidence_google_gate on storage.objects
 using(bucket_id<>'evidence' or (select public.allowed_google_session()))
 with check(bucket_id<>'evidence' or (select public.allowed_google_session()));
revoke all on function public.google_identity_session(),public.password_identity_session(),public.can_authenticate_session(),public.allowed_google_session() from public,anon;
grant execute on function public.google_identity_session(),public.password_identity_session(),public.can_authenticate_session(),public.allowed_google_session() to authenticated,service_role;
