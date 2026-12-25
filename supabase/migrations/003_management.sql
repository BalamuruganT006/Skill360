-- Atomically write application profile and student fields under the caller's RLS.
create function public.save_person(payload jsonb, target_id bigint default null) returns bigint
language plpgsql security invoker set search_path=public as $$
declare pid bigint; target_role text;
begin
 if my_role()<>'hod' then raise exception 'HOD required'; end if;
 target_role=payload->>'role';
 if target_role not in ('student','faculty') then raise exception 'Invalid role';end if;
 if target_id is null then
  insert into profiles(auth_id,name,email,role) values((payload->>'auth_id')::uuid,payload->>'name',payload->>'email',target_role) returning id into pid;
 else
  update profiles set name=payload->>'name',email=payload->>'email' where id=target_id and role=target_role returning id into pid;
  if pid is null then raise exception 'Profile not found';end if;
 end if;
 if target_role='student' then
  insert into students(user_id,roll,semester,section,mentor_id) values(pid,payload->>'roll',(payload->>'semester')::int,payload->>'section',(payload->>'mentor_id')::bigint)
  on conflict(user_id) do update set roll=excluded.roll,semester=excluded.semester,section=excluded.section,mentor_id=excluded.mentor_id;
 end if;
 return pid;
end$$;
revoke all on function public.save_person(jsonb,bigint) from public;
grant execute on function public.save_person(jsonb,bigint) to authenticated;
