-- 0048: whether a candidate sees their access end date (and the warnings before it). Do not show by default.

begin;

-- Gives up (changing nothing) rather than making live visitors wait behind it; just run it again.
set local lock_timeout = '5s';

-- Candidates only: false = no "Access until" and no ending-soon warnings on their pages (staff always see the date).
alter table users add column show_access_end boolean not null default false;

insert into schema_migrations (name) values ('0048_access_end_visibility');

commit;
