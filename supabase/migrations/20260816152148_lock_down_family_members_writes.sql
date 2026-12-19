-- ══════════════════════════════════════════════════════
-- Migration: Lock down family_members writes (privilege escalation fix)
--
-- The original "Family access" policy on family_members (migration 006)
-- was FOR ALL, gated only by is_allowed_user() — any whitelisted family
-- member, kid included, could UPDATE their own row (or anyone else's)
-- to set role='parent' or change name to impersonate another member.
-- is_parent()/current_member_name() (migration 013) read straight from
-- this table, so that silently undermined every boundary those
-- functions were built to enforce (parents-only messages, own-push-
-- subscription scoping).
--
-- There is no legitimate app flow that writes to family_members from
-- the client — verified: the table is only ever read via
-- .from("family_members") (cron routes, getCurrentMember()), never
-- written. Membership/role changes are an administrative action, not
-- a user-facing feature, so client access is now read-only; writes
-- must go through the service-role client (bypasses RLS) or the
-- Supabase dashboard.
-- ══════════════════════════════════════════════════════

drop policy if exists "Family access" on public.family_members;

create policy "Family read access" on public.family_members
  for select
  using (public.is_allowed_user());

-- No insert/update/delete policy is created: with RLS enabled and no
-- matching policy, all such client-side operations are denied by
-- default (service-role connections bypass RLS entirely and are
-- unaffected).
