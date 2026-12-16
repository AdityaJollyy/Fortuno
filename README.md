# Fortuno

**A calm personal finance tracker for India: every account in one place, a monthly budget that tells you the pace, and receipts you can photograph instead of typing.**

Live app: **[fortuno.vercel.app](https://fortuno.vercel.app)**

Fortuno answers three questions the moment you open it: *How much do I have? Am I overspending this month? Where did the money go?* Accounts are added by hand (no bank logins, ever), amounts are in rupees, and the AI parts (receipt scanning and a monthly summary email) only ever fill things in for you to check.

---

## Features

- **Multiple accounts, one total.** Current and savings accounts with a running balance. One account is the *default*, and the budget follows it. Rename or delete an account; if you delete the default, the badge passes to your newest remaining account.
- **Income and expense tracking.** 21 built-in categories (6 income, 15 expense). The server rejects a category that doesn't match the transaction type.
- **Balances that are always right.** Every create, edit, delete and bulk delete updates the account balance inside the same database transaction. Editing a transaction reverses it on the old account and re-applies it on the new one.
- **AI receipt scanner.** Snap or drop a JPEG/PNG/WebP/HEIC (up to 5 MB). Gemini reads the total, date, merchant and category, and the form is pre-filled. Nothing is saved until you press save.
- **Monthly budget with pace.** Shows budget, spent, what's left, % used and whether you're "On pace", "Ahead of pace" or "Over budget" for the month.
- **Recurring transactions.** Mark rent, subscriptions or EMIs as daily, weekly, monthly or yearly, and a background job posts them on schedule.
- **Emails, at most two a month.** A budget alert when you cross 80% (configurable), and an AI-written summary of last month with three short insights.
- **Dashboard.** Budget card, all accounts with a combined total, a "Where it went" donut chart of this month's spending (top 6 categories + "everything else"), and the latest 5 transactions per account.
- **Account page.** Month-by-month "money in and out" for 6 months, 1 year or all time, plus a full transaction table with search, type and recurring filters, sorting, pagination, and multi-select bulk delete (up to 500 at once).
- **Mobile-first UI.** Date-grouped cards and a filter sheet on phones, a full table on desktop, 44 px touch targets, dark mode by default with a light theme toggle.

## Tech stack

| Layer | Tools |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Actions), React 19, JavaScript |
| Auth | Clerk v7 |
| Database | PostgreSQL with Prisma 7 (`@prisma/adapter-pg`) |
| AI | Google Gemini, called through its OpenAI-compatible endpoint with the `openai` SDK |
| Background jobs | Inngest (cron + event-driven functions) |
| Email | Brevo transactional API, templates built with React Email |
| Rate limiting | Upstash Redis (`@upstash/ratelimit`, sliding window) |
| UI | Tailwind CSS 4, shadcn/ui on Base UI, Recharts, Lucide icons, Sonner toasts, next-themes |
| Forms and validation | React Hook Form + Zod 4 (the same schemas run on the client and the server) |
| Hosting | Vercel (Mumbai region, `bom1`) |

## How it works

```mermaid
flowchart LR
    U[Browser] -->|pages + server actions| N[Next.js on Vercel]
    N -->|session| C[Clerk]
    N -->|Prisma| P[(PostgreSQL)]
    N -->|rate limit per user| R[(Upstash Redis)]
    N -->|receipt image| G[Gemini]
    I[Inngest] -->|/api/inngest| N
    N -->|alerts + monthly report| B[Brevo email]
```

- **Server actions are the API.** All reads and writes live in `actions/`. Each one calls `requireUser()` (Clerk session → app user row, cached once per request), then a rate-limit check for writes, then Zod validation, then Prisma. Every query is scoped by `userId`, so one user can never read or change another user's data.
- **Actions return results, they don't throw.** They return `{ success, data }` or `{ success, error }`, because Next.js hides thrown error messages in production. A small `useFetch` hook turns failures into toasts.
- **Money never touches a float.** Amounts are stored as `Decimal(19, 4)`, validated as strings like `"1250.50"`, and passed to Prisma as-is. Sums and group-bys happen in Postgres. Decimals become numbers only at the server-to-browser boundary, for charts and formatting.
- **"This month" means this month in India.** Vercel runs in UTC, so month boundaries are built by hand for IST (UTC+5:30) as a half-open window, which also avoids losing the last day of the month.
- **The rate limiter fails open.** Writes are limited per user (default 10 per hour). If Redis is slow (over 400 ms) or down, the request is allowed instead of breaking the app.
- **Background jobs are retry-safe.** A recurring transaction "claims" its schedule with a conditional update before posting, so a retried or duplicated job can't post the same money twice.

### Scheduled jobs (Inngest)

