# YCC Revision Portal

Revision platform for construction site workers preparing for the CITB HS&E test — designed to help them prepare with confidence.

Status: in active development.

More in [`docs/`](docs/README.md): architecture, key decisions, code conventions, operations, the go-live checklist, the AWS setup list, and switching host later.

## Stack

- Next.js 16.4 (App Router, TypeScript, Tailwind CSS v4)
- PostgreSQL 17 on AWS RDS (raw SQL via `pg`), plus Amazon S3 for pictures, log archives, Handbook audio and database backups
- Hosted on AWS Amplify (`amplify.yml`); the daily database backup is called by EventBridge (see `docs/deploy-aws.md`)
- Handbook translations and audio through Google Cloud Translation and Text-to-Speech, Welsh audio through the Gemini API (plain `fetch`); MP3 encoding with `@breezystack/lamejs`
- Custom JWT auth (jose + bcryptjs, HTTP-only cookies)

## Roles

- **Superadmin** — manages Admins (incl. which may work away from the office network), the office network, test areas and test types, the Handbook, question bank and media, and sees all candidates and logs.
- **Admin** — creates and manages candidates, each with an assigned test type and an access expiry.
- **Candidate** — logs in with an allotted credential and revises one test type at a time, starting with the assigned one; they can switch within its test area.

## Content model

- **Test area** (`test_areas`, e.g. General, Specialist): candidates switch only between test types of the same test area.
- **Handbook number** (`handbook_no` on `test_areas`, `sections` and `chapters`, 0045): test areas with the same number share one set of sections and chapters. General and Specialist share Handbook 1 (`SHARED_HANDBOOK`), and everything is in it until a test area gets its own: the New test area form asks (share one, or have its own; fixed afterwards), and a test type can only move between test areas that share a Handbook. Staff screens show Handbook names only when there is more than one: tabs on the Handbook page (`?handbook=2`), a Handbook filter on Languages and Audio (Pages and Batch Generate), and one book at a time in Book Preview. Only items of an own Handbook carry its name, e.g. "08 Noise and vibration (Leader)" (`lib/handbook/handbooks.ts`). Section order and letters, staff chapter numbers, unique titles and "linked to every test type" all work within one Handbook; the database refuses a chapter in a test type that uses another one.
- **Test type** (`test_types`, e.g. Operative, Supervisory): what a candidate is assigned and studies. Their Handbook, Practice, mock tests, progress, covers and Listen all follow their current test type.
  Test types keep a set order within their test area (`position`, Move up / Move down on the Test types page), used wherever they are listed.
