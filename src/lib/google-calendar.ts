// Google Calendar events via each member's secret iCal URL. Shared by the
// calendar page and School Tests (which picks out tests written in Google).
import { assertSafeCalendarUrl, assertSafeResolvedHost } from "@/lib/safe-url";
import type { CalendarEntry, GoogleCalendarLink } from "@/lib/database.types";

interface IcalEvent {
  summary: string;
  uid: string;
  dtstart: string; // YYYYMMDD or YYYYMMDDTHHMMSSZ
}

function parseIcal(text: string): IcalEvent[] {
  const events: IcalEvent[] = [];
  const blocks = text.split("BEGIN:VEVENT");
  for (let i = 1; i < blocks.length; i++) {
    const block = blocks[i].split("END:VEVENT")[0];
    const get = (key: string) => {
      // Handle lines like "DTSTART:20260301" or "DTSTART;VALUE=DATE:20260301"
      const re = new RegExp(`^${key}[;:](.*)$`, "m");
      const m = block.match(re);
      if (!m) return "";
      // If there's a colon after params, take the value part
      const val = m[1];
      const colonIdx = val.indexOf(":");
      return colonIdx >= 0 ? val.slice(colonIdx + 1).trim() : val.trim();
    };
    const summary = get("SUMMARY");
    const uid = get("UID");
    const dtstart = get("DTSTART");
    if (dtstart) {
      events.push({ summary: summary || "Google Event", uid, dtstart });
    }
  }
  return events;
}

function icalDateToStrings(dtstart: string): { date: string; time: string | null } {
  // Formats: 20260301, 20260301T140000Z, 20260301T140000
  const clean = dtstart.replace(/\r/g, "");
  if (clean.length === 8) {
    // All-day event: YYYYMMDD
    return {
      date: `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`,
      time: null,
    };
  }

  if (clean.endsWith("Z") && clean.length >= 16) {
    // UTC timestamp — convert to Israel time
    const year = parseInt(clean.slice(0, 4));
    const month = parseInt(clean.slice(4, 6)) - 1;
    const day = parseInt(clean.slice(6, 8));
    const hour = parseInt(clean.slice(9, 11));
    const min = parseInt(clean.slice(11, 13));
    const utc = new Date(Date.UTC(year, month, day, hour, min));
    const local = new Date(utc.toLocaleString("en-US", { timeZone: "Asia/Jerusalem" }));
    const localDate = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
    const localTime = `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`;
    return { date: localDate, time: localTime };
  }

  // Local time (no Z suffix) — use as-is
  const datePart = `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  const timePart = clean.length >= 15
    ? `${clean.slice(9, 11)}:${clean.slice(11, 13)}`
    : null;
  return { date: datePart, time: timePart };
}

const MAX_ICAL_REDIRECTS = 3;

async function fetchIcalSafely(startUrl: string): Promise<Response | null> {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= MAX_ICAL_REDIRECTS; hop++) {
    // Re-validate on every hop: DNS can change between calls (rebinding),
    // and a redirect target has never been checked at all otherwise.
    currentUrl = assertSafeCalendarUrl(currentUrl);
    await assertSafeResolvedHost(currentUrl);
    const res = await fetch(currentUrl, {
      redirect: "manual",
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return res;
  }
  return null; // too many redirects
}

export async function fetchIcalEvents(link: GoogleCalendarLink): Promise<CalendarEntry[]> {
  const entries: CalendarEntry[] = [];
  try {
    // Re-validate at fetch time: rows stored before URL validation existed (or
    // written directly to the DB) must not turn this into an SSRF request.
    const res = await fetchIcalSafely(link.ical_url);
    if (!res || !res.ok) return entries;
    const text = await res.text();
    const parsed = parseIcal(text);
    for (const ev of parsed) {
      const { date, time } = icalDateToStrings(ev.dtstart);
      entries.push({
        id: `google-${link.id}-${ev.uid || date}`,
        title: ev.summary,
        date,
        time,
        type: "google",
        source_id: link.id,
        memberName: link.member_name,
      });
    }
  } catch {
    // Silently skip failed fetches
  }
  return entries;
}

