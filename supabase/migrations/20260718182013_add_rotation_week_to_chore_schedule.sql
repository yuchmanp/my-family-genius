-- Add a 3-week rotation dimension to the chore schedule.
-- rotation_week 0/1/2 lets the same day-of-week hold different kid<->chore
-- assignments each week, cycling every three weeks.

ALTER TABLE public.chore_schedule
  ADD COLUMN rotation_week SMALLINT NOT NULL DEFAULT 0
  CHECK (rotation_week BETWEEN 0 AND 2);

CREATE INDEX idx_chore_schedule_rotation
  ON public.chore_schedule(rotation_week, day_of_week);