- **Numbers on screen** are never stored in titles: section letters come from section order; chapter numbers are fixed (01–28) in staff lists and counted within the book a candidate studies (`numberedChapters` in `lib/handbook/structure.ts`), so a specialist chapter is 17.
- **Chapter** (`chapters`, in `sections` A–E): a topic in the book, linked to every test type that includes it (`test_type_chapters`). The core chapters (A–D) are in every test type; each specialist chapter (E) only in its own. Enforced since 0040: a section is either **linked to every test type** (`sections.linked_to_all`; its chapters join every test type, including new ones) or not (each chapter in one test type at most); chosen while the section is empty.
- **Structure lock** (0040, `structure_lock`): a bar on the Handbook and Test types pages. While locked, sections, chapters, which chapters each test type has, and unpublishing a chapter are refused ("Locked the structure" / "Unlocked the structure" in the log). Not in backups: lock again after a restore.
- **Bulk upload** (migration 0039): pages and questions from a batch keep a `source_key` (e.g. `AD-p012` = A–D PDF page 12), pictures their batch file name (`source_name`) and a SHA-256 fingerprint, so a re-upload updates instead of duplicating. The key is shown as "Source: A–D PDF p12" in the editors and found by the Question bank search (`p12`, `AD-p012`). The batch format is described in the data folder's `format-sample/FORMAT.md`. An optional `testArea` in `content.json` (e.g. `"testArea": "Leader"`, the exact name) puts the batch in that test area's Handbook; without it, chapters are looked up in General and Specialist's. Import saves a checked batch in one go: pictures first (a new name is added, the same file is skipped, a changed file under a known name replaces the old one everywhere it's used), then pages and questions in one transaction. New items come in as drafts; updated items keep their ids and their published/draft status. Items already in a chapter keep their place; new ones go after the batch item before them. Logged as "Imported content" (once per import), "Uploaded picture" (from bulk upload) and "Replaced picture". The page is Backup & Restore → Upload content (`/admin/backup`; the old `/admin/handbook/upload` redirects).
- **Tap the area / Choose the area drafts without areas** (`lib/questions/areas.ts`): these two types can be saved as drafts with their picture, question text and answer label before the areas are drawn (`parseQuestion(…, { allowUnmarked: true })` for drafts; publishing, and saving a published one, use the full rules). The editor says "No areas yet" and disables Publish; the Question bank shows a "Needs areas" badge and a Status filter for them (`NEEDS_AREAS_SQL`). Batches may carry them (`picture`, `stem`, `label`; no options or answer letters); they arrive as drafts, and a re-upload never changes one that's already in the portal, so drawn areas are never lost. Restore accepts them as drafts.
- **Backup** (Backup & Restore → Backup, Superadmin only): one zip (`ycc-backup-<UK date>-<time>.zip`) of `manifest.json` (format `ycc-backup` v1, each table's columns and row count), `languages.json`, `structure.json`, `content.json` (each table's rows exactly as stored: ids, Q numbers, statuses, drawn areas, Handbook order, translations; dates as exact UTC text; links to staff accounts left out) and `pictures/` (each stored picture and thumbnail at its storage path). The server reads everything in one read-only snapshot and sends it gzipped (`/api/content/backup`); the browser fetches the pictures by short-lived links and builds the zip with fflate, then reports it saved (`/api/content/backup/saved`), which writes the one log entry "Downloaded backup". Not included: General queries, support contact, audio, accounts, candidates' data, logs. A missing picture stops the backup.
- **Restore** (Backup & Restore → Restore, Superadmin only): only into an empty project (no pages, questions or pictures). The browser opens the zip; `/api/content/restore/check` checks the manifest (format, version, columns against this database), that the project is empty, that no candidate account uses a test type missing from the backup, and storage room; each picture file goes to `/api/content/restore/picture?path=media/…` (a real picture at a portal-shaped path, only while the project has no pictures; same path, so a retry overwrites); then the data, gzipped, to `/api/content/restore`, saved in one transaction: rows exactly as stored (ids, Q numbers, statuses), the project's structure replaced by the backup's (rows not in it removed), languages added or updated, every page and question checked with the portal's own rules, every picture checked present in storage; the Q-number counter carries on after the highest; one log entry "Restored backup". Staff links (who made or checked items) come back blank. For testing on a project with content, `setup/3-clear-content.sql` in the data folder empties it (only within 24 hours of a downloaded backup).
- Before migration 0037 test areas were "category groups" and test types "categories". Activity entries written before it keep their old action keys (`category.*`, `category_group.*`); `lib/audit/actions.ts` maps them to today's.

## Getting started

Use **Node.js 24** (the version is in `.nvmrc`; `nvm use` or `fnm use` picks it up).

1. Install dependencies exactly as recorded in `package-lock.json`:

   ```bash
   npm ci
   ```

2. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` (the RDS endpoint; the certificate is checked, see `DATABASE_SSL`) and `JWT_SECRET`. For PostgreSQL on your own PC (`localhost`), set `DATABASE_SSL=off`. `DATABASE_POOL_MAX` is optional (default 10; use 1–3 on serverless hosting). `HOST_REQUEST_LIMIT_MB` (default 4.5) and `STORAGE_LIMIT_MB` (default 20000, about 20 GB) are optional too; see `docs/operations.md`.

3. With psql (on Windows, `\encoding UTF8` first), run `supabase/schema.sql` for a fresh database (the folder name is historical; the files are plain Postgres). The files in `supabase/migrations/` are changes for databases created from an earlier version of the schema, so skip them on a fresh setup (`schema.sql` already records them all as run). A fresh database has English only; add the other Listen languages on Languages and audio → Languages.

4. For file storage, in Amazon S3 (region London, `eu-west-2`):
   - Four buckets with **Block all public access** on: pictures, archived login records, Handbook audio, database backups. Names are unique across AWS, so add your own ending (e.g. `ycc-dev-handbook-media-k7p2`). Put the names in `S3_MEDIA_BUCKET`, `S3_ARCHIVE_BUCKET`, `S3_AUDIO_BUCKET`, `S3_BACKUP_BUCKET`, and the region in `S3_REGION`.
   - The pictures and audio buckets need a CORS rule allowing `GET` from the site's address (Backup builds its zip in the browser).
   - On your PC, permission comes from a dev-only IAM user's access key (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` in `.env.local`), limited to the dev buckets. On AWS the host's role gives it. Never use a root key; never prefix these with `NEXT_PUBLIC_`.
   - For Handbook translations and audio, add `GOOGLE_CLOUD_API_KEY` to `.env.local`, and `GEMINI_API_KEY` for Welsh audio (server only; see `.env.example`). Use billed keys before candidates hear any audio.

5. Generate the Superadmin password hash, paste it and the email into `supabase/seed.sql`, then run that file:

   ```bash
   npm run hash -- "YourStrongPassword"
   ```

