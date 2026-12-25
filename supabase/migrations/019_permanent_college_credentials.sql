create or replace function public.google_identity_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
 and (u.email ~* '^[a-z0-9._%+-]+@ksrce\.ac\.in$' or exists(
 select 1 from skill360_internal.test_hod_access t join public.profiles p on p.id=t.profile_id
 where t.user_id=u.id and p.auth_id=u.id and p.role='hod' and lower(p.email)=lower(u.email)
 and t.email=lower(u.email) and t.expires_at>now())))
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"oauth"}]'::jsonb
$$;

create or replace function public.password_identity_session() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from auth.users u join public.profiles p on p.auth_id=u.id
 where u.id=auth.uid() and p.role in ('student','faculty') and lower(p.email)=lower(u.email)
 and u.email_confirmed_at is not null and u.email ~* '^[a-z0-9._%+-]+@ksrce\.ac\.in$'
 and u.raw_app_meta_data->'password_enabled'='true'::jsonb)
 and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"}]'::jsonb
$$;

-- Auth provisioning is external; application records commit atomically per batch.
create or replace function public.import_students(rows jsonb) returns int language plpgsql security invoker set search_path=public as $$
declare item jsonb;count_inserted int=0;
begin
 if my_role() is distinct from 'hod' or not allowed_google_session() then raise exception 'HOD required';end if;
 if rows is null or jsonb_typeof(rows)<>'array' or jsonb_array_length(rows) not between 1 and 25 then raise exception 'Use 1 to 25 students per batch';end if;
 for item in select value from jsonb_array_elements(rows) loop
  if item->>'email' !~* '^[a-z0-9._%+-]+@ksrce\.ac\.in$' then raise exception 'Invalid student email';end if;
  if coalesce(trim(item->>'roll'),'')='' then raise exception 'Roll required';end if;
  perform save_person(item||jsonb_build_object('role','student'));
  count_inserted=count_inserted+1;
 end loop;return count_inserted;
end$$;
revoke all on function public.import_students(jsonb) from public;
grant execute on function public.import_students(jsonb) to authenticated;

create or replace function public.import_faculty(rows jsonb) returns int language plpgsql security invoker set search_path=public as $$
declare item jsonb;inserted int=0;
begin
 if my_role() is distinct from 'hod' or not allowed_google_session() then raise exception 'HOD required';end if;
 if rows is null or jsonb_typeof(rows)<>'array' or jsonb_array_length(rows) not between 1 and 25 then raise exception 'Use 1 to 25 faculty per batch';end if;
 for item in select value from jsonb_array_elements(rows) loop
  if coalesce(item->>'email','') !~* '^[a-z0-9._%+-]+@ksrce\.ac\.in$' then raise exception 'Invalid faculty email';end if;
  perform save_person(jsonb_build_object('name',item->>'name','email',lower(item->>'email'),'auth_id',item->>'auth_id','role','faculty'));
  inserted=inserted+1;
 end loop;return inserted;
end$$;
revoke all on function public.import_faculty(jsonb) from public;
grant execute on function public.import_faculty(jsonb) to authenticated;

-- Existing roster passwords remain valid and the first-login password change is now optional.
update auth.users u set raw_app_meta_data=jsonb_set(u.raw_app_meta_data,'{must_change_password}','false'::jsonb)
from public.profiles p where p.auth_id=u.id and p.role in ('student','faculty') and u.raw_app_meta_data->'password_enabled'='true'::jsonb and u.raw_app_meta_data->'must_change_password'='true'::jsonb;
