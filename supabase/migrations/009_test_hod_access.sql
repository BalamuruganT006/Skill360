-- Explicit operator-managed testing exceptions, inaccessible to app clients.
create table skill360_internal.test_hod_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 profile_id bigint unique not null references public.profiles(id) on delete cascade,
 email text unique not null check(email=lower(email)),expires_at timestamptz not null
);
revoke all on skill360_internal.test_hod_access from public,anon,authenticated;
create or replace function public.allowed_google_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
 and (u.email ~* '^[a-z0-9._%+-]+cse[0-9]+@ksrce\.ac\.in$' or exists(
 select 1 from skill360_internal.test_hod_access t join public.profiles p on p.id=t.profile_id
 where t.user_id=u.id and p.auth_id=u.id and p.role='hod' and lower(p.email)=lower(u.email)
 and t.email=lower(u.email) and t.expires_at>now())))
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"oauth"}]'::jsonb
$$;