6. Start the dev server and open [http://localhost:3000](http://localhost:3000):

   ```bash
   npm run dev
   ```

7. Before delivering a change, `npm run lint` should report nothing (Next's lint setup, including React's hook rules).

## Database migrations

- Each database keeps a record of the migrations it has had in `schema_migrations`. To see where a database is: `select name, applied_at from schema_migrations order by name;`
- To bring one up to date, run the files in `supabase/migrations/` that aren't in that list, in number order, with psql, logged in as the master login (`ycc_db_admin`), never the site's `ycc_portal`. The Superadmin also sees on Backup & Restore whether the database matches the code.
- A new migration: the next number (`NNNN_what_it_does.sql`), the same change in `supabase/schema.sql` (including its name in the `schema_migrations` list there), ending with `insert into schema_migrations (name) values ('NNNN_what_it_does');`, and `EXPECTED_MIGRATION` in `lib/db/schema-version.ts` raised to it.

## Updating packages

- `npm ci` for everyday installs. Change a package only on purpose: `npm install <package>@<version>`, then lint, build and test, and commit `package.json` and `package-lock.json` together.
- Check `npm audit` every month or so. Use `npm audit fix` (it stays within the allowed versions); never `npm audit fix --force`, which can install much older or breaking versions (e.g. an older `eslint-config-next`).

## Project structure

- `app/` — routes:
  - `/login`, `/access-expired`, `/office-network-only` (an Admin outside the office network while that check is on), `/account-warning` (a candidate's sharing warning, shown before anything else until they tap "I understand")
  - `/admin/*` (Admin/Superadmin): `/admin/candidates` (`[id]` a candidate's progress, read only), `/admin/admins`, `/admin/office-network` (Superadmin: the office addresses Admins may work from, and the on/off switch), `/admin/test-types` (test areas and test types; the old `/admin/categories` redirects), `/admin/handbook` (sections and chapters; `chapters/[id]` a chapter's pages and questions; `pages/[id]` the page editor (with each language's translation and audio), `pages/[id]/translations` its translations; `preview` the book as candidates see it; `languages` every text page's and question page's translation and audio state (Pages tab), `languages/manage` the Languages tab, opened first from the sidebar (add a language from the built-in list, make it live, hide it, show it again, delete a hidden one (Superadmin), Gemini call limits for languages Gemini reads aloud; `[code]` its spoken phrases), `languages/bulk` the Batch Generate tab (one chapter in one language at a time, run from the browser step by step; its translations are "checked automatically" until a person checks them; one log entry per run)), `/admin/questions` (bank; `new`, `[id]` (with Listen languages for Handbook questions), `[id]/translations` the question's translations), `/admin/media`, `/admin/faq` (General queries and support contact details; Superadmin only), `/admin/backup` (Backup & Restore: Upload content checks a batch zip, then imports it on request; `download` Backup and `restore` Restore, Superadmin only), `/admin/activity` (actions, logins and login-record archives), `/admin/account`
  - `/dashboard` (Candidate home): `test-type` to switch within the test area (the old `category` address redirects), `prepare` the Handbook, `practice` Practice setup and `practice/[id]` a run or its report, `mock` the Mock test start page and `mock/[id]` a test (its results and `review` once ended), `progress` My progress, `account` (details, listening language, sign-ins), `help` (also Log out of all devices)
  - `/api/auth/login`, `/api/auth/logout` (also "log out of all devices"), `/api/media/upload` (picture uploads: sign-in, origin and size are checked before the file is read), `/api/content/check` (bulk upload check: the same checks before reading; the browser opens the zip and sends content.json and the picture list), `/api/content/picture` (one picture of a bulk upload, prepared in the browser as on the Media page; the same checks), `/api/content/import` (saves a checked batch; the same checks), `/api/content/backup` (backup data, Superadmin; read only) and `/api/content/backup/saved` (logs a finished backup), `/api/content/restore/check`, `/api/content/restore/picture` and `/api/content/restore` (restore, Superadmin; see Restore above), `/api/handbook/audio/[itemId]` (Listen: checks the candidate's live sign-in, test type and up-to-date audio in their listening language, then sends the browser to a short-lived private link)
- `components/admin/` — compact admin console UI (sidebar shell, tables, row menus, slide-in panels, `ActionForm`, `Pagination`); admin pages must build from these. Candidate pages keep the large, simple style.
- `components/candidate/` — candidate page shell (header, `PageBody`), home-screen section cards and the shared candidate styles (`buttons.ts`: buttons, cards, choice rows, badges, bars, error box)
- `components/icons.tsx` — every icon in the app (Phosphor Icons, MIT licence), used as `<Icon name="…" />`; colours are the named set in `app/globals.css`
- `components/use-latest.ts`, `components/use-browser-value.ts` — shared client hooks: the latest value for handlers and effects; values only the browser knows (address, saved on/off choices)
- `components/learning/` — candidate-facing renderers: blocks, questions (`questions/`), the fixed-page book reader, the reader bar/Settings, and the focused frame shared by Practice and the Mock test (`focused-shell.tsx`)
- `lib/auth/` — JWT signing/verification, session cookie, role guard, the office network check (`office-network.ts`; the visitor's address is read in one place, `ipFromHeaders` in `lib/audit/visitor-address.ts`, setting `TRUSTED_PROXY_HOPS`), login and record limits, who edits content (`content-editors.ts`), small-request checks
- `lib/audit/` — activity and login logs (every loggable action is listed in `lib/audit/actions.ts`) and login-record archiving
- `lib/db/` — shared Postgres pool, transaction helper, LIKE escaping, quoted names, case-insensitive unique names (`names.ts`), the migration record check (`schema-version.ts`)
- `lib/users/` — display-name and sign-in (email/password) rules shared by account, admin and candidate forms, and the password suggested on the New candidate form
- `lib/candidates/` — access dates (UK time), test type switching, the candidate home, one candidate for staff (`detail.ts`, `paths.ts`), and the unusual sign-ins flag (`signins.ts`; numbers in `SIGNIN_FLAG`, `lib/limits.ts`; device ids from `lib/auth/device.ts`)
- `lib/content/import/` — bulk upload: the batch format (`format.ts`, browser-safe), the check against the portal and the database (`check.ts`), item conversion to the portal's shapes (`convert.ts`), the browser zip reader (`zip.ts`, fflate), picture import (`pictures.ts`), the import itself (`run.ts`) and limits
- `lib/content/backup/` — Backup & Restore: who sees which tab (`access.ts`), the backup format (`format.ts`, browser-safe), reading the snapshot and logging (`export.ts`, server), building the zip (`zip.ts`, browser), opening a backup and running a restore (`open.ts`, browser), the restore itself (`restore.ts`, server) and sizes (`limits.ts`)
- `lib/handbook/` — Handbook structure (sections, chapters, locks) and chapter–test type links
- `lib/content/` — Handbook page blocks (types, validation, **bold** markup), book sheet rules and the book loaders
- `lib/questions/` — question types (`types/`), validation, server-side marking, the safe client shape, shuffling, bank queries and the Practice/Mock question pool (`pool.ts`)
- `lib/practice/` — Practice: Smart practice picking, runs and reports (server-marked)
- `components/candidate/well-prepared.tsx` — the Well prepared panel (a mock test at 90% or more: mock results and My progress), with the test area's Book your test link (`test_areas.booking_url`, set on Test Types → Booking link; check in `lib/booking.ts`)
- `lib/mock/` — Mock test: the draw (50 questions: 8 from a specialist test type's own chapter, the rest spread across chapters by size), tests in progress, deadline and marking
- `lib/faq/` — General queries: questions in order and the support contact details (`types.ts` safe in forms)
- `lib/progress/` — candidates' progress per test type (Handbook pages done, question results), the My progress overview and the readiness score (`readiness.ts`, pure); not activity-log data
- `lib/storage/` — the only code that talks to the storage provider (upload, delete, signed links; pictures, archive, audio and database backup buckets) and the total stored (`usage.ts`, for the storage cap)
- `lib/voice/` — Handbook translations and audio: languages (kept in the database, read through `language-store.ts`; the list of languages that can be added is `language-catalogue.ts` (one line each); managing them is `language-admin.ts`, the spoken phrases' rules `phrases.ts`), what is read aloud, translation checks, saving translations (`page-translations.ts`), page audio (`page-audio.ts`; the audio files themselves in `audio-files.ts`), question pages' translations and audio (`question-voice.ts`, shared parts in `question-listen.ts`), the Handbook-wide list (`overview.ts`), what candidates hear and their listening language (`listen.ts`), the voice services behind `services.ts` (Google Cloud Translation and Text-to-Speech in `google.ts`; Gemini in `gemini.ts` for languages the list gives to it (Welsh audio); a stand-in in `fake.ts`), MP3 encoding and each staff member's hourly allowance in characters (`quota.ts`, with monthly totals per service)
- `lib/media/` — image checks (real type and size from the file), in-browser WebP conversion, saving uploads and the storage cap (`upload.ts`)
- `lib/database-backup/` — the daily and manual database backups (see `docs/database-backups.md`)
- `lib/hosting.ts` — sizes set by the host and the storage plan (`HOST_REQUEST_LIMIT_MB`, `STORAGE_LIMIT_MB`; server only)
- `lib/ids.ts`, `lib/bytes.ts`, `lib/text.ts`, `lib/format.ts`, `lib/limits.ts`, `lib/forms.ts`, `lib/params.ts` — small shared helpers (id checks, text clean-up, display formats, length limits, form results, URL parameters)
- `lib/brand.ts`, `lib/layout.ts` — logo and phone screen sizes
- `proxy.ts` — route protection by role, block and expiry
- `supabase/limited-login.sql` — creates the site's own database login (`ycc_portal`, rows only); see `docs/deploy-aws.md`
- `scripts/` — `generate-hash.mjs` (`npm run hash`), `restore-database.mjs` (`npm run restore-database`, loads a database backup into a fresh database)
- `supabase/` — schema, migrations and seed
- `docs/` — architecture, decisions, conventions, operations, the go-live checklist, AWS setup, switching host later

This project runs Next.js 16, which differs from older versions. See `AGENTS.md` and `node_modules/next/dist/docs/` before changing routing, data fetching or config.

## Third-party licences

MP3 encoding uses LAME through `@breezystack/lamejs` (LGPL-3.0; https://lame.sourceforge.io), used unmodified as a separate package. Icons: Phosphor Icons (MIT).
