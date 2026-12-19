// Chore schedule runs on a 3-week rotation (rotation_week 0/1/2). The "live"
// week is derived purely from the calendar date — no stored cursor to advance.
//
// ANCHOR is the Sunday on which rotation week 0 begins. Weeks are counted in
// whole 7-day blocks from that Sunday, mod 3. To re-phase which week is live
// (e.g. if the rotation drifts by a week), shift ANCHOR by ±7 days.

export const ROTATION_WEEKS = 3;

// Sun 2026-07-19 = rotation week 0 (confirmed with the family).
const ANCHOR_ISO = "2026-07-19";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Rotation week (0..2) for a given `YYYY-MM-DD` date string. Uses UTC-midnight
 * date arithmetic so it is DST-safe and matches the UTC date the app threads
 * through as `today`.
 */
export function rotationWeekForDate(isoDate: string): number {
  const date = Date.parse(isoDate + "T00:00:00Z");
  const anchor = Date.parse(ANCHOR_ISO + "T00:00:00Z");
  const week = Math.floor((date - anchor) / MS_PER_WEEK);
  return ((week % ROTATION_WEEKS) + ROTATION_WEEKS) % ROTATION_WEEKS;
}
