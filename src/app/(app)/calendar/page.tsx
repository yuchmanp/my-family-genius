import { Suspense } from "react";
import { getCurrentMember } from "@/lib/supabase-server";
import { israelDay } from "@/lib/time";
import type { Event, Project, ProjectTask, CalendarEntry, GoogleCalendarLink, SchoolTest } from "@/lib/database.types";
import { fetchIcalEvents } from "@/lib/google-calendar";
import CalendarView from "@/components/calendar/CalendarView";
import GoogleCalendarSettings from "@/components/calendar/GoogleCalendarSettings";

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function addYears(dateStr: string, years: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().slice(0, 10);
}

function expandRecurringEvent(ev: Event): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  const repeat = ev.repeat ?? "none";
  if (repeat === "none") {
    entries.push({
      id: `event-${ev.id}`,
      title: ev.title,
      date: ev.start_date,
      time: ev.start_time,
      type: "event",
      source_id: ev.id,
    });
    return entries;
  }

  // Expand up to repeat_end_date or 1 year from now
  const now = new Date();
  const oneYearOut = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
    .toISOString()
    .slice(0, 10);
  const endDate = ev.repeat_end_date ?? oneYearOut;

  let current = ev.start_date;
  let i = 0;
  while (current <= endDate && i < 365) {
    entries.push({
      id: `event-${ev.id}-${i}`,
      title: ev.title,
      date: current,
      time: ev.start_time,
      type: "event",
      source_id: ev.id,
      repeat,
    });

    i++;
    if (repeat === "daily") current = addDays(ev.start_date, i);
    else if (repeat === "weekly") current = addDays(ev.start_date, i * 7);
    else if (repeat === "monthly") current = addMonths(ev.start_date, i);
    else if (repeat === "yearly") current = addYears(ev.start_date, i);
    else break;
  }

  return entries;
}

export default async function CalendarPage() {
  const { supabase, member } = await getCurrentMember();
  const isKid = member.role === "kid";
  // events/school_tests are capped as a safety net against unbounded growth
  // (a bug, or years of accumulated rows) blowing up this page's payload —
  // not expected to ever bind in normal use for a 5-person family.
  const [{ data: events }, { data: projects }, { data: projectTasks }, { data: calendarLinks }, { data: schoolTests }] =
    await Promise.all([
      supabase.from("events").select("id, title, description, start_date, start_time, end_date, end_time, assignee, repeat, repeat_end_date, invitees, external_emails").order("start_date", { ascending: true }).limit(2000),
      supabase.from("projects").select("id, name, status, due_date, assignee").order("created_at", { ascending: true }),
      supabase.from("project_tasks").select("id, project_id, name, done, due_date").order("created_at", { ascending: true }),
      supabase.from("google_calendar_links").select("id, member_name, ical_url").order("member_name"),
      supabase.from("school_tests").select("id, kid_name, subject, test_date").order("test_date", { ascending: true }).limit(2000),
    ]);

  const entries: CalendarEntry[] = [];

  const allEvents = ((events as Event[]) ?? []).filter(
    (ev) =>
      !isKid ||
      (!ev.assignee && (!ev.invitees || ev.invitees.length === 0)) ||
      ev.assignee === member.name ||
      (ev.invitees && ev.invitees.includes(member.name))
  );
  for (const ev of allEvents) {
    entries.push(...expandRecurringEvent(ev));
  }

  const allProjects = ((projects as Project[]) ?? []).filter(
    (p) => !isKid || !p.assignee || p.assignee === member.name
  );
  for (const proj of allProjects) {
    if (proj.due_date) {
      entries.push({
        id: `project-${proj.id}`,
        title: `🔨 ${proj.name}`,
        date: proj.due_date,
        time: null,
        type: "project",
        source_id: proj.id,
      });
    }
  }

  for (const task of (projectTasks as ProjectTask[]) ?? []) {
    if (task.due_date && !task.done) {
      const project = ((projects as Project[]) ?? []).find((p) => p.id === task.project_id);
      entries.push({
        id: `task-${task.id}`,
        title: `${project ? project.name + ": " : ""}${task.name}`,
        date: task.due_date,
        time: null,
        type: "task",
        source_id: task.id,
      });
    }
  }

  // School tests
  const allTests = ((schoolTests as SchoolTest[]) ?? []).filter(
    (t) => !isKid || t.kid_name === member.name
  );
  for (const test of allTests) {
    entries.push({
      id: `test-${test.id}`,
      title: `${test.kid_name}: ${test.subject}`,
      date: test.test_date,
      time: null,
      type: "test",
      source_id: test.id,
    });
  }

  const allLinks = (calendarLinks as GoogleCalendarLink[]) ?? [];
  const links = isKid ? allLinks.filter((l) => l.member_name === member.name) : allLinks;

  // Start iCal fetches immediately but don't await — let Suspense handle it
  const icalPromise = Promise.all(links.map(fetchIcalEvents));
  const todayStr = israelDay().dateStr;

  return (
    <>
      <h1 className="text-2xl font-bold mb-6">Calendar</h1>
      <Suspense fallback={
        <CalendarView events={allEvents} entries={entries} today={todayStr} memberName={member.name} />
      }>
        <CalendarWithIcal
          events={allEvents}
          dbEntries={entries}
          today={todayStr}
          memberName={member.name}
          icalPromise={icalPromise}
        />
      </Suspense>
      <GoogleCalendarSettings links={links} />
    </>
  );
}

async function CalendarWithIcal({
  events,
  dbEntries,
  today,
  memberName,
  icalPromise,
}: {
  events: Event[];
  dbEntries: CalendarEntry[];
  today: string;
  memberName: string;
  icalPromise: Promise<CalendarEntry[][]>;
}) {
  const icalResults = await icalPromise;
  const allEntries = [...dbEntries];
  for (const icalEntries of icalResults) {
    allEntries.push(...icalEntries);
  }

  return (
    <CalendarView events={events} entries={allEntries} today={today} memberName={memberName} />
  );
}
