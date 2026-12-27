# Phase 4: self-study and public GitHub tracking

Open **Self-study** after signing in. Students maintain their own practice logs and platform usernames. Faculty monitor assigned students; HOD monitors the department by selecting a student. Staff cannot write another student's practice logs. Existing role restrictions, Google-only policy and the explicit testing-HOD exception remain active.

## Manual practice
Supported platforms: LeetCode, HackerRank, CodeChef, GitHub and Other. Add one daily total per platform with topic, minutes, problems completed and notes. Additional sessions on the same day/platform should update that log. Zero minutes or zero problems are valid individually, but both cannot be zero. Minutes are capped at 1440 per platform/day and problems at 1000. Future dates are rejected using the Asia/Kolkata calendar. Edits use record versions and reject stale changes. Platform/date identity is immutable; delete and recreate deliberately to correct those fields. Changes are audited.

Manual data is explicitly self-reported and never presented as a verified achievement. There is no scraping or fabricated automatic LeetCode/HackerRank/CodeChef synchronization.

## Period summaries
Daily, weekly (Monday start), and monthly summaries run through the selected date in India time. They show manual minutes, manual problems, active practice dates and imported public GitHub event counts separately. The practice streak counts consecutive logged days through the selected date, or through the previous day if that date has no log. It does not infer minutes or problems from GitHub events. Summary cards include every platform; the platform filter applies to the practice table.

## GitHub
Save the student's GitHub username under Connected platform profiles, then click **Sync GitHub**. This fetches public profile counts and up to three pages of public events using fixed `api.github.com` endpoints. No student token is required. An optional server-only `GITHUB_TOKEN` in `web/.env.local` can improve public API rate limits; never use a `NEXT_PUBLIC_` variable for it. Private repositories and private activity are not requested. A connected username is student-provided and does not verify ownership.

GitHub's events feed is limited to recent activity (up to 300 events and approximately 30 days), may be delayed, and is not the full contributions graph. A PushEvent is an event, not a complete commit count. Empty results are not evidence of inactivity. The application retains previously observed event IDs without duplicates, removes cached events older than 90 days on successful sync, and clears old activity when the username changes/disconnects. There is no scheduled background sync or promise of complete historical coverage.

Sync attempts are limited to once per student every 15 minutes in PostgreSQL, including failed attempts. Disconnecting/reconnecting or changing usernames does not reset this cooldown. A claim token guards slow or overlapping requests; if the account changes mid-sync, the result is discarded. Only the trusted backend can finalize imported activity; students cannot forge cache rows through REST. Failed requests leave the last successful snapshot intact and show an error.

## Schema and tests
Migration `011_self_study.sql` adds `study_accounts`, `study_activities`, `github_sync_state`, `github_events`, `study_audit`, role/RLS policies, mutation guards, audit triggers and claim/finalization functions. It has been applied to the configured Supabase project. Practice and imported events have separate tables and trust levels.

```powershell
# Root, with migration dependencies installed:
python scripts/apply_schema.py
python -m unittest scripts.test_self_study -v
# web/
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:e2e
```

Database integration fixtures are always rolled back. They cover student isolation, mentor read-only scope, optimistic edits, audit, cooldown enforcement, cache clearing and denial of forged imported events. Unit tests cover date boundaries, summary calculations, username validation, GitHub parsing/pagination and failure handling. Browser self-study tests use explicit API mocks to exercise student/staff UI behavior; they do not claim real Google login or a student's public-account ownership was verified. Phase 5 analytics/reports/security/deployment remains separate; no public deployment is performed.

## Year-wise coding contests (Phase 4 extension)

Open **Coding contests** in the dashboard. The HOD schedules internal and external contests for years 1–4, edits contest details, reviews participation, filters the leaderboard by year and month, and adjusts level thresholds and monthly targets. The suggested June–April calendar is provided as a planning reference. Students record attendance for scheduled contests after the contest date and submit monthly totals for each coding platform. Faculty see their assigned students; students see their own performance and department year rank without other students' personal details.

The monthly score is out of 100: 30 points for problems solved relative to the year target, 20 for contest attendance relative to the target, 20 for difficulty (easy/medium/hard weighted 1/2/3), 20 for LeetCode rank percentile (rank and ranked-user count), and 10 for consistency (maximum reported active days across platforms, target 20). Default monthly problem targets are 5, 7, 9 and 9; contest target is 2. Initial levels are L1 below 25, L2 from 25, L3 from 50, L4 from 75. HOD may adjust targets and thresholds. Scores are recomputed from the current policy, including historical months. The top ten LeetCode table sorts by monthly problems solved, then rating. Rating, rank, attendance and problem totals are student-reported. There is no automatic LeetCode API synchronization or verified contest attendance in this release. Monthly improvement is the change in mean score from the previous month, using the current student roster.

Migration 017 creates contest, monthly metrics, attendance and scoring tables and a role-restricted leaderboard RPC. Rollback-only integration test: `python scripts/test_coding_contests.py`.

## Automatic LeetCode sync and Realtime

Migration 018 enables Supabase Realtime for a single coding revision counter. Authorized HOD, faculty and student dashboards subscribe using their own short-lived Auth access token in memory, then refetch their role-scoped scores and leaderboard when the counter changes. A one-minute refresh covers a disconnected WebSocket. Only the revision number is broadcast; scores and personal records are fetched through the existing authorized API.

