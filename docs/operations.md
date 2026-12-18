# Operations

First-time setup is in the main `README.md` ("Getting started"). This page covers running the portal afterwards.

## Settings (`.env.local` locally, the host's environment settings in production)

`.env.example` lists every setting with a note. All are server-only: never prefix one with `NEXT_PUBLIC_`.

| Setting | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection string: the site's login `ycc_portal` (`supabase/limited-login.sql`), the RDS endpoint name (not an IP address), port 5432. No `sslmode` in it (removed before connecting). |
| `DATABASE_SSL` | Optional. `verify` (default): the connection is encrypted and the server's certificate and name are checked against AWS's RDS certificates (`lib/db/aws-rds-ca.mjs`). `no-verify`: encrypted only, for another provider; logs a warning. `off`: no encryption, only for PostgreSQL on the same computer (`localhost`, e.g. the local dev database); anywhere else it's ignored with a warning and `verify` applies. A failed check logs "Database: the server's certificate couldn't be verified (…)". |
| `DATABASE_SSL_CA_FILE` | Optional. Another provider's certificate file, used instead of AWS's. |
| `DATABASE_POOL_MAX` | Optional. Connections per running copy of the site (default 10; 1–3 on serverless hosting; Amplify: 3). |
| `TRUSTED_PROXY_HOPS` | Optional. Which `X-Forwarded-For` entry is the visitor, counted from the end (default 1, the last). Hosts add the address they saw at the end; earlier entries can be faked. Amplify: 2 (CloudFront adds one entry); ECS: 1. Check it on Office Network → "Addresses seen by the server". |
| `HOST_REQUEST_LIMIT_MB` | Optional. The largest request or response the host lets through (default 4.5, under Amplify's 5.72 MB response limit). Uploads, restores and backup downloads stay under it. A host with a higher limit (ECS) may raise it. |
| `STORAGE_LIMIT_MB` | Optional. Total storage cap for pictures, login archives, audio and database backups (default 20000, about 20 GB). S3 has no fixed size, so this is a cost cap (about $0.50 a month when full, London). |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Needed where several copies of the site run (Amplify, ECS): 32 random bytes in base64, no `$` (see `.env.example`). Without it, forms can fail after a redeploy. |
| `JWT_SECRET` | Long random value (at least 32 characters; e.g. `openssl rand -base64 48`). Changing it signs everyone out. |
| `S3_REGION` | The buckets' region (`eu-west-2`, London). |
| `S3_MEDIA_BUCKET`, `S3_ARCHIVE_BUCKET`, `S3_AUDIO_BUCKET`, `S3_BACKUP_BUCKET` | The four private S3 buckets (pictures, login archives, audio, database backups). All required; names are unique across AWS. The media and audio buckets need a CORS rule allowing `GET` from the site's address (Backup builds its zip in the browser). |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Developer's PC only: a dev-only IAM user's key, limited to the dev buckets. On AWS the host's role gives permission; never store keys there. |
| `S3_ENDPOINT` | Tests and S3-compatible stores only; unset on AWS. |
| `CRON_SECRET` | At least 16 random characters. The daily database backup's schedule sends it; without it the schedule's link stays closed. |
| `GOOGLE_CLOUD_API_KEY` | Google Cloud key restricted to Cloud Translation and Text-to-Speech (billed project). |
| `GEMINI_API_KEY` | Gemini key for Welsh audio (billed before candidates hear it). |
| `VOICE_PROVIDER` | `google` (default) or `fake` for local tests (refused in production). |
| `GEMINI_TTS_MODEL`, `GEMINI_TTS_VOICE`, `VOICE_READING_STYLE` | Optional overrides if Google renames Gemini's speech model or voices. |

## Storage buckets

Four **private** buckets: `handbook-media` (pictures), `log-archives` (archived login records, `application/gzip`), `handbook-audio` (Listen audio, `audio/mpeg`), `db-backups` (database backups, `application/gzip`). Leave allowed file types open or allow those types. Total storage is capped at about 20 GB by default (`STORAGE_LIMIT_MB`, read in `lib/hosting.ts`).

## Database migrations

- New database: run `supabase/schema.sql` once, then `supabase/seed.sql` with the Superadmin's email and hash (`npm run hash -- "password"`). Skip the migration files.
- Existing database: `select name, applied_at from schema_migrations order by name;` shows what it has had. Run the missing files from `supabase/migrations/` in number order with psql, as the master login (`ycc_db_admin`); the site's own login (`ycc_portal`, `supabase/limited-login.sql`) can't change tables. Backup & Restore shows the Superadmin whether the database matches the code.
- Before running a migration on the live database, take a database backup.

## Backups

- **Database backups** (Backup & Restore → Backup): everything in the database, daily and by hand. Restoring one is done outside the portal; see `database-backups.md`.
- **Content backup** (Backup & Restore → Backup): one zip of the structure, pages, questions, languages and pictures. Not included: General queries, support contact, audio, accounts, candidates' data, logs.
- **Audio backups** (Backup → Audio backups): one file per language.
- **Put back missing files** (Backup & Restore → Restore): after a database backup is restored, uploads the pictures (from a content backup) and audio (from each audio backup) that the database lists and storage lacks. Never changes data or replaces a file.
- **Restore** (Backup & Restore → Restore): only into an empty project. Afterwards re-enter General queries and the support contact, restore each language's audio backup, and lock the structure again.
- The content and audio backups are also the only copies of the pictures and audio outside S3: download them again after big content changes.

## Login records

Activity → Archives: whole UK months older than 180 days can be archived by the Superadmin. Each month is saved to `log-archives` once, then its rows are deleted. The activity log itself is never trimmed.

## Office network (Admins)

Superadmin → Office Network: add the office's addresses (up to 20, single or range), then turn it on. Admins outside those addresses can't sign in or keep working; single Admins can be set to "Any network" on the Admins page. After any change of host, check the address reading (`TRUSTED_PROXY_HOPS`; Office Network → "Addresses seen by the server") from the office and from outside.

## Languages and audio

- Add a language on Languages and Audio → Languages, from the built-in list (`lib/voice/language-catalogue.ts`). Make it live when its spoken phrases are checked.
- Batch Generate makes translations and audio for one chapter in one language per run; keep the page open while it runs.
- To undo a run in the wrong chapter (or keep a language out of a chapter): Batch Generate, pick the language, then the chapter row's ⋯ → **Remove <language>**. It removes that language's translations and audio (database rows and storage files) from that chapter only; English can't be removed. Download the language's audio backup first if you may want the files back.
- Each staff member has an hourly character allowance; monthly totals per service are shown for cost checks.

## Updating packages

- `npm ci` for everyday installs.
- Change a package on purpose (`npm install <package>@<version>`), then lint, build and test, and commit `package.json` and `package-lock.json` together.
- Check `npm audit` monthly; `npm audit fix` is fine, **never `npm audit fix --force`**. The minimatch warning in the lint tools is known and accepted (development only).
- When upgrading Next, read its upgrade guide in `node_modules/next/dist/docs/` first.

## Deployments

- A new deployment changes server-action ids: anyone mid-mock sees "Failed to find Server Action" until they reload (saved answers are safe). Prefer quiet hours or rolling deploys; set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` if more than one copy runs.
- Run any migration before deploying code that needs it.

## Troubleshooting

- **Changes don't show after unzipping a delivery**: old files are still there (unzipping never deletes). Run the delivery's `git rm` command, delete `.next`, and restart.
- **"Database: slow query" in the server log**: the line splits waiting for a connection from the query itself. Long waits mean the pool is too small or the database is far away.
- **Database status is amber** on Backup & Restore: migrations are missing (run them), the database is newer than the code (deploy the latest version), or the record table is missing (run 0043).
- **Logins paused**: the limits are 5 failures per email and address, 30 per address, and 300 site-wide, each for 15 minutes. They clear by themselves.
