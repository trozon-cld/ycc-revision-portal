-- 0045: each test area uses a Handbook. Test areas with the same number share its sections and chapters (General and
-- Specialist: 1); section order, titles and "linked to every test type" work within one Handbook. No content changes.

begin;

-- Gives up (changing nothing) rather than making live visitors wait behind it; just run it again.
set local lock_timeout = '5s';

alter table test_areas add column handbook_no smallint not null default 1 constraint test_areas_handbook_no_check check (handbook_no > 0);
alter table sections add column handbook_no smallint not null default 1 constraint sections_handbook_no_check check (handbook_no > 0);
alter table chapters add column handbook_no smallint not null default 1 constraint chapters_handbook_no_check check (handbook_no > 0);

alter table sections drop constraint sections_position_key;
-- Deferred so a reorder can swap two positions.
alter table sections add constraint sections_handbook_position_key unique (handbook_no, position) deferrable initially deferred;
alter table sections add constraint sections_id_handbook_key unique (id, handbook_no);

-- A chapter is always in its section's Handbook.
alter table chapters drop constraint chapters_section_id_fkey;
alter table chapters add constraint chapters_section_id_fkey
  foreign key (section_id, handbook_no) references sections (id, handbook_no) on update cascade on delete restrict;

drop index sections_title_key;
create unique index sections_title_key on sections (handbook_no, lower(title));
drop index chapters_title_key;
create unique index chapters_title_key on chapters (handbook_no, lower(title));

-- A test type's book only has chapters of the Handbook its test area uses. Checked at the end of the transaction,
-- because restoring a database backup loads the links before the test types.
create function check_test_type_chapter_handbook() returns trigger
language plpgsql as $$
begin
  if exists (
    select 1
    from test_type_chapters l
    join chapters c on c.id = l.chapter_id
    join test_types t on t.id = l.test_type_id
    join test_areas a on a.id = t.test_area_id
    where l.test_type_id = new.test_type_id and l.chapter_id = new.chapter_id and a.handbook_no <> c.handbook_no
  ) then
    raise exception 'A chapter can only be in test types that use its Handbook'
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger test_type_chapters_handbook_check
  after insert or update on test_type_chapters
  deferrable initially deferred
  for each row execute function check_test_type_chapter_handbook();

insert into schema_migrations (name) values ('0045_test_area_handbooks');

commit;
