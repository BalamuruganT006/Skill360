# Student enrollment and bulk upload

## Faculty bulk upload
HOD can also open **Faculty → Bulk add faculty**, download its separate template, and upload CSV/XLSX with `name,email` and optional `dob` columns. The same 500-row/2 MB limits, email/password or Google account handling, preview, duplicate detection, existing-account reuse, ten-row batches and safe retries apply. Faculty emails must be valid addresses at the exact `@ksrce.ac.in` domain. Identical faculty records are skipped; different details require manual editing. An existing student or HOD is never converted to faculty. Role columns are rejected and the database always forces `faculty`; no student records or mentor assignments are changed. Migration 015 provides the HOD-only atomic faculty batch function. Student and faculty endpoints share the same validated provisioning implementation.

The HOD can add a student individually or open **Students → Bulk add students**. Existing Supabase Google accounts are reused after the HOD explicitly requests enrollment; an already enrolled profile is never overwritten or assigned a different role. Only newly created, unlinked Auth accounts are eligible for cleanup on failure. Reused accounts are never deleted. Cleanup also checks for a committed profile before deleting a new account, protecting against a lost database response.

Bulk upload supports UTF-8 CSV and `.xlsx`, one worksheet, 2 MB and 500 students. Download the CSV template from the upload panel. Required headers:

```csv
name,email,roll
```

Supply either `semester` or `academic_year` (1–4). If semester is blank, the student selects it during first login. Optional headers also include `dob,section,mentor_email`. DOB creates the initial permanent password using four lowercase name letters + DDMM. Section defaults to Unassigned when semester is blank, otherwise A; an empty mentor email means unassigned. Mentor email must refer to an existing faculty profile. Student emails must match the exact `@ksrce.ac.in` domain, case-insensitively. Semesters must be 1–8. Keep rolls as text in Excel to preserve leading zeros. Names and rolls must be present. Formula cells, macros, oversized archives and unknown/duplicate headers are rejected.

Click **Preview students** before saving. Duplicate emails/rolls within the file are errors on every affected row. Existing students with identical email, roll, name, semester, section and mentor are marked **Already enrolled; skip**. Conflicting existing details require explicit editing; bulk upload never updates them silently.

The browser sends validated rows in sequential batches of 10. Each database batch is atomic (the RPC permits at most 25 rows). Supabase Auth and PostgreSQL cannot share a transaction: if a batch fails, newly created unlinked accounts are cleaned up, reused accounts are retained, and earlier successful batches remain saved. The UI reports how many students were saved. Upload the file again to skip completed, unchanged records and resume. If a network interruption makes the result uncertain, refresh the preview before retrying.

Migration `010_bulk_students.sql` adds the HOD-only `import_students` RPC and has been applied to the configured Supabase project. The live rollback test is `python -m unittest scripts.test_student_provisioning -v`. Unit tests cover existing Auth reuse, cleanup safety and row validation. Browser tests mock API responses to exercise preview and commit on desktop/mobile; they do not claim an interactive Google login was performed.
