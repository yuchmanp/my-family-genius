import { NextResponse } from "next/server";
import { initVapid, getServiceClient, sendPushToSubscriptions } from "@/lib/notify-parents";
import { verifyCronSecret } from "@/lib/cron-auth";
import { rotationWeekForDate } from "@/lib/chore-rotation";
import { israelDay } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Escalating chore-reminder schedule, replacing the old once-daily
// check-overdue cron. vercel.json fires this same route at several fixed
// UTC times a day (Vercel Hobby: each individual cron entry is capped at
// once/day, but up to 100 entries per project are allowed, so "several
// checkpoints a day" is built as several once-daily entries rather than one
// recurring one).
//
// Behavior is derived from the ACTUAL Israel-local hour at invocation time,
// not from which vercel.json entry fired — so a DST-drifted firing (Vercel's
// UTC cron times don't shift with Israel's DST) degrades gracefully into the
// wrong nag tone rather than breaking. After an Israel DST transition, shift
// every UTC hour in vercel.json's chore-nag entries by ±1h to keep the local
// hours below accurate.
const NAG_START_HOUR = 14; // first "please do it" reminder
const CUTOFF_HOUR = 20; // last nag of the day; escalates to parents if still undone

export async function GET(request: Request) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  initVapid();
  const supabase = getServiceClient();

  const now = new Date();
  const { dateStr, dayOfWeek: today, midnightUtc: todayStart } = israelDay(now);
  const hourIsrael = Number(
    now.toLocaleTimeString("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false })
  );
  const rotationWeek = rotationWeekForDate(dateStr);

  // Idempotency: keyed on the actual local-hour bucket (not the nominal
  // slot), so a retried/duplicate invocation within the same hour is a
  // no-op instead of re-nagging.
  const { data: claimed } = await supabase
    .from("cron_runs")
    .upsert(
      { job_name: "chore-nag", run_key: `${dateStr}:${hourIsrael}` },
      { onConflict: "job_name,run_key", ignoreDuplicates: true }
    )
    .select()
    .maybeSingle();
  if (!claimed) {
    return NextResponse.json({ message: "Already ran for this hour", sent: 0 });
  }

  const { data: entries } = await supabase
    .from("chore_schedule")
    .select("kid_name, chore_name, last_completed")
    .eq("day_of_week", today)
    .eq("rotation_week", rotationWeek);

  if (!entries || entries.length === 0) {
    return NextResponse.json({ message: "No chores scheduled today", sent: 0 });
  }

  const { data: allSubs } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, member_name");

  let totalSent = 0;
  const allErrors: string[] = [];

  if (hourIsrael < NAG_START_HOUR) {
    // Morning announcement: everyone's full chore list for today, done or
    // not — informational, no urgency, no parent copy.
    const byKid: Record<string, string[]> = {};
    for (const e of entries) (byKid[e.kid_name] ??= []).push(e.chore_name);

    for (const [kid, chores] of Object.entries(byKid)) {
      const subs = (allSubs ?? []).filter((s) => s.member_name === kid);
      if (subs.length === 0) continue;
      const payload = JSON.stringify({
        title: `Good morning, ${kid}!`,
        body:
          chores.length === 1
            ? `Today's chore: ${chores[0]}`
            : `Today's chores: ${chores.join(", ")}`,
        tag: `chore-morning-${kid}-${dateStr}`,
        url: "/chores",
      });
      const { sent, errors } = await sendPushToSubscriptions(subs, payload, supabase);
      totalSent += sent;
      allErrors.push(...errors);
    }

    return NextResponse.json({
      message: "Morning announcement sent",
      sent: totalSent,
      errors: allErrors.length > 0 ? allErrors : undefined,
    });
  }

  // Reminder/nag: only chores not yet marked done today. A kid confirming in
  // the app (completeScheduleEntry) sets last_completed, so they naturally
  // drop out of every later nag this same day without any extra bookkeeping.
  const outstanding = entries.filter(
    (e) => !e.last_completed || new Date(e.last_completed) < todayStart
  );

  if (outstanding.length === 0) {
    return NextResponse.json({ message: "Everything's done", sent: 0 });
  }

  const byKid: Record<string, string[]> = {};
  for (const e of outstanding) (byKid[e.kid_name] ??= []).push(e.chore_name);

  const isFirstReminder = hourIsrael === NAG_START_HOUR;
  const isFinal = hourIsrael >= CUTOFF_HOUR;

  for (const [kid, chores] of Object.entries(byKid)) {
    const subs = (allSubs ?? []).filter((s) => s.member_name === kid);
    if (subs.length === 0) continue;

    const list = chores.join(", ");
    const title = isFirstReminder
      ? `Reminder, ${kid}!`
      : isFinal
        ? `Last call, ${kid}!`
        : `Still waiting, ${kid}...`;
    // No in-notification confirm action (WebKit/iOS doesn't render custom
    // notification actions — see the 2026-09 push-escalation writeup) — the
    // message just sends the kid into the app, where completeScheduleEntry
    // already notifies parents in real time on confirmation.
    const body = isFirstReminder
      ? `Time to do: ${list}. Open the app and mark it done when you're finished!`
      : `Still not marked done: ${list}. Open the app to confirm.`;

    const payload = JSON.stringify({
      title,
      body,
      // Same tag every nag this day: each push replaces the previous one in
      // the tray instead of stacking up a pile of reminders.
      tag: `chore-nag-${kid}-${dateStr}`,
      url: "/chores",
    });
    const { sent, errors } = await sendPushToSubscriptions(subs, payload, supabase);
    totalSent += sent;
    allErrors.push(...errors);
  }

  // Final checkpoint of the day: anything still outstanding escalates to parents.
  if (isFinal) {
    const { data: parents } = await supabase
      .from("family_members")
      .select("name")
      .eq("role", "parent");
    const parentNames = (parents ?? []).map((p) => p.name);
    const parentSubs = (allSubs ?? []).filter((s) => parentNames.includes(s.member_name));

    if (parentSubs.length > 0) {
      const summary = Object.entries(byKid)
        .map(([kid, chores]) => `${kid}: ${chores.join(", ")}`)
        .join("\n");
      const payload = JSON.stringify({
        title: "Still not done today",
        body: summary,
        tag: `chore-final-parents-${dateStr}`,
        url: "/chores",
      });
      const { sent, errors } = await sendPushToSubscriptions(parentSubs, payload, supabase);
      totalSent += sent;
      allErrors.push(...errors);
    }
  }

  return NextResponse.json({
    message: "Done",
    sent: totalSent,
    outstandingCount: outstanding.length,
    errors: allErrors.length > 0 ? allErrors : undefined,
  });
}
