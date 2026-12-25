create function public.import_faculty(rows jsonb) returns int language plpgsql security invoker set search_path=public as $$
declare item jsonb;inserted int=0;
begin
 if my_role() is distinct from 'hod' or not allowed_google_session() then raise exception 'HOD required';end if;
 if rows is null or jsonb_typeof(rows)<>'array' or jsonb_array_length(rows) not between 1 and 25 then raise exception 'Use 1 to 25 faculty per batch';end if;
 for item in select value from jsonb_array_elements(rows) loop
  if coalesce(item->>'email','') !~* '^[a-z0-9._%+-]+cse[0-9]+@ksrce\.ac\.in$' then raise exception 'Invalid faculty email';end if;
  perform save_person(jsonb_build_object('name',item->>'name','email',lower(item->>'email'),'auth_id',item->>'auth_id','role','faculty'));
  inserted=inserted+1;
 end loop;return inserted;
end$$;
revoke all on function public.import_faculty(jsonb) from public;
grant execute on function public.import_faculty(jsonb) to authenticated;
