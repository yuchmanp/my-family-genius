# my-family-genius-mcp

An [MCP](https://modelcontextprotocol.io/) server that lets an AI agent (any
MCP-capable assistant, for example one running on a small home server) act on
the family app — chores, shopping list, calendar — as a real parent-role
family member, subject to the same Supabase RLS policies as any human user.
No service-role key at runtime; no separate authorization layer.

## One-time setup

1. `cp .env.example .env` and fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`
   (same values as the main app's `.env.local`), an
   `MCP_AGENT_EMAIL`/`MCP_AGENT_PASSWORD` for the agent's new account, and
   `SUPABASE_SERVICE_ROLE_KEY` (from the main app's env — only needed for the
   next step).
2. `npm install`
3. `npm run provision` — creates the `MCP_AGENT_EMAIL` Supabase Auth user and
   adds it to `allowed_emails` + `family_members` (role `parent`). Idempotent.
4. Remove `SUPABASE_SERVICE_ROLE_KEY` from `.env` if you want to be strict
   about it never sitting in the long-running process's environment — it's
   only read by the provision script.

## Running

- `npm run dev` — run directly with tsx (stdio transport).
- `npm run build && npm start` — compiled version, what your agent's MCP
  config should point at in production.

Register it in your agent's MCP config as a stdio server running
`node <path-to-this-dir>/dist/src/index.js`, with this directory's `.env`
alongside it.

## Tools (v1 — deliberately narrow)

- `list_chores_today` / `complete_chore_schedule_entry`
- `list_shopping_lists` / `list_shopping_items` / `add_shopping_item` /
  `toggle_shopping_item`
- `list_upcoming_events` / `add_event`

Deliberately **not** exposed yet: messages (posting into a family channel
unprompted needs more thought), meal plan/recipes, anything destructive
(delete list/event/project). Add tools in `src/tools/` as trust builds — each
one follows the same pattern (Zod input schema, uses the shared authenticated
client from `supabase-client.ts`).

## Why a real account instead of the service-role key

The app's RLS (`is_allowed_user()`, `is_parent()`) already encodes exactly the
authorization rules the agent should follow. Giving it a real
`family_members` row means every query goes through that existing policy
layer, instead of re-deriving authorization checks in a separate codebase,
where they could drift from the app's.

The agent's account does not appear in the app's member lists (those come
from `src/lib/family.ts`). To revoke its access, delete its `allowed_emails`
row.
