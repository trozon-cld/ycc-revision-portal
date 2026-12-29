-- 0049 (one-off data fix): every candidate's access ends 2.5 years (30 months) after their enrolment, at the end of
-- that day UK time, with the end date not shown to them. Run supabase/checks/0049_preview.sql first to see the result.
-- Changes only users.access_expires_at and users.show_access_end of candidates, and logs each changed date.
-- Nothing else (staff, blocked status, passwords, sign-ins, progress) is touched; candidates stay signed in.

begin;

set local lock_timeout = '5s';

-- The new end of each candidate with an enrolment date (candidates without one are left as they are).
create temporary table access_fix on commit drop as
select u.id, u.email, u.access_expires_at as old_end,
       ((((u.access_start_at at time zone 'Europe/London')::date + interval '30 months')::date + 1)::timestamp
         at time zone 'Europe/London') - interval '1 millisecond' as new_end
from users u
where u.role = 'candidate' and u.access_start_at is not null;

-- Who the log entries are recorded as: the first Superadmin account (stops, changing nothing, if there is none).
create temporary table fix_actor on commit drop as
select id, email from users where role = 'superadmin' order by created_at, id limit 1;

do $$
begin
  if not exists (select 1 from fix_actor) then
    raise exception 'No Superadmin account to record the changes against; nothing was changed.';
  end if;
end $$;

insert into activity_logs (actor_id, actor_email, actor_role, action, target_type, target_id, target_label, details)
select a.id, a.email, 'superadmin', 'candidate.access_changed', 'candidate', f.id, f.email,
       jsonb_build_object(
         'from', coalesce(to_char(f.old_end at time zone 'Europe/London', 'FMDD Mon YYYY'), 'No end date'),
         'to', to_char(f.new_end at time zone 'Europe/London', 'FMDD Mon YYYY'),
         'source', 'Set to 2.5 years from enrolment (migration 0049)'
       )
from access_fix f cross join fix_actor a
where f.old_end is distinct from f.new_end;

update users u set access_expires_at = f.new_end
from access_fix f
where u.id = f.id and u.access_expires_at is distinct from f.new_end;

update users set show_access_end = false where role = 'candidate' and show_access_end;

-- Check before saving: every candidate with an enrolment date now ends exactly on their new date, none is shown.
do $$
begin
  if exists (select 1 from users u join access_fix f on f.id = u.id where u.access_expires_at is distinct from f.new_end)
     or exists (select 1 from users where role = 'candidate' and show_access_end) then
    raise exception 'Check failed; nothing was changed.';
  end if;
end $$;

insert into schema_migrations (name) values ('0049_fix_candidate_access_dates');

commit;
