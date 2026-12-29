# Key decisions

The decisions most likely to be questioned later, newest areas last. Dates are 2026.

## Platform

- **Own JWT sign-in, not Supabase Auth** (deliberate): keeps the database plain Postgres and the provider replaceable.
- **Plain Postgres and one storage file** (`lib/storage/storage.ts`): no Supabase client, RLS, Realtime or Edge Functions, so a move (e.g. to AWS) stays small.
- **AWS only** (11 Nov): no Vercel, no Supabase. London region; RDS PostgreSQL 17, S3, EventBridge.
- **Amplify Hosting now, ECS later if needed** (19 Nov, after a trial): far cheaper (~$20–25 a month in total against ~$70–75), but Amplify can't reach a private database, so RDS is open to the internet and hardened. Switching keeps the same database and buckets (`moving-to-aws.md`).
- **Database certificate checked** (18 Nov): AWS's global RDS bundle travels with the code (`lib/db/aws-rds-ca.mjs`).
- **Visitor address as a setting** (19 Nov): `TRUSTED_PROXY_HOPS`, so a host change is a setting change (Amplify 2, ECS 1).
- **Storage cap 20 GB** (19 Nov): S3 has no fixed size; `STORAGE_LIMIT_MB` is a cost cap.
- **UK time** (Europe/London) for access dates and archive months.
- **Small storage in mind** (first for Supabase's free tier, still kept): compact candidate data (counters and short codes), server-paginated lists, old practice runs trimmed (newest 20 kept), only the newest 10 mock tests keep their answers.
- **Node 24 and `npm ci`** (5 Nov); packages changed only on purpose; never `npm audit fix --force`.
- **Migration record** (5 Nov, migration 0043): `schema_migrations` lists what each database has had, and the Superadmin sees on Backup & Restore whether it matches the code.

## Access

- **Content editing is Superadmin-only for launch** (13 Oct); one setting (`CONTENT_EDITORS`) opens it to Admins later.
- **Expiry and blocking apply to candidates only**; staff never expire.
- **Office network for Admins only** (3 Nov, migration 0042): the Superadmin and candidates are never limited; single Admins can be marked "Any network". The refusal is shown only after the right password, so it doesn't reveal Admin emails.
- **Session lengths**: candidates 24h idle / 5 days max, staff 8h idle / 1 day max.
- **Every repeatable action that stores rows has a cap** (logins, logouts, mock starts: 10 per hour, wrong current passwords, voice characters).

## Learning

- **Tracking is per test type**, and Handbook, Practice and Mock are tracked separately (1 Oct).
- A content page counts as done once its last part has been on screen; a question page once Check answer or Reveal answer is used.
- **A question never splits across pages** in the book; it shrinks a little, then scrolls within its page as a last resort.
- **Mock test**: 50 questions spread across the test type's chapters in proportion to size, 45 minutes (scaled if fewer questions). The timer runs on the server and keeps running if the candidate leaves; one test open at a time; unlimited tests (10 starts per hour).
- **Wording**: never "pass/fail" or a guaranteed pass; results speak of the 90% readiness target. No CITB questions are reproduced or invented; real content comes from the owner only.
- Starting and submitting mocks, answers and reading progress are **not** activity-log actions.

## Content

- **Bulk upload** (27–30 Oct): batches keep a source key (e.g. `AD-p012`) so a re-upload updates instead of duplicating; new items arrive as drafts.
- **Backup & Restore** covers shared content only (structure, pages, questions, pictures, languages). Not in backups: General queries, the support contact, audio, accounts, candidates' data, logs. Restore works only into an empty project.
- **A Handbook number, not a new table** (18 Dec, migration 0045): a test area can have its own sections and chapters (e.g. Leader) while General and Specialist keep sharing theirs. Columns with a default, so content backups made before 0045 still restore (everything into Handbook 1). The check that a test type's chapters are from its own Handbook runs at the end of a transaction, because `scripts/restore-database.mjs` loads the links before the test types.
- **Database backups by the portal itself** (6 Nov, migration 0044): a daily copy of every table in a private bucket, plus Back Up Now, independent of Supabase's paid backups and of the host (any scheduler calls one protected link). Restored outside the portal into a fresh database (`scripts/restore-database.mjs`), since a lost database can't run the site. The weekly download keeps a copy outside AWS.
- **Fresh production database** (23 Oct): `schema.sql` plus a seed with only the required rows (support contact row, English and its spoken phrases, the Superadmin). Anything the app can create is not seeded.

## Listen

- **Google Cloud** for translation and audio (WaveNet voices); **Welsh audio on Gemini** (Google has no Welsh voice), set per language in the catalogue (26 Oct).
- Machine translations are marked "checked automatically" until a person checks them.
- Batch Generate: one chapter in one language per run, run from the browser.

## Look

- Candidate side: the "15-to-80" bar, mobile-first, Duolingo as inspiration for the look refresh (Oct).
- Title Case for every page name and heading, staff and candidate (4 Nov).
- Staff loading: a loading screen for pages inside a section; tab switches keep the page and show a bar on the clicked tab (4 Nov).
- **No page caching for v1** (6 Nov): every staff page is built fresh with the live login check; a slow page gets its own fix (query or size) after measuring on the deployed site.
- **Listen languages per chapter** (9 Nov): which languages candidates can choose stays per test type; Batch Generate's Remove takes one language's translations and audio out of one chapter (e.g. the specialist chapters kept to English and Welsh).
- **Unusual candidate sign-ins** (22 Dec): no device limit; a candidate is flagged at 6+ different addresses and 4+ devices (a random id cookie per browser) in 7 days. Admins see counts and devices, never addresses; they can mark as reviewed, send a sharing warning (signs out everywhere; shown at next sign-in), or block. Red once flagged again after 3 warnings. Staff are never checked.
- **Well prepared panel** (22 Dec): shown on the results of any mock test at 90% or more (the readiness target, not the readiness score) and on My progress while the latest mock is 90%+; "Book your test" opens the test area's booking link in a new tab; no link set = no button. Wording avoids any pass guarantee.
- **Access length** (29 Dec): 30, 60, 90 days or 2.5 years, all counted from today and never ending earlier than the current end date (greyed, refused); Choose a date up to 5 years from today (a typo guard, not a limit), and it may shorten access on purpose. No Lifetime. "Show the end date to the candidate?" (Do not show by default; Change access length preselects the current setting and can change it alone): hidden = no "Access until" and no warnings. Staff always see the date, an "Expires soon" badge and filter (30 days). Migration 0049 set every candidate to 2.5 years from enrolment, not shown (one-off; preview in `supabase/checks/0049_preview.sql`).
