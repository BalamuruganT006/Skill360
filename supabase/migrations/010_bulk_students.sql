-- Auth provisioning is external; application records commit atomically per batch.
create function public.import_students(rows jsonb) returns int language plpgsql security invoker set search_path=public as $$
declare item jsonb;count_inserted int=0;
begin
 if my_role() is distinct from 'hod' or not allowed_google_session() then raise exception 'HOD required';end if;
 if rows is null or jsonb_typeof(rows)<>'array' or jsonb_array_length(rows) not between 1 and 25 then raise exception 'Use 1 to 25 students per batch';end if;
 for item in select value from jsonb_array_elements(rows) loop
  if item->>'email' !~* '^[a-z0-9._%+-]+cse[0-9]+@ksrce\.ac\.in$' then raise exception 'Invalid student email';end if;
  if coalesce(trim(item->>'roll'),'')='' then raise exception 'Roll required';end if;
  perform save_person(item||jsonb_build_object('role','student'));
  count_inserted=count_inserted+1;
 end loop;return count_inserted;
end$$;
revoke all on function public.import_students(jsonb) from public;
grant execute on function public.import_students(jsonb) to authenticated;
