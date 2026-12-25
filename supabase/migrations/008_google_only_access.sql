create function public.allowed_google_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u where u.id=auth.uid()
 and u.email ~* '^[a-z0-9._%+-]+cse[0-9]+@ksrce\.ac\.in$' and u.email_confirmed_at is not null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google'))
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"oauth"}]'::jsonb
$$;
revoke all on function public.allowed_google_session() from public;
grant execute on function public.allowed_google_session() to authenticated;
do $$declare t text;begin
 foreach t in array array['profiles','students','taxonomy','achievements','achievement_history','academic_assessments','assessment_defaults','scoring_policy','assessment_audit'] loop
  execute format('create policy google_email_gate on public.%I as restrictive for all to authenticated using (public.allowed_google_session()) with check (public.allowed_google_session())',t);
 end loop;
end$$;
create policy evidence_google_gate on storage.objects as restrictive for all to authenticated
 using(bucket_id<>'evidence' or public.allowed_google_session()) with check(bucket_id<>'evidence' or public.allowed_google_session());
