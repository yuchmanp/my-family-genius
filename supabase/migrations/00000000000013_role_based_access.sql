-- ══════════════════════════════════════════════════════
-- Migration 013: Role-based access control in RLS
--
-- Until now RLS only distinguished "whitelisted family member"
-- from "not" (is_allowed_user). The kid-vs-parent boundary lived
-- only in the UI / server query layer, which a kid can bypass by
-- calling PostgREST directly with their own JWT + the public anon
-- key. This migration pushes the boundary down into the database:
--   1. parents-only messages are unreadable/unwritable by kids
--   2. a member can only manage push subscriptions under their own name
-- ══════════════════════════════════════════════════════

-- ── Helper: is the current user a parent? ──
-- security definer so it can read family_members regardless of the
-- caller's RLS; search_path pinned to avoid definer-function hijack.
create or replace function public.is_parent()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.family_members
    where email = auth.jwt()->>'email'
      and role = 'parent'
  );
$$;

-- ── Helper: the current user's family name (or null) ──
create or replace function public.current_member_name()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select name from public.family_members
  where email = auth.jwt()->>'email';
$$;

-- ── family_messages: parents channel is parent-only ──
-- SELECT  → kids never see channel='parents' rows
-- INSERT  → kids cannot post into the parents channel (with check)
-- UPDATE  → both clauses apply (must see row AND result must be valid)
-- DELETE  → kids cannot delete parents-channel rows (using)
drop policy if exists "Family access" on public.family_messages;

create policy "Family access on family_messages" on public.family_messages
  for all
  using (
    public.is_allowed_user()
    and (channel <> 'parents' or public.is_parent())
  )
  with check (
    public.is_allowed_user()
    and (channel <> 'parents' or public.is_parent())
  );

-- ── push_subscriptions: a member may only manage their own rows ──
-- The cron / notification senders use the service-role client, which
-- bypasses RLS, so delivery is unaffected. Only the user-scoped
-- subscribe path is constrained — a kid can no longer register a
-- device under a parent's name to receive parent-only pushes.
drop policy if exists "Family access on push_subscriptions" on public.push_subscriptions;

create policy "Own push subscriptions" on public.push_subscriptions
  for all
  using (
    public.is_allowed_user()
    and member_name = public.current_member_name()
  )
  with check (
    public.is_allowed_user()
    and member_name = public.current_member_name()
  );