Students can save a LeetCode username in **Coding contests → LeetCode automatic sync**. The server automatically checks connected accounts every six hours while their dashboard is open, with a database cooldown, bounded request timeouts and stale-result protection. The Sync now button uses the same cooldown. A separately authorized scheduler can call `GET /api/leetcode-sync` with `Authorization: Bearer <CRON_SECRET>` to sync up to five due accounts per invocation even when students are offline. Configure an interval appropriate to the number of enrolled students and the provider's quota after deployment. No scheduler has been publicly deployed.

Live LeetCode sync requires a data service authorized to provide the statistics. LeetCode does not document an official public username statistics API, and its terms restrict automated scraping. Skill360 does not call an undocumented endpoint or scraping proxy. Set `LEETCODE_STATS_URL` (HTTPS endpoint) and, if required, `LEETCODE_STATS_TOKEN` in the ignored `web/.env.local` and Vercel server environment. The server sends `username` and `month` query parameters (month is `YYYY-MM-01`) with optional bearer authorization. The response must contain exactly the requested account and month with this shape (illustrative values only):

```json
{"username":"example","month":"2026-12-01","easy":8,"medium":4,"hard":2,"rating":1500,"global_rank":100,"ranked_users":1000,"active_days":12,"contests":2}
```

Counts must be newly solved distinct problems and attended contests within the requested month, not lifetime totals. `rating` may be null, and rank and ranked-user count must both be null or both be positive integers. The provider should round contest rating to an integer. `active_days` counts distinct activity days. Incorrect account/month or invalid data causes a failed sync; existing data remains available. Linked usernames are student-provided and account ownership is not verified by a statistics feed. Synced records override manual LeetCode data for their month in scoring; internal contests and non-LeetCode attendance still count, and synced external LeetCode contest counts replace manual external LeetCode counts to prevent double counting. Previous synced months remain available. Only current-month stats are imported automatically.

Source: https://leetcode.com/terms/ and https://supabase.com/docs/guides/realtime/postgres-changes.

Verification: `python scripts/test_leetcode_sync.py` exercises the actual Supabase transaction paths, automatic score computation, service-only import permissions and publication configuration with fixtures rolled back. Feed adapter tests use a simulated authorized endpoint. Actual provider integration and a live authenticated WebSocket session require a configured provider/account and interactive acceptance.

## Production synchronization

GitHub uses the documented public REST endpoints. Student self-study pages request a refresh on load and every six hours while open. Manual Sync GitHub retains its 15-minute cooldown. GitHub events reflect the public event timeline, which can lag by up to six hours and provides at most 300 recent events, not the complete contributions graph. A trusted background worker can process up to three due usernames per invocation through `GET /api/github-sync`. Scheduled department-wide requests require a server-only `GITHUB_TOKEN` with public profile/repository read access.

LeetCode imports require an authorized HTTPS statistics feed configured by `LEETCODE_STATS_URL` and optionally `LEETCODE_STATS_TOKEN`. The application requests a particular username and calendar month. It validates difficulty totals, contest attendance, rating, rank and activity days and updates scoring and rankings atomically. The scheduled `GET /api/leetcode-sync` route processes up to five linked accounts per invocation. Both scheduled routes require `Authorization: Bearer <CRON_SECRET>` and refuse unauthenticated requests. Store a unique high-entropy `CRON_SECRET` in the deployment environment. Configure an authorized scheduler after deploying; select its frequency according to cohort size, plan limits and API quota. The scheduler has not been activated. Until a LeetCode provider is configured, manual monthly performance entry remains available.

Migrations 022 and 023 add the service-only GitHub scheduled claim and tighten anonymous access to internal database functions. The GitHub live public API test and rollback-only database claim/completion tests passed. LeetCode provider schema tests use controlled fixtures because no actual authorized provider is configured. The current test HOD exception and absence of an institutional HOD remain release blockers.

### Community LeetCode provider

The optional public community API at https://leetcode-stats.tashif.codes/ needs no API key. It is independently operated, with no confirmed official LeetCode authorization or production SLA. Obtain provider approval for department-scale use. Configure `LEETCODE_SYNC_MODE=community` in the server environment and apply migration 024. The adapter sends only the linked public username, uses bounded requests, and retains existing snapshots when requests fail. It measures monthly distinct solved-count growth from the first snapshot of each month and reports lifetime counts separately. Contest participation and activity days come from dated history. The scheduler remains protected by CRON_SECRET and limits community requests to one student per invocation. The existing authorized monthly feed remains available when community mode is disabled.

### HackerRank and CodeChef

Migration 025 stores server-managed public account snapshots, protected by student/faculty/HOD scope and a six-hour per-account refresh cooldown. Self-study automatically refreshes connected HackerRank and CodeChef accounts while open, with a manual refresh button. The community providers use username-only public data and require no key; neither has confirmed first-party authorization or an SLA. CodeChef reports public lifetime solves, rated contests and rating when available; HackerRank exposes public solved counts and contest information when available. These lifetime totals are not added to the monthly coding leaderboard. Other platforms remain available for student-reported practice.
