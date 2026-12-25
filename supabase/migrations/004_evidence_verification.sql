-- Only the trusted API can mark an object as signature-checked.
create table public.evidence_checks (
 path text primary key,student_id bigint not null references public.students(user_id) on delete cascade,
 mime text not null check(mime in ('application/pdf','image/png','image/jpeg')),
 bytes int not null check(bytes between 1 and 5242880),verified_at timestamptz not null default now()
);
alter table public.evidence_checks enable row level security;
revoke all on public.evidence_checks from anon,authenticated;
grant all on public.evidence_checks to service_role;
create function public.check_verified_evidence() returns trigger language plpgsql security definer set search_path=public as $$begin
 if auth.uid() is not null and my_role()='student' and new.evidence_path is not null then
  if not exists(select 1 from evidence_checks where path=new.evidence_path and student_id=new.student_id and mime=new.evidence_type) then raise exception 'Evidence must be verified by application';end if;
 end if;return new;
end$$;
create trigger verify_evidence before insert or update on public.achievements for each row execute function public.check_verified_evidence();
