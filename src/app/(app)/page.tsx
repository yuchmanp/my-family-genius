import Link from "next/link";
import { navAreas } from "@/config/navigation";
import { getCurrentMember } from "@/lib/supabase-server";
import type { ChoreScheduleEntry, Event, FamilyMessage, SchoolTest } from "@/lib/database.types";
import AreaCard from "@/components/AreaCard";
import { israelDay } from "@/lib/time";
import { rotationWeekForDate } from "@/lib/chore-rotation";
import { KIDS } from "@/lib/family";
import { relativeDay } from "@/lib/format-date";

/** Does a (possibly repeating) event fall on `day`? Mirrors the calendar's expansion. */
function occursOn(ev: Event, day: string, dow: number): boolean {
  if (ev.start_date > day) return false;
  if (ev.repeat_end_date && ev.repeat_end_date < day) return false;
  switch (ev.repeat) {
    case "daily": return true;
    case "weekly": return new Date(ev.start_date + "T00:00:00Z").getUTCDay() === dow;
    case "monthly": return ev.start_date.slice(8) === day.slice(8);
    case "yearly": return ev.start_date.slice(5) === day.slice(5);
    default: return ev.start_date === day || (!!ev.end_date && ev.end_date >= day);
  }
}

export default async function Home() {
  const { supabase, member } = await getCurrentMember();
  const isParent = member.role === "parent";
  const { dateStr: today, dayOfWeek } = israelDay();
  const weekAhead = new Date(today + "T12:00:00Z");
  weekAhead.setUTCDate(weekAhead.getUTCDate() + 7);
  const until = weekAhead.toISOString().slice(0, 10);

  const [{ data: messages }, { data: schedule }, { data: events }, { data: tests }, { data: meals }] =
    await Promise.all([
      supabase
        .from("family_messages")
        .select("id, author, message, pinned")
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(3),
      supabase
        .from("chore_schedule")
        .select("id, kid_name, chore_name, day_of_week, rotation_week, time_of_day, last_completed")
        .eq("day_of_week", dayOfWeek)
        .eq("rotation_week", rotationWeekForDate(today)),
      supabase
        .from("events")
        .select("id, title, start_date, start_time, end_date, repeat, repeat_end_date")
        .lte("start_date", today)
        .limit(500),
      supabase
        .from("school_tests")
        .select("id, kid_name, subject, test_date")
        .gte("test_date", today)
        .lte("test_date", until)
        .order("test_date")
        .limit(5),
      // RLS returns nothing to kids; the dinner line is parents-only anyway.
      isParent
        ? supabase.from("meal_plan").select("meal").eq("day_of_week", dayOfWeek).limit(1)
        : Promise.resolve({ data: [] as { meal: string }[] }),
    ]);

  const recentMessages = (messages as FamilyMessage[]) ?? [];

  // Chores due today: a kid sees their own, a parent sees each kid's tally.
  const todays = (schedule as ChoreScheduleEntry[]) ?? [];
  const doneToday = (e: ChoreScheduleEntry) =>
    !!e.last_completed && israelDay(new Date(e.last_completed)).dateStr === today;
  const choreKids = isParent ? [...KIDS] : [member.name];
  const choreTally = choreKids
    .map((kid) => {
      const mine = todays.filter((e) => e.kid_name === kid);
      return { kid, done: mine.filter(doneToday).length, total: mine.length };
    })
    .filter((t) => t.total > 0);

  const todaysEvents = ((events as Event[]) ?? [])
    .filter((ev) => occursOn(ev, today, dayOfWeek))
    .sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? ""));
  const upcomingTests = ((tests as SchoolTest[]) ?? []).filter(
    (t) => isParent || t.kid_name === member.name
  );
  const dinner = (meals as { meal: string }[] | null)?.[0]?.meal;

  return (
    <>
      <h1 className="text-2xl font-bold mb-1">Hi {member.name}</h1>
      <p className="text-muted mb-4">{new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })}</p>

      {/* Today at a glance */}
      <div className="rounded-2xl border-2 border-card-border bg-card p-4 shadow-sm mb-4 divide-y divide-card-border">
        <Link href="/chores" className="flex items-start gap-3 py-2 first:pt-0">
          <span className="text-xl" aria-hidden>🧹</span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-semibold text-muted uppercase tracking-wide">Chores today</span>
            {choreTally.length === 0 ? (
              <span className="text-sm">Nothing scheduled</span>
            ) : (
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {choreTally.map((t) => (
                  <span key={t.kid} className={t.done === t.total ? "text-sage" : ""}>
                    {isParent ? `${t.kid} ` : ""}
                    {t.done}/{t.total}
                    {t.done === t.total ? " ✓" : " done"}
                  </span>
                ))}
              </span>
            )}
          </span>
          <span className="text-muted" aria-hidden>›</span>
        </Link>

        <Link href="/calendar" className="flex items-start gap-3 py-2">
          <span className="text-xl" aria-hidden>📅</span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-semibold text-muted uppercase tracking-wide">Today</span>
            {todaysEvents.length === 0 ? (
              <span className="text-sm">No events</span>
            ) : (
              todaysEvents.slice(0, 3).map((ev) => (
                <span key={ev.id} className="flex gap-2 text-sm">
                  <span className="w-11 shrink-0 text-muted tabular-nums">{ev.start_time?.slice(0, 5) ?? "All day"}</span>
                  <span dir="auto" className="truncate">{ev.title}</span>
                </span>
              ))
            )}
          </span>
          <span className="text-muted" aria-hidden>›</span>
        </Link>

        {upcomingTests.length > 0 && (
          <Link href="/school-tests" className="flex items-start gap-3 py-2">
            <span className="text-xl" aria-hidden>📝</span>
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold text-muted uppercase tracking-wide">Tests this week</span>
              {upcomingTests.map((t) => (
                <span key={t.id} className="flex gap-2 text-sm">
                  <span className="w-20 shrink-0 text-muted">{relativeDay(t.test_date, today)}</span>
                  <span className="truncate">
                    <bdi dir="auto">{t.subject}</bdi>
                    {isParent && <span className="text-muted"> · {t.kid_name}</span>}
                  </span>
                </span>
              ))}
            </span>
            <span className="text-muted" aria-hidden>›</span>
          </Link>
        )}

        {isParent && (
          <Link href="/meal-plan" className="flex items-start gap-3 py-2 last:pb-0">
            <span className="text-xl" aria-hidden>🍽️</span>
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold text-muted uppercase tracking-wide">Dinner</span>
              <span dir="auto" className="block text-sm truncate">{dinner ?? "Not planned yet"}</span>
            </span>
            <span className="text-muted" aria-hidden>›</span>
          </Link>
        )}
      </div>

      {/* Quick-add buttons */}
      <div className="flex flex-wrap gap-2 mb-6">
        <Link
          href="/calendar"
          className="min-h-10 inline-flex items-center px-4 rounded-xl bg-lavender text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
        >
          + Event
        </Link>
        <Link
          href="/supermarket"
          className="min-h-10 inline-flex items-center px-4 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
        >
          + Shopping Item
        </Link>
        <Link
          href="/chores"
          className="min-h-10 inline-flex items-center px-4 rounded-xl bg-peach text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
        >
          + Chore
        </Link>
      </div>

      {/* Area tiles: the phone has the tab bar, so they only show from sm: up. */}
      <div className="hidden sm:grid grid-cols-2 gap-4">
        {navAreas
          .filter((area) => !area.parentOnly || isParent)
          .map((area) => (
            <AreaCard key={area.href} area={area} />
          ))}
      </div>

      {/* Message preview */}
      {recentMessages.length > 0 && (
        <div className="mt-6 sm:mt-8 rounded-2xl border-2 border-teal/50 bg-card p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Recent Messages</h2>
            <Link
              href="/messages"
              className="py-2 text-sm font-medium text-teal hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="space-y-2">
            {recentMessages.map((msg) => (
              <Link
                href="/messages"
                key={msg.id}
                className="block p-2 rounded-xl bg-background/50 border border-card-border"
              >
                <span className="flex items-center gap-2">
                  <span className="font-medium text-sm">{msg.author}</span>
                  {msg.pinned && <span className="text-xs">📌</span>}
                </span>
                <span dir="auto" className="block text-sm text-muted truncate">{msg.message}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
