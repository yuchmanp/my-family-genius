-- ══════════════════════════════════════════════════════
-- Migration: Enforce kid/parent visibility for events/projects/project_tasks
--
-- Calendar events, home-projects, and project_tasks have always filtered kid
-- visibility only in the React Server Component (isKid ? ... : ...) — RLS on
-- these tables (migration 002) was "any whitelisted family member," with no
-- assignee/invitee scoping. Server Actions that mutate these rows
-- (updateEvent, deleteEvent, updateProject, deleteProject, and the
-- project-task actions) called only requireAuth(), with no ownership check.
-- Since Server Actions are POST endpoints reachable outside the rendered UI,
-- and ids are small sequential identity values, a kid could read or mutate
-- another member's private event/project/task the UI never showed them.
--
-- This pushes the boundary the app's UI already implies down into RLS,
-- matching the pattern migration 013 used for family_messages: a parent (or
-- the owning/invited member) may act on a row; other kids may not. Creation
-- (INSERT) stays open to any allowed user — this only restricts reading and
-- mutating rows that already belong to (or were shared with) someone else.
-- ══════════════════════════════════════════════════════

-- ── events ── visible/editable if unassigned, you're the assignee, you're
-- an invitee, or you're a parent.
drop policy if exists "Family access on events" on public.events;

create policy "Read events" on public.events
  for select
  using (
    public.is_allowed_user()
    and (
      public.is_parent()
      or assignee is null
      or assignee = public.current_member_name()
      or (invitees is not null and public.current_member_name() = any(invitees))
    )
  );

create policy "Insert events" on public.events
  for insert
  with check (public.is_allowed_user());

create policy "Update events" on public.events
  for update
  using (
    public.is_allowed_user()
    and (
      public.is_parent()
      or assignee is null
      or assignee = public.current_member_name()
      or (invitees is not null and public.current_member_name() = any(invitees))
    )
  )
  with check (
    public.is_allowed_user()
    and (
      public.is_parent()
      or assignee is null
      or assignee = public.current_member_name()
      or (invitees is not null and public.current_member_name() = any(invitees))
    )
  );

create policy "Delete events" on public.events
  for delete
  using (
    public.is_allowed_user()
    and (
      public.is_parent()
      or assignee is null
      or assignee = public.current_member_name()
      or (invitees is not null and public.current_member_name() = any(invitees))
    )
  );

-- ── projects ── visible/editable if unassigned, you're the assignee, or
-- you're a parent.
drop policy if exists "Family access on projects" on public.projects;

create policy "Read projects" on public.projects
  for select
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );

create policy "Insert projects" on public.projects
  for insert
  with check (public.is_allowed_user());

create policy "Update projects" on public.projects
  for update
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  )
  with check (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );

create policy "Delete projects" on public.projects
  for delete
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );

-- ── project_tasks ── same shape, scoped by the task's own assignee column
-- (not the parent project's) — project_tasks has carried its own `assignee`
-- since migration 004, independent of the project it belongs to.
drop policy if exists "Family access on project_tasks" on public.project_tasks;

create policy "Read project_tasks" on public.project_tasks
  for select
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );

create policy "Insert project_tasks" on public.project_tasks
  for insert
  with check (public.is_allowed_user());

create policy "Update project_tasks" on public.project_tasks
  for update
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  )
  with check (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );

create policy "Delete project_tasks" on public.project_tasks
  for delete
  using (
    public.is_allowed_user()
    and (public.is_parent() or assignee is null or assignee = public.current_member_name())
  );
