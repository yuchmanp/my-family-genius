// Minimal mirror of ../src/lib/time.ts (just the today/day-of-week part —
// this server never needs midnightUtc). Keep in sync if that file changes.

const ISRAEL_TZ = "Asia/Jerusalem";

export interface IsraelToday {
  dateStr: string; // YYYY-MM-DD
  dayOfWeek: number; // 0=Sun..6=Sat
}

export function israelToday(at: Date = new Date()): IsraelToday {
  const dateStr = at.toLocaleDateString("en-CA", { timeZone: ISRAEL_TZ });
  const dayOfWeek = new Date(dateStr + "T00:00:00Z").getUTCDay();
  return { dateStr, dayOfWeek };
}
