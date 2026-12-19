// One date style for the whole app: "Sun 20 Dec" (plus the year when it isn't
// this year), "Today" / "Tomorrow" / "Yesterday" where that reads better, and
// 24h times. Screens used to mix 2026-12-20, 3/13/2026 and bare day names.
//
// Date-only strings ("YYYY-MM-DD") are calendar dates: they are formatted as-is,
// never shifted by a timezone. Timestamps are shown in Israel time, where the
// family is, whatever timezone the code happens to run in (Vercel is UTC).

const TZ = "Asia/Jerusalem";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parts(input: string | Date): { date: Date; timeZone: string } {
  if (typeof input === "string" && DATE_ONLY.test(input)) {
    return { date: new Date(input + "T12:00:00Z"), timeZone: "UTC" };
  }
  return { date: typeof input === "string" ? new Date(input) : input, timeZone: TZ };
}

/** Israel-local calendar date of an instant (or a date-only string as-is), YYYY-MM-DD. */
export function dayKey(input: string | Date): string {
  const { date, timeZone } = parts(input);
  return date.toLocaleDateString("en-CA", { timeZone });
}

function todayKey(): string {
  return dayKey(new Date());
}

function shift(key: string, days: number): string {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Sun 20 Dec", or "Sun 20 Dec 2025" outside the current year. */
export function formatDay(input: string | Date, today: string = todayKey()): string {
  const { date, timeZone } = parts(input);
  const sameYear = dayKey(input).slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).replace(",", "");
}

/** "Today", "Tomorrow", "Yesterday", or formatDay(). */
export function relativeDay(input: string | Date, today: string = todayKey()): string {
  const key = dayKey(input);
  if (key === today) return "Today";
  if (key === shift(today, 1)) return "Tomorrow";
  if (key === shift(today, -1)) return "Yesterday";
  return formatDay(input, today);
}

/** "14:05" in Israel time. */
export function formatTime(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return date.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

/** "Today 14:05", "Sun 13 Mar 09:12". */
export function formatDateTime(input: string | Date, today: string = todayKey()): string {
  return `${relativeDay(input, today)} ${formatTime(input)}`;
}

/** Whole days from `today` to a date-only string (negative = in the past). */
export function daysUntil(dateStr: string, today: string = todayKey()): number {
  return Math.round(
    (Date.parse(dateStr + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / 86_400_000
  );
}