| Function | Trigger | What it does |
| --- | --- | --- |
| `trigger-recurring-transactions` | Daily, 00:00 UTC | Finds recurring transactions that are due and sends one event per transaction |
| `process-recurring-transaction` | Event (throttled to 10/min per user) | Posts one occurrence, updates the balance, moves the next date forward |
| `check-budget-alerts` | Every 6 hours | Emails users past the alert threshold, once per month |
| `generate-monthly-reports` | 1st of each month, 00:00 UTC | Emails last month's income, expenses, category totals and 3 AI insights |

## Data model

```
User 1 ── * Account 1 ── * Transaction
User 1 ── 1 Budget
```

- **User**: linked to Clerk by `clerkUserId`. The row is created on first use.
- **Account**: `name`, `type` (`CURRENT` / `SAVINGS`), `balance`, `isDefault`.
- **Transaction**: `type` (`INCOME` / `EXPENSE`), `amount`, `date`, `category`, `description`, plus recurring fields (`isRecurring`, `recurringInterval`, `nextRecurringDate`, `lastProcessed`). Indexed on `(userId, date)` and `(accountId, date)`.
- **Budget**: one per user, with `lastAlertSent` so alerts go out at most once a month.

## Project structure

```
fortuno/
├── actions/            # Server actions: account, budget, dashboard, transaction, seed
├── app/
│   ├── (auth)/         # Clerk sign-in and sign-up pages
│   ├── (main)/         # Dashboard, account/[id], transaction/create (also edit)
│   ├── api/inngest/    # Inngest endpoint
│   ├── api/seed/       # Dev-only demo data
│   ├── lib/schema.js   # Zod schemas shared by forms and actions
│   └── page.jsx        # Landing page
├── components/         # App components + components/ui (shadcn)
├── data/               # Categories and landing page copy
├── emails/template.jsx # Budget alert and monthly report emails
├── hooks/use-fetch.js  # Runs a server action and toasts errors
├── lib/                # Prisma, auth, AI client, email, rate limit, IST month, Inngest functions
├── prisma/             # schema.prisma + migrations
└── proxy.js            # Clerk middleware (Next.js 16 name for middleware.js)
```

## Getting started

### Prerequisites

- Node.js 20.9 or newer and npm
- A PostgreSQL database (the example env is set up for a pooled host such as Supabase)
- A [Clerk](https://clerk.com) application
- A Gemini API key from [Google AI Studio](https://aistudio.google.com)
- Optional: an [Upstash](https://upstash.com) Redis database (rate limiting) and a [Brevo](https://www.brevo.com) account (emails)

### Setup

```bash
git clone https://github.com/AdityaJollyy/Fortuno.git
cd Fortuno
npm install

# Create your env file and fill it in (see the table below)
cp example.env .env

# Create the tables, then generate the Prisma client into generated/prisma
npx prisma migrate deploy
npx prisma generate

npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To run the background jobs locally, start the Inngest dev server in a second terminal (no global install needed):

```bash
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```

### Demo data

While signed in on the dev server, run `fetch("/api/seed", { method: "POST" })` in the browser console. It replaces the transactions on your default account with about 90 days of random income and expenses and sets the balance to match. Seeding is disabled in production.

## Environment variables

Copy `example.env` to `.env`. Values are never committed (`.env*` is git-ignored).

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` / `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Yes | `/sign-in` and `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` / `..._SIGN_UP_FALLBACK_REDIRECT_URL` | Yes | Where to land after auth (`/dashboard`) |
| `DATABASE_URL` | Yes | Pooled Postgres URL used by the app at runtime |
| `DIRECT_URL` | Yes | Direct or session-mode Postgres URL used by Prisma migrations |
| `GEMINI_API_KEY` | Yes | Key for receipt scanning and monthly insights |
| `GEMINI_MODEL` | No | Gemini model name (has a default in code) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | No | Enables rate limiting. Without them the check is skipped |
| `RATE_LIMIT_REQUESTS` / `RATE_LIMIT_WINDOW` | No | Write limit per user, default `10` per `1 h` |
| `BREVO_API_KEY` | For emails | Brevo v3 API key |
| `BREVO_FROM_EMAIL` / `BREVO_FROM_NAME` | For emails | A sender verified in Brevo, and its display name |
| `BUDGET_ALERT_THRESHOLD` | No | Percent of the budget that triggers an alert, default `80` |
| `INNGEST_DEV` | Local only | Set to `1` to use the local Inngest dev server |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | Production only | Inngest Cloud keys |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run dev:https` | Dev server over HTTPS on a LAN IP (for testing the camera on a phone). Change the IP in `package.json` to your own |
| `npm run build` | `prisma generate` then `next build` |
| `npm start` | Run the production build |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier (with the Tailwind class sorter) |
| `npm run email:dev` | Preview the email templates in the browser |

## Deployment

The app runs on Vercel in the Mumbai region (`vercel.json` sets `bom1`). Add the same environment variables in Vercel, connect Inngest Cloud to `https://<your-domain>/api/inngest`, and run `npx prisma migrate deploy` against the production database.

## Author

Built by **Aditya Jolly**. [GitHub](https://github.com/AdityaJollyy)
