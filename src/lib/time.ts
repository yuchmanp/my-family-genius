// Timezone helpers. The family lives in Israel (Asia/Jerusalem, UTC+2/+3 with
// DST); Vercel serverless runs in UTC. Anything that reasons about "today" or
// "the start of today" must anchor to Israel local time, not the server's UTC
// clock, or it can be off by one day near midnight.

const ISRAEL_TZ = "Asia/Jerusalem";

/** Israel UTC offset in minutes (+120 or +180) applying at a given UTC instant. */
function israelOffsetAt(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ISRAEL_TZ,
    timeZoneName: "shortOffset",
  }).formatToParts(instant);
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+2";
  const match = /GMT([+-]\d+)/.exec(tzName);
  return match ? parseInt(match[1], 10) * 60 : 120;
}

export interface IsraelDayInfo {
  /** Israel calendar date, `YYYY-MM-DD`. */
  dateStr: string;
  /** Day of week for that date, 0=Sun..6=Sat. */
  dayOfWeek: number;
  /** The instant Israel local midnight (start of `dateStr`) began, as UTC. */
  midnightUtc: Date;
}

/** Resolve the Israel-local day for a given instant (defaults to now). */
export function israelDay(at: Date = new Date()): IsraelDayInfo {
  const dateStr = at.toLocaleDateString("en-CA", { timeZone: ISRAEL_TZ }); // YYYY-MM-DD
  const dayOfWeek = new Date(dateStr + "T00:00:00Z").getUTCDay();

  // midnightUtc must reflect the offset active AT local midnight — not at
  // noon the same day. On Israel's two DST-transition days a year (both at
  // 02:00 local), those offsets can differ, and using noon's offset for
  // midnight was off by exactly one hour. Fix via one refinement step:
  // guess using noon's offset, then re-sample the offset at the resulting
  // candidate instant itself (querying a specific UTC instant's offset is
  // never ambiguous, unlike a local wall-clock time during a transition).
  const guessOffset = israelOffsetAt(new Date(dateStr + "T12:00:00Z"));
  const candidateMidnight = new Date(Date.parse(dateStr + "T00:00:00Z") - guessOffset * 60000);
  const offsetMin = israelOffsetAt(candidateMidnight);
  const midnightUtc = new Date(Date.parse(dateStr + "T00:00:00Z") - offsetMin * 60000);

  return { dateStr, dayOfWeek, midnightUtc };
}
