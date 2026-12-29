# LeadTrack — Lead Management & Performance Tracking Platform

LeadTrack is a Progressive Web Application (PWA) built for insurance field agents and their Development Officers (DOs) to manage customer leads, track stage progression, schedule follow-ups, coordinate DO meetings, and measure monthly IST targets with role-based isolation.

> **Important Backend Note**: This live workspace is provisioned and connected to **Firebase Firestore + Google Authentication** with hardened security rules (`firestore.rules`) enforcing strict Master Admin, DO team, and Agent isolation. Complete **Supabase PostgreSQL** migrations (`supabase/migrations/`), RLS policies, and seed SQL (`supabase/seed.sql`) are also included so you can deploy against a Supabase + Vercel stack using this guide.

## Features

- **Three Isolated Roles**: Master Admin, Development Officer (DO), and Agent.
- **Lead Management & Journey**: 8 ordered default stages (`New`, `Contacted`, `Met`, `Canvassing`, `DO Meeting`, `Proposal Submitted`, `Policy Issued`, `Lost`), atomic duplicate-mobile protection per DO team, immutable stage history timeline, customer notes, visits, and follow-ups.
- **Configurable Stages (Admin)**: Add, rename, reorder, categorize (`open` / `won` / `lost`), deactivate, and block deletion of stages currently in use.
- **Stale Leads**: Highlights open leads inactive for 14+ days; excludes `Policy Issued` and `Lost`.
- **Meeting Management**: Request meetings with DO or Master Admin; accept, reschedule (with new date/time), decline (reason required), and record outcomes.
- **Monthly Targets (Asia/Kolkata IST)**: Four categories — `Leads Added`, `Meetings Held` (visits + completed meetings), `Policies Issued`, and `Premium` (**actual annual premium of issued policies only**).
- **Analytics & Drill-Downs**: Role-specific dashboards, Recharts stage distribution and premium comparison, conversion funnel, agent rankings, DO performance, combined URL-backed filters, and matching CSV exports.
- **Account Deactivation & Reassignment**: Deactivating an agent blocks login and live sessions immediately while retaining leads and history; DO deactivation is blocked while active agents remain assigned.
- **Installable PWA & Offline Queue**: Web App Manifest, standalone display, PNG icons (192, 512, maskable 512, Apple 180), version-safe IndexedDB offline lead queue with idempotency keys, automatic sync on reconnect, and logout warning/cache wipe.

## Technology Stack

- React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, React Router, Lucide React, Recharts
- Live workspace backend: Firebase Firestore + Firebase Auth (`firestore.rules`)
- SQL deployment bundle: Supabase PostgreSQL (`supabase/migrations/`) with Row Level Security
- PWA: `vite-plugin-pwa` (Workbox service worker) + native IndexedDB offline queue
- Hosting: Vercel (`vercel.json`)

## Local Development

```bash
npm install
npm run dev
```

Run type-check and production build:

```bash
npm run lint
npm run build
```

Run automated business-logic verification tests:

```bash
npx tsx --test tests/businessLogic.test.ts
```

## Live Workspace Setup (Firebase)

1. Sign in with the provisioned Master Admin Google account (`jyothsnasrirelangi999@gmail.com`).
2. On first visit, click **Initialize Sample Data** to create:
   - Exact 8 default stages, 5 products, 5 lead sources
   - 2 DOs (`DO-A`, `DO-B`) and 3 Agents (`AG-A1`, `AG-A2`, `AG-B1`)
   - 14 fictional leads across stages, stale leads (`>14d`), and issued policies
   - Visits, follow-ups, meeting requests, and monthly IST targets (`AG-A1` Policy Target = 4, Issued = 1 → `25%`)
3. Use the **View Perspective** selector in the Master Admin sidebar to inspect DO-A, DO-B, Agent A1, A2, or B1 views.
4. Security rules are defined in `firestore.rules` (linted with `@firebase/eslint-plugin-security-rules`) and documented in `security_spec.md`.

## Supabase PostgreSQL Migration & Seed Instructions

1. Create a new project in [Supabase](https://supabase.com/).
2. Run the SQL files in order inside the Supabase SQL Editor (or via Supabase CLI `supabase db push`):
   1. `supabase/migrations/0001_initial_schema.sql` — creates all 14 tables, constraints, indexes, and triggers.
   2. `supabase/migrations/0002_rls_policies.sql` — enables PostgreSQL Row Level Security on every table.
   3. `supabase/seed.sql` — seeds default stages, products, sources, DO-A/DO-B, and AG-A1/AG-A2/AG-B1.
3. **First Master Admin Creation**:
   - Create your admin user in Supabase Auth (disable public signups).
   - Insert their row into `public.profiles` with `role = 'master_admin'` and `is_active = true`.
4. Copy `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never expose `service_role` in frontend code) into `.env` and Vercel environment variables.

## Deployment to Vercel

1. Push the repository to GitHub.
2. Import the repository into Vercel.
3. Framework preset: **Vite** · Build command: `npm run build` · Output directory: `dist`.
4. `vercel.json` handles SPA routing, `manifest.webmanifest` content type, and `sw.js` revalidation automatically.

## PWA Installation

- **Android (Chrome)**: Open the deployed URL and tap the in-app **Install App** button (or browser menu → Install app). Launches in standalone mode.
- **iPhone (Safari)**: Open the URL, tap **Share** → **Add to Home Screen**.

## Verification Notes (28 Assignment Test Cases)

- Pure business rules (IST month-end boundary TC22, target % TC19, issued-policy rollback TC20, combined filters TC21, empty/zero-NaN safety TC23, validation TC12, stale lead exclusion) are verified via `tests/businessLogic.test.ts`.
- Security rules (TC01–TC10, TC13, TC17) are enforced server-side in `firestore.rules` (and mirrored in `supabase/migrations/0002_rls_policies.sql`).
- Real multi-account end-to-end browser verification across separate Google accounts, physical Android installation, and fresh Vercel account deployment require your external Supabase/Vercel credentials and devices.
