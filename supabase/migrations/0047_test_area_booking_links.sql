-- 0047: a booking link per test area, shown to candidates who score 90% or more in a mock test. Starts empty.

begin;

-- Gives up (changing nothing) rather than making live visitors wait behind it; just run it again.
set local lock_timeout = '5s';

-- Where candidates book the real test (https only); empty = no Book your test button.
alter table test_areas add column booking_url varchar(500)
  constraint test_areas_booking_url_check check (booking_url is null or booking_url ~ '^https://[^\s]+$');

insert into schema_migrations (name) values ('0047_test_area_booking_links');

commit;
