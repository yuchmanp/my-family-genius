# My Family Genius

A home management PWA for families, built with Next.js 16 and Supabase: a shared calendar, kids' chores, shopping lists with live supermarket price comparison, a meal plan with a recipe library, home projects, school tests and a family message board. It runs behind Google sign-in, and parents and kids get different access.

It was built for one Israeli family and is published as a starting point for others. Some parts are specific to Israel: the supermarket price comparison, the Hebrew-friendly layout and the Israel time zone. See [Limitations](#limitations) before you start.

## Features

- **Calendar**: family events with recurring support, Google Calendar iCal import, and email invites with `.ics` attachments.
- **Chores**: a kids' chore schedule on a 3-week rotation, with streaks. Push reminders escalate through the afternoon for whoever hasn't finished, and parents get a report in the evening.
- **Supermarket**: shopping lists with categories, autocomplete and remembered categories, plus a **store price comparison** across Israeli supermarket chains (see [Store prices](#store-prices)):
  - the cheapest branch for the whole list, and how it compares with ordering online,
  - your chosen branch for each chain, side by side, with totals you can compare directly,
  - the price of each item at your branches, with active sale deals,
  - a quick flow for linking list items to store products, remembered per item name.
- **Meal Plan** (parents only): a weekly plan, and a recipe library with ingredients and instructions. A recipe can be filled in from a photo or a web page with the Claude API, and its ingredients can be added to a shopping list.
- **Home Projects**: a kanban board (planned, in progress, done) with subtasks.
- **School Tests**: upcoming tests and grades for each kid, with an overview for parents.
- **Messages**: a family message board with channels, including a parents-only one.
- **Push notifications**: Web Push (VAPID) for chores, event invites and messages.
- **AI assistants (optional)**: an HTTP household API (`/api/agent`) for a chat assistant, and an MCP server (`mcp-server/`) for MCP-capable agents. Both sign in as their own parent-role account, so the database's access rules apply to them too.
- **PWA**: installable on phones, with a service worker. The layout is designed for phones first.

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router, Server Components, Server Actions), React 19
- **Database**: [Supabase](https://supabase.com/) (PostgreSQL, Auth, Row Level Security)
- **Auth**: Google OAuth via Supabase SSR
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Push**: [web-push](https://github.com/web-push-libs/web-push) with VAPID
- **Email**: [Nodemailer](https://nodemailer.com/) with Gmail SMTP
- **Recipe scan**: [Claude API](https://docs.anthropic.com/) (optional)
- **Deployment**: [Vercel](https://vercel.com/), plus a small always-on machine at home (such as a Raspberry Pi) for the store prices
- **Testing**: [Playwright](https://playwright.dev/) (E2E)

## Prerequisites

- Node.js 20+ (24 LTS recommended)
- A [Supabase](https://supabase.com/) account (the free tier works)
- A [Google Cloud](https://console.cloud.google.com/) project (for OAuth)
- A [Vercel](https://vercel.com/) account (the Hobby plan works)
- For store prices: a machine in Israel that is always on and can run Node 18+ on a schedule (see [Store prices](#store-prices))

---

## Setup Guide

### 1. Clone and install

```bash
git clone https://github.com/yuchmanp/my-family-genius.git
cd my-family-genius
npm install
```

### 2. Create a Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and create a new project.
2. From Settings > API, note your **Project URL**, your **anon key** and your **service role key**. Keep the service role key secret.

### 3. Set up Google OAuth

1. Go to [Google Cloud Console](https://console.cloud.google.com/) > APIs & Services > Credentials.
2. Create an **OAuth 2.0 Client ID** (Web application).
3. Add this authorized redirect URI: `https://<your-supabase-project>.supabase.co/auth/v1/callback`
4. Note the **Client ID** and **Client Secret**.
5. In Supabase Dashboard > Authentication > Providers > Google, enable Google and paste the Client ID and Client Secret.

### 4. Customize your family

The family roster lives in code and in the database. The names must match in every place listed below. The placeholders are `Parent1`, `Parent2`, `Kid1`, `Kid2` and `Kid3`.

1. **`src/lib/family.ts`**: the member names, and which of them are parents and which are kids.
2. **`supabase/migrations/00000000000002_auth.sql`** and **`00000000000003_chore_schedule.sql`**: the Google emails allowed to sign in (`allowed_emails`). Migration 3 also holds the kids' names in the `kid_name` check constraints.
3. **`supabase/migrations/00000000000004_improvements.sql`**: the names in the `push_subscriptions.member_name` check.
4. **`supabase/migrations/00000000000006_improvements_v2.sql`**: `family_members`, which maps each email to a name and a role (`parent` or `kid`).
5. **`supabase/migrations/00000000000010_seed_chore_schedule.sql`**: the weekly chore schedule (kid, chore, weekday). Migration `20260718182014_seed_chore_rotation_weeks.sql` creates weeks 2 and 3 of the rotation by rotating the kids. Adjust it if you have a different number of kids.

Edit these **before** the first `supabase db push`. After that, change the data in the Supabase Dashboard and update the check constraints with a new migration.

> The emails in `allowed_emails` must be the Google accounts your family signs in with. Anyone not on that list is refused at sign-in and by every database policy.

### 5. Run the database migrations

```bash
npm install -g supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

This creates all tables, RLS policies and seed data.

### 6. Generate VAPID keys (for push notifications)

```bash
npx web-push generate-vapid-keys
```

### 7. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`. `.env.example` describes every variable. The ones marked optional (Gmail, recipe scan, assistant API) can be left out, and their features then stay switched off.

### 8. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with a Google account that's in `allowed_emails`.

### 9. Deploy to Vercel

Connect the GitHub repo in the [Vercel Dashboard](https://vercel.com/new), or run `npx vercel`. Then add every variable from `.env.local` under Settings > Environment Variables.

`vercel.json` sets `"regions": ["fra1"]`, so the server functions run in Frankfurt. Change it to the region nearest your Supabase project.

### 10. Cron jobs

`vercel.json` schedules these jobs, and each one is checked against `CRON_SECRET`:

- **`/api/cron/chore-nag`**: runs at several fixed hours. In the morning it sends each kid their chores; through the afternoon it reminds whoever hasn't finished; at the evening cutoff it reports to the parents. The job works out what to do from the current Israel-local hour. The UTC times in `vercel.json` are set for Israel summer time (UTC+3); move them by an hour when the clocks change, or adjust them for your time zone.
- **`/api/cron/weekly-summary`**: a weekly summary push on Sunday morning.

On the Vercel Hobby plan each cron entry can run at most once a day, which is why chore-nag has several entries.

### 11. Gmail email invites (optional)

For calendar invites with `.ics` attachments:

1. Turn on 2-Step Verification on the parent's Gmail account.
2. Create an [App Password](https://myaccount.google.com/apppasswords).
3. Add `GMAIL_USER_<NAME>` and `GMAIL_APP_PASSWORD_<NAME>`, where `<NAME>` is the parent's name from `src/lib/family.ts` in upper case (for example `GMAIL_USER_PARENT1`).

### 12. AI assistants (optional)

- **HTTP API** (`src/app/api/agent/route.ts`): a fixed menu of household actions (chores read-only; shopping lists and recipes read and write). Create a Supabase Auth user (email and password) for the assistant, and add its email to `allowed_emails` and to `family_members` with role `parent`. Set `AGENT_API_KEY`, `AGENT_EMAIL` and `AGENT_PASSWORD`. The assistant calls `POST /api/agent` with `Authorization: Bearer <AGENT_API_KEY>`; `{"action": "help"}` lists the actions.
- **MCP server**: see [`mcp-server/README.md`](mcp-server/README.md).

---

## Store prices

The shopping list can show what the list would cost at Israeli supermarket chains: **Shufersal**, **Hatsi Hinam** and **Tiv Taam**. Each family picks the branches it shops at, plus each chain's online store.

### Where the prices come from

Israel's Food Law (price transparency, 2015) requires large chains to publish their full price list and their promotions for every branch, every day, as XML files (`PriceFull` and `PromoFull`). The app reads these public files. There is no paid API and no scraping of the chains' shopping sites.

### Why a machine at home relays them (for example a Raspberry Pi)

The files are public, but fetching them from the cloud is unreliable:

- **Some chains refuse cloud servers.** Hatsi Hinam's file listing answers `403 Forbidden` to requests from data centers. In testing that included Vercel's servers in both the US and Frankfurt, while the same request from an Israeli home connection succeeded.
- **The files are large.** A branch's price file has 6,000 to 17,000 products. Downloading, unpacking and importing a dozen branches in a single serverless call hits the function's time limits.

So a small script, `price-relay/relay.mjs`, runs once a night on an always-on machine at home in Israel. A Raspberry Pi is plenty: the script has no dependencies and only needs Node 18 or later. For each branch it:

1. asks the app which branches to fetch (`GET /api/cron/price-upload?chain=…`, which reads the `price_stores` table),
2. finds that branch's newest `PriceFull` and `PromoFull` files on the chain's price site,
3. uploads them to the app (`POST /api/cron/price-upload?chain=…&store=…`).

The app checks that each uploaded file really belongs to that chain and branch (from the `ChainID` and `StoreID` in the file's header), imports the products, prices and active deals, and removes the branch's old rows. The relay never touches the database itself; it only holds the URL of your app and `CRON_SECRET`. All three chains go through the relay, even though Shufersal would also work from the cloud, so that there's one route for prices.

### Setting up the relay

On the machine at home:

```bash
mkdir -p ~/price-relay && cp price-relay/relay.mjs ~/price-relay/
cat > ~/price-relay/.env <<'EOF'
GENIUS_URL=https://your-app.vercel.app
CRON_SECRET=the-same-value-as-in-vercel
EOF
chmod 600 ~/price-relay/.env

# Try it once (all chains, or name some: node relay.mjs shufersal)
node ~/price-relay/relay.mjs

# Then nightly, e.g. at 05:15 (crontab -e):
15 5 * * * /usr/bin/node $HOME/price-relay/relay.mjs >> $HOME/price-relay/relay.log 2>&1
```

The script logs one line per branch and exits with code 1 if any branch failed. A failure is also recorded in the app (`price_sync_runs`), and that branch keeps its previous prices.

### Choosing branches

The migrations seed only the online stores of Shufersal and Hatsi Hinam. Add the branches you shop at to `price_stores` (in the Supabase SQL editor):

```sql
INSERT INTO price_stores (chain, store_id, name, is_online, sort_order) VALUES
  ('shufersal', '123', 'Shufersal Deal, Main St.', false, 10),
  ('hazihinam', '202', 'Hatsi Hinam, Mall branch', false, 10),
  ('tivtaam',   '20',  'Tiv Taam, City Center',    false, 10);
```

Store IDs are listed in each chain's `Stores` file, published on the same price sites as the price files: [prices.shufersal.co.il](https://prices.shufersal.co.il), [shop.hazi-hinam.co.il/Prices](https://shop.hazi-hinam.co.il/Prices) and [url.publishedprices.co.il](https://url.publishedprices.co.il) (Tiv Taam, user `TivTaam`, no password). Use the ID without leading zeros. The relay picks up new rows on its next run. In the app, **Change** under "Your branches" switches between them. The choice is saved per device.

### Linking list items to products

A list item has prices only once it's linked to a store product. Items picked from the product suggestions while typing are linked automatically. Free-text items ("milk") show a "not linked" tag, and **Link N items** steps through them one at a time. A link is remembered per item name, so the next time anyone adds "milk", from the app, a recipe or an assistant, it's linked automatically.

### How the comparison works

- Products are matched across chains by barcode.
- A deal counts when it applies to the quantity on the list: "2 for ₪10" counts only when you buy 2 or more. Club-member and coupon deals are left out.
- Each branch's total is for the **whole** list. Anything a branch doesn't sell is counted at the cheapest price at another branch ("2 items from another store"). Without that, a branch would look cheap just because it doesn't sell the expensive items.

---

## Limitations

**Store prices**

- **Israel only.** The chains, the price-file formats and the Food Law sources are Israeli. Other countries would need new sources in `price-relay/relay.mjs` and `src/lib/price-files.ts`.
- **Needs a machine at home in Israel**, for the reasons above. Without the relay the rest of the app works normally, and lists just show no prices.
- **Prices are a daily snapshot,** from the last nightly run, not live prices. A deal that starts or ends during the day shows up the next morning.
- **Tiv Taam's full price files are currently unreadable.** Since December 2026 its portal lists every `PriceFull` and `PromoFull` file as `*.locked`, with non-gzip content. The relay skips them and records an error for each Tiv Taam branch. If the files become readable again, the next run imports them with no change needed. Until then, Tiv Taam branches show "no prices yet".
- **Matching across chains is by barcode only.** Items sold under a chain's internal code (fresh produce, bakery, deli) can be compared only between branches of the same chain.
- **Product search uses the names in the chains' files,** which are terse. A generic word ("dish soap") may need a different wording to find a match, such as a brand or the chains' own term.
- **Quantities are parsed simply:** the first number in the quantity field ("2", "1.5 kg"). Weighed items are priced per kg.
- **Size:** a branch's upload is limited to 4 MB per file, because of Vercel's 4.5 MB request limit. Price data takes roughly 6 MB of database space per branch, so the Supabase free tier (500 MB) has room for a few dozen branches.

**The rest of the app**

- **The family roster is in code and SQL, not editable in the app.** Adding or renaming a member means editing `src/lib/family.ts` and the database (see step 4). The MCP server also has its own list of kids, in `mcp-server/src/tools/chores.ts`.
- **Time zone:** day boundaries, chore days and reminders use `Asia/Jerusalem`. To use another time zone, change `src/lib/time.ts` and `mcp-server/src/israel-time.ts`, and the cron hours.
- **Language and layout:** the interface is in English, but lists are laid out right to left, for Hebrew item names. Left-to-right families may want to remove `dir="rtl"` from the supermarket components.
- **iOS push notifications** need the app installed to the Home Screen, iOS 16.4 or later, and notifications allowed. iOS doesn't show action buttons on web push notifications, so a notification only opens the app.
- **Sign-in is Google only,** for family members. The assistant accounts use email and password and are created by hand.
- **Vercel Hobby crons** run at most once a day per entry and can fire up to an hour late, so reminder times are approximate.

---

## Project Structure

```
src/
  app/
    (app)/              # Signed-in pages: calendar, chores, supermarket, meal-plan, ...
    api/cron/           # chore-nag, weekly-summary, price-upload (the relay's endpoint)
    api/agent/          # Household API for an AI assistant
    auth/callback/      # OAuth callback
    login/              # Login page
    actions.ts          # Server actions
  components/           # UI, by feature (supermarket/ holds the price comparison UI)
  config/               # Navigation
  lib/
    family.ts           # The family roster
    chains.ts           # Supermarket chains and their codes
    price-files.ts      # Parsing the Food Law price / promo XML
    price-sync.ts       # Importing uploaded price files
    price-estimate.ts   # Line costs, deals, branch ranking
    ...                 # Supabase clients, push, email, chore rotation, time
price-relay/
  relay.mjs             # Nightly price relay, runs at home
mcp-server/             # MCP server for AI agents (separate package)
supabase/
  migrations/           # Schema, RLS policies, seed data
public/                 # PWA icons, manifest, service worker
e2e/                    # Playwright tests
```

## Development

```bash
npm run dev          # Next.js dev server
npm run build        # Production build
npm run lint         # ESLint
npm run test:e2e     # Playwright E2E tests
npm run db:reset     # Reset the local Supabase database
```

## License

MIT
