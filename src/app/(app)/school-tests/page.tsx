import { getCurrentMember } from "@/lib/supabase-server";
import type { GoogleCalendarLink, SchoolTest } from "@/lib/database.types";
import { israelDay } from "@/lib/time";
import { fetchIcalEvents } from "@/lib/google-calendar";
import { KIDS, KID_ALIASES } from "@/lib/family";
import SchoolTestsView, { type GoogleTest } from "@/components/school-tests/SchoolTestsView";

// Titles that look like a test, in Hebrew or English.
const TEST_TITLE = /מבחן|בוחן|מבדק|\b(test|quiz|exam)\b/i;

function kidFor(title: string, calendarOwner: string): string | null {
  for (const kid of KIDS) {
    if ([kid, ...KID_ALIASES[kid]].some((n) => title.includes(n))) return kid;
  }
  return (KIDS as readonly string[]).includes(calendarOwner) ? calendarOwner : null;
}

/** Tests the kids put in Google Calendar but not (yet) in the app. */
async function googleTests(
  links: GoogleCalendarLink[],
  tracked: SchoolTest[],
  today: string
): Promise<GoogleTest[]> {
  const horizon = new Date(today + "T12:00:00Z");
  horizon.setUTCDate(horizon.getUTCDate() + 90);
  const until = horizon.toISOString().slice(0, 10);
  // Never let a slow calendar hold the page up.
  const timeout = new Promise<[]>((resolve) => setTimeout(() => resolve([]), 3000));
  const perLink = await Promise.race([Promise.all(links.map(fetchIcalEvents)), timeout]);
  const seen = new Set<string>();
  const out: GoogleTest[] = [];
  for (const entry of perLink.flat()) {
    if (entry.date < today || entry.date > until || !TEST_TITLE.test(entry.title)) continue;
    const kid = kidFor(entry.title, entry.memberName ?? "");
    if (tracked.some((t) => t.test_date === entry.date && (!kid || t.kid_name === kid))) continue;
    const key = `${entry.date}|${entry.title}`;
    if (seen.has(key)) continue; // same event shared into two calendars
    seen.add(key);
    out.push({ id: entry.id, title: entry.title, date: entry.date, kid, owner: entry.memberName ?? "" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export default async function SchoolTestsPage() {
  const { supabase, member } = await getCurrentMember();
  const isKid = member.role === "kid";
  // Capped as a safety net against unbounded growth (a bug, or years of
  // accumulated rows) blowing up the page payload — not expected to ever
  // bind in normal use for a 5-person family.
  const [{ data: tests }, { data: links }] = await Promise.all([
    supabase
      .from("school_tests")
      .select("id, kid_name, subject, test_date, notes, grade")
      .order("test_date", { ascending: true })
      .limit(2000),
    supabase.from("google_calendar_links").select("id, member_name, ical_url"),
  ]);

  const today = israelDay().dateStr;
  const allLinks = (links as GoogleCalendarLink[]) ?? [];
  const myLinks = isKid ? allLinks.filter((l) => l.member_name === member.name) : allLinks;
  const tracked = (tests as SchoolTest[]) ?? [];

  return (
    <>
      <h1 className="text-2xl font-bold mb-6">School Tests</h1>
      <SchoolTestsView
        tests={tracked}
        googleTests={await googleTests(myLinks, tracked, today)}
        memberName={member.name}
        memberRole={member.role}
        today={today}
      />
    </>
  );
}
