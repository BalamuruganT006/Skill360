-- Evaluate the request-wide Google gate once per statement instead of per row.
do $$declare p record;begin
 for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and policyname='google_email_gate' loop
  execute format('alter policy %I on %I.%I using ((select public.allowed_google_session())) with check ((select public.allowed_google_session()))',p.policyname,p.schemaname,p.tablename);
 end loop;
end$$;
alter policy evidence_google_gate on storage.objects
 using(bucket_id<>'evidence' or (select public.allowed_google_session()))
 with check(bucket_id<>'evidence' or (select public.allowed_google_session()));
