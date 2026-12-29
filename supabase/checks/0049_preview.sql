-- Read-only preview of migration 0049: run it first; it changes nothing. One row per candidate.
-- "new_end" is what 0049 will set; candidates with no enrolment date are listed as "left as it is".
select u.email,
       u.is_blocked as blocked,
       to_char(u.access_start_at at time zone 'Europe/London', 'FMDD Mon YYYY') as enrolled,
       coalesce(to_char(u.access_expires_at at time zone 'Europe/London', 'FMDD Mon YYYY'), 'No end date') as current_end,
       case when u.access_start_at is null then 'left as it is'
            else to_char(((u.access_start_at at time zone 'Europe/London')::date + interval '30 months')::date, 'FMDD Mon YYYY')
       end as new_end
from users u
where u.role = 'candidate'
order by u.access_start_at nulls last, u.email;
