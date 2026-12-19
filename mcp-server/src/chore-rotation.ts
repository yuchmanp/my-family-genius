// Mirrors ../src/lib/chore-rotation.ts in the main app — duplicated rather
// than imported because this package builds/deploys independently of the
// Next.js app. If the rotation anchor or logic ever changes there, update
// it here too.

export const ROTATION_WEEKS = 3;
const ANCHOR_ISO = "2026-07-19"; // Sun 2026-07-19 = rotation week 0

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

export function rotationWeekForDate(isoDate: string): number {
  const date = Date.parse(isoDate + "T00:00:00Z");
  const anchor = Date.parse(ANCHOR_ISO + "T00:00:00Z");
  const week = Math.floor((date - anchor) / MS_PER_WEEK);
  return ((week % ROTATION_WEEKS) + ROTATION_WEEKS) % ROTATION_WEEKS;
}
