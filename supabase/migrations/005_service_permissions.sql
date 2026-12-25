-- RLS bypass does not replace PostgreSQL object privileges.
grant usage on schema public to service_role;
grant all on public.profiles,public.students,public.taxonomy,public.achievements,public.achievement_history,public.evidence_checks to service_role;
grant usage,select on all sequences in schema public to service_role;
