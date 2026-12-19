-- Seed rotation weeks 1 and 2 of the chore schedule.
-- Week 0 is seeded by migration 00000000000010 and carries rotation_week = 0
-- by default once the column exists. Weeks 1 and 2 start as copies of week 0
-- with the kids rotated (Kid1 -> Kid2 -> Kid3 -> Kid1), so each kid gets a
-- different set of chores each week. Edit chore_schedule to suit your family.
--
-- Guarded by NOT EXISTS: a no-op once weeks 1 and 2 hold any rows.

insert into public.chore_schedule (kid_name, chore_name, day_of_week, rotation_week)
select
  case kid_name when 'Kid1' then 'Kid2' when 'Kid2' then 'Kid3' else 'Kid1' end,
  chore_name, day_of_week, 1
from public.chore_schedule
where rotation_week = 0
  and not exists (select 1 from public.chore_schedule where rotation_week = 1);

insert into public.chore_schedule (kid_name, chore_name, day_of_week, rotation_week)
select
  case kid_name when 'Kid1' then 'Kid3' when 'Kid2' then 'Kid1' else 'Kid2' end,
  chore_name, day_of_week, 2
from public.chore_schedule
where rotation_week = 0
  and not exists (select 1 from public.chore_schedule where rotation_week = 2);
