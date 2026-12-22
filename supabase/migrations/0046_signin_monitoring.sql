-- 0046: flag candidates whose sign-ins come from many addresses and devices, so their Admin can warn or block them.
-- Adds a device to each sign-in record and the review/warning dates to candidates. No existing data changes.

begin;

-- Gives up (changing nothing) rather than making live visitors wait behind it; just run it again.
set local lock_timeout = '5s';

-- Successful candidate sign-ins: a random id the browser keeps (one per browser), and its name, e.g. "Chrome on Android".
alter table auth_events add column device_id uuid;
alter table auth_events add column device_label varchar(60);

-- Candidates only. Sign-ins before the later of these two no longer count towards the flag.
alter table users add column signins_reviewed_at timestamptz;
alter table users add column warned_at timestamptz;
-- The candidate tapped "I understand" on the warning (a warning is waiting while this is older than warned_at).
alter table users add column warning_acknowledged_at timestamptz;
alter table users add column warning_count smallint not null default 0 constraint users_warning_count_check check (warning_count >= 0);
alter table users add constraint users_signin_review_check check (
  role = 'candidate' or (signins_reviewed_at is null and warned_at is null and warning_acknowledged_at is null and warning_count = 0)
);

insert into schema_migrations (name) values ('0046_signin_monitoring');

commit;
