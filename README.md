# Skill360 CSE

Skill360 is a CSE student skills management system built with Next.js App Router, React, TypeScript, Tailwind CSS, Zod and Supabase PostgreSQL, Auth and private Storage. It includes HOD, faculty and student dashboards, academic assessments, achievement review and evidence uploads, coding activity, year-wise contests, scoring, leaderboards and reports.

## Run locally

Prerequisites: Node.js and npm, Python 3 for applying database migrations, and a Supabase project.

```powershell
cd web
Copy-Item .env.example .env.local
npm.cmd ci
```

Fill in `web/.env.local` using your Supabase project settings and a database connection string. Set `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000` for local development. Keep the service role key, database connection string and provider tokens server-side. The repository contains placeholders only.

From the repository root, apply migrations to a new Supabase project:

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/apply_schema.py
cd web
npm.cmd run dev
```

Open `http://127.0.0.1:3000`. For an existing database already managed by the migration script, it applies only unapplied migrations. Do not run the initial migrations against an unrelated populated database.

## Supabase authentication and account setup

Enable Email and Google providers in Supabase Authentication. Configure Google OAuth with `https://<project-ref>.supabase.co/auth/v1/callback` as the authorized redirect URI in Google Cloud. Add `http://127.0.0.1:3000/auth/callback` and the corresponding production callback to the Supabase redirect allowlist. Set the Site URL to the environment's application URL.

Provision an initial authorized HOD account through Supabase Auth, then use the SQL editor to create its `public.profiles` row with its exact Auth user UUID, institutional email, name and `role='hod'`. HOD uses Google sign-in. The HOD enrolls faculty and students through the dashboard. Only approved accounts at the exact `@ksrce.ac.in` domain are eligible for normal access. Keep public self-registration disabled.

For bulk enrollment, download the CSV template from the Students or Faculty page and supply the approved roster. A DOB initializes the permanent email/password credential using the configured name and DOB format. Students with only an academic year select their semester on first login. Change-password is optional. See [Password authentication](PASSWORD_AUTH.md) and [Bulk enrollment](STUDENT_IMPORT.md).

Database migrations create the role policies, academic and coding tables, private evidence bucket and realtime notification publication. The service-role key is used only by trusted server code.

## Coding activity and synchronization

Manual coding practice and GitHub public profile syncing are available. LeetCode syncing needs an authorized statistics provider endpoint and any provider token configured in the server environment. See [Phase 4 setup](PHASE4.md).

## Verify the application

From `web/`:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run check:client-secrets
```

## Vercel configuration

Import this repository into Vercel and choose `web` as the Root Directory. Set the framework to Next.js, use `npm ci` and `npm run build`, and add the required environment variables from `web/.env.example`. Configure Supabase Auth redirect URLs for the production domain and apply migrations separately. Configure an authorized scheduler for automatic LeetCode synchronization if needed. No student records or plaintext credentials belong in this repository.

## Project structure

- `web/src/app/` — Next.js application, API route handlers and auth callbacks.
- `web/src/components/` — role-specific dashboard and workflows.
- `web/src/lib/` — validation, database clients, taxonomy, reports and synchronization.
- `supabase/migrations/` — versioned PostgreSQL schema and access policies.
- `scripts/apply_schema.py` — repeatable schema migration runner.
