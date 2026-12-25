-- Future inserts through REST/RPC also honor current HOD defaults.
create function public.default_ia1_max() returns numeric language sql stable security definer set search_path=public as $$select coalesce((select ia1_max from assessment_defaults where id=true),50)$$;
create function public.default_ia2_max() returns numeric language sql stable security definer set search_path=public as $$select coalesce((select ia2_max from assessment_defaults where id=true),50)$$;
alter table public.academic_assessments alter column ia1_max set default public.default_ia1_max();
alter table public.academic_assessments alter column ia2_max set default public.default_ia2_max();
create or replace function public.import_assessments(rows jsonb) returns int language plpgsql security invoker set search_path=public as $$
declare inserted int;
begin
 if my_role() not in ('hod','faculty') or my_role() is null then raise exception 'Staff access required';end if;
 if rows is null or jsonb_typeof(rows)<>'array' or jsonb_array_length(rows) not between 1 and 500 then raise exception 'Import must contain 1 to 500 rows';end if;
 insert into academic_assessments(student_id,semester,cgpa,sgpa,ia1,ia2,gpa_scale,ia1_max,ia2_max,note)
 select student_id,semester,cgpa,sgpa,ia1,ia2,coalesce(gpa_scale,10),coalesce(ia1_max,default_ia1_max()),coalesce(ia2_max,default_ia2_max()),coalesce(note,'')
 from jsonb_populate_recordset(null::academic_assessments,rows);
 get diagnostics inserted=row_count;return inserted;
end$$;
