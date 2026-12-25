# Student and faculty email/password login

Google remains available. HOD continues to use Google. Password sign-in is restricted to HOD-provisioned student/faculty profiles whose email is at the exact `@ksrce.ac.in` domain. There is no public signup or automatic role assignment.

## Create or enable an account

1. Sign in as HOD. Open **Students** or **Faculty**, then **Add** (or **Edit** an existing account).
2. Enter the approved name/email and, for students, roll number, academic year or semester, section and optional mentor.
3. Enter DOB in the optional credential field. Leaving DOB blank preserves Google-only enrollment/current credentials. Entering DOB on an existing account explicitly resets its password.
4. Save. Share the email and initial password privately with the account owner.

The initial password is the first four letters of the saved name, ignoring spaces/punctuation, in lowercase, plus DOB day and month with leading zeroes: **Bala + 20 January → `bala2001`**. Names with fewer than four letters cannot use this convention. Titles count if included in the saved name. Birth year is excluded. DOB and plaintext passwords are never saved to application tables or logs. Supabase Auth stores the password hash.

The initial password remains valid until the user chooses to change it. The optional **Change password** screen is available when signed in using email and password. The new password must be 12–128 characters and the current password is required. Students whose semester is unset must select it from the two semesters in their enrolled academic year before accessing the dashboard.

HOD password initialization is a controlled administrative confirmation of the roster email, **not proof that its mailbox has been verified by email**. Verify student/faculty identity before issuing credentials. Both student and faculty bulk templates support a `dob` column in ISO, DD-MM-YYYY, DD/MM/YYYY or Excel date format. A DOB initializes the same permanent email/password format. Existing profiles are skipped. Missing DOB leaves enrollment Google-only.

## Supabase setup

Apply migrations **016, 019 and 020** through `scripts/apply_schema.py` using the existing ignored local environment. **Authentication → Sign In / Providers → Email** must be enabled. Google may remain enabled. The connected project's public settings were checked and both providers report enabled. Keep public signup disabled/controlled and use Supabase Auth rate limits. If the configured password-strength policy rejects the required eight-character initial format, initialization reports failure rather than silently changing credentials or weakening project policy.

Server-only `SUPABASE_SERVICE_ROLE_KEY` initializes passwords and protected `app_metadata` flags. Browser-editable user metadata cannot enable password access. HOD accounts and the existing temporary Gmail HOD exception do not gain password access. Existing Google accounts retain their role and Auth ID.

Profile saving and Auth password setup are separate operations. If password setup fails, the form reports that the profile was saved; close the form and Edit that account to retry. Do not recreate it. No email is automatically sent. Forgotten passwords are reset by the HOD through the same explicit Edit workflow.

Verification includes unit tests, desktop/mobile browser tests with mocked authentication, and rollback-only live PostgreSQL tests of pending/active student sessions, faculty eligibility and HOD denial. Real account sign-in and password replacement still require approved account details and an interactive acceptance check; no production demo accounts are created for testing.
