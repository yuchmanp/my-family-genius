import { getCurrentMember } from "@/lib/supabase-server";
import type { Chore, ChoreScheduleEntry } from "@/lib/database.types";
import { rotationWeekForDate } from "@/lib/chore-rotation";
import { israelDay } from "@/lib/time";
import ChoresList from "@/components/chores/ChoresList";
import ChoreScheduleTable from "@/components/chores/ChoreScheduleTable";
import PushSubscribeButton from "@/components/chores/PushSubscribeButton";
import { KIDS } from "@/lib/family";

// Pure calendar-date arithmetic (Y-M-D +/- N days) — timezone-independent
// once anchored at noon UTC, so this needs no Israel-specific handling.
// Only "which day is today" and "which day did this timestamp fall on in
// Israel" need israelDay(); everything else is just date-string math.
function shiftDateStr(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function computeStreaks(entries: ChoreScheduleEntry[], todayStr: string): Record<string, number> {
  const streaks: Record<string, number> = {};

  for (const kid of KIDS) {
    const kidEntries = entries.filter((e) => e.kid_name === kid);
    if (kidEntries.length === 0) {
      streaks[kid] = 0;
      continue;
    }

    let streak = 0;
    // Start from yesterday (today might not be done yet)
    let dateStr = shiftDateStr(todayStr, -1);

    for (let d = 0; d < 60; d++) {
      const dayOfWeek = new Date(dateStr + "T00:00:00Z").getUTCDay();
      const rotationWeek = rotationWeekForDate(dateStr);

      // Get scheduled chores for this day within that date's rotation week
      const scheduled = kidEntries.filter(
        (e) => e.day_of_week === dayOfWeek && e.rotation_week === rotationWeek
      );
      if (scheduled.length === 0) {
        // No chores scheduled this day — skip
        dateStr = shiftDateStr(dateStr, -1);
        continue;
      }

      // Check if ALL scheduled chores were completed on this Israel-local date
      const allDone = scheduled.every((e) => {
        if (!e.last_completed) return false;
        return israelDay(new Date(e.last_completed)).dateStr === dateStr;
      });

      if (allDone) {
        streak++;
      } else {
        break;
      }

      dateStr = shiftDateStr(dateStr, -1);
    }

    streaks[kid] = streak;
  }

  return streaks;
}

export default async function ChoresPage() {
  const { supabase, member } = await getCurrentMember();

  const [{ data: chores }, { data: schedule }] = await Promise.all([
    supabase.from("chores").select("id, name, frequency, assignee, last_completed").order("created_at", { ascending: true }),
    supabase.from("chore_schedule").select("id, kid_name, chore_name, day_of_week, rotation_week, time_of_day, last_completed").order("created_at", { ascending: true }),
  ]);

  const today = israelDay().dateStr;
  const scheduleEntries = (schedule as ChoreScheduleEntry[]) ?? [];
  const streaks = computeStreaks(scheduleEntries, today);
  const currentWeek = rotationWeekForDate(today);

  return (
    <>
      <h1 className="text-2xl font-bold mb-4">Chores</h1>
      <ChoreScheduleTable
        entries={scheduleEntries}
        streaks={streaks}
        today={today}
        currentWeek={currentWeek}
        me={member.name}
      />

      <div className="mt-10 pt-8 border-t-2 border-card-border space-y-6">
        <ChoresList chores={(chores as Chore[]) ?? []} today={today} />
        <PushSubscribeButton />
      </div>
    </>
  );
}
