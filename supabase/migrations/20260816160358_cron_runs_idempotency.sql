-- ══════════════════════════════════════════════════════
-- Migration: cron_runs — idempotency guard for the cron routes
--
-- check-overdue (daily, 05:00 UTC) and weekly-summary (weekly, Sunday 06:00
-- UTC — see vercel.json) had no run-tracking: if a scheduled invocation was
-- retried (Vercel timeout, a manual re-run from the dashboard, or someone
-- hitting the route twice while testing with the shared CRON_SECRET), the
-- exact same push notifications would go out again. The `tag` field on the
-- push payload only controls how the *browser* collapses overlapping
-- notifications in the tray — it doesn't stop web-push from sending twice.
--
-- Both routes run at most once per (Israel) calendar day by schedule, so a
-- claim keyed on (job_name, run_key=todayStr) is exactly the right
-- granularity: the first invocation for a given day claims the row and
-- proceeds; any retry/duplicate on the same day finds the row already
-- claimed and skips sending.
-- ══════════════════════════════════════════════════════

create table if not exists cron_runs (
  job_name text not null,
  run_key text not null,
  ran_at timestamptz not null default now(),
  primary key (job_name, run_key)
);

-- Service-role only (matches allowed_emails): the cron routes use
-- getServiceClient(), which bypasses RLS entirely. No client-facing use
-- case exists for this table, so deny-by-default for anon/authenticated.
alter table cron_runs enable row level security;
