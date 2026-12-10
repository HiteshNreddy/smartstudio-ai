# SmartStudio AI — College Project Exhibition Setup & Demo Guide

Complete local setup and presentation guide for running **SmartStudio AI** offline/locally on Windows with local Supabase (PostgreSQL, Auth, Storage) and Next.js 16.4.6.

---

## 1. System Prerequisites (Verified Environment)

- **OS**: Windows 10 / 11 with PowerShell 5.1+
- **Node.js**: `v24.11.1` (compatible with `npm 11.6.2`; required for native `.ts` type-stripping in `node --test`)
- **Docker Desktop**: Running Linux containers engine (`Docker 29.8.2` verified)
- **Supabase CLI**: `v2.120.0` (already included in `devDependencies` as `"supabase": "^2.120.0"`)
- **Memory**: At least 8 GB RAM recommended (for Docker + Next.js build)

---

## 2. Fresh Windows Laptop Setup (Exact PowerShell Commands)

Open **PowerShell** inside the extracted `smartstudio-ai` folder and run each step in order:

### Step A — Install Node.js Dependencies
```powershell
npm ci
```
*(If Chromium/WebKit Playwright tests will also be run on the new laptop, run `npx playwright install chromium webkit`.)*

### Step B — Start Local Supabase & Apply All 8 Migrations
Ensure Docker Desktop is open and running, then run:
```powershell
npx supabase start
```
Verify all 8 migrations in `supabase/migrations/` applied cleanly (Supabase applies them automatically on a fresh `supabase start`):
- `20261010155451_init_schema.sql`
- `20261015000000_create_audio_analyses.sql`
- `20261120160000_customer_portal_access_requests_and_rls.sql`
- `20261208120000_create_artist_interactions.sql`
- `20261209120000_stage_a_customer_access_security.sql`
- `20261209130000_stage_b_audio_and_deliverables.sql`
- `20261209140000_stage_c_bookings_invoices_payments.sql`
- `20261209150000_stage_d_communications_and_ops.sql`

To check applied migrations at any time:
```powershell
docker exec supabase_db_smartstudio-ai psql -U postgres -d postgres -c "SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;"
```

### Step C — Create `.env.local` Safely (Never Committed)
Copy `.env.example` to `.env.local`:
```powershell
Copy-Item .env.example .env.local
```
Print the **local** Supabase API URL and anon key from your running local instance:
```powershell
npx supabase status -o env
```
In `.env.local`, fill in ONLY:
- `NEXT_PUBLIC_SUPABASE_URL` = `http://127.0.0.1:54321`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = *(copy `ANON_KEY` from `supabase status -o env`)*
- `GEMINI_API_KEY` = *(optional — add your Google Gemini API key for live AI Insights / Follow-ups)*

> **Security Note:** Never expose `SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `RAZORPAY_KEY_SECRET`, or `WHATSAPP_CLOUD_ACCESS_TOKEN` in client variables (`NEXT_PUBLIC_*`) or commit `.env.local`.

### Step D — Seed Local Demo Data & Private Storage WAV Files
`scripts/seed-demo-data.mjs` runs `scripts/verify-local-target.mjs` first to guarantee it only writes to the local Docker database on `127.0.0.1:54322` / Storage on `127.0.0.1:54321`, and seeds everything idempotently:
```powershell
node scripts/seed-demo-data.mjs
```
Confirm valid WAV audio files were uploaded to the two private buckets:
- `audio-analyses` (`1` demo WAV report take, `22,094` bytes)
- `project-deliverables` (`4` demo WAV deliverables: Master WAV, Instrumental, Stems, Radio Edit, `22,094` bytes each)

*(Optional repeatable check: running `node scripts/seed-demo-data.mjs` again produces zero duplicate rows.)*

### Step E — Build & Start SmartStudio AI
For fastest exhibition performance, run production build + start:
```powershell
npm run build
npm run start
```
Open **http://localhost:3000** in Chrome or Edge.

---

## 3. Preloaded Local Demo Accounts (Local Demo Only)

All 6 local demo accounts share password: **`MuzicoDemo2026!`**

| Role | Email | Demo Purpose |
| :--- | :--- | :--- |
| **Studio Owner** | `owner@muzico.in` | Full studio access: AI CRM, Bookings, Billing/Payments, Customer Access Approvals, Settings & Audit Logs |
| **Studio Admin** | `admin@muzico.in` | Studio management & billing access (cannot change staff roles or studio owner settings) |
| **Recording Engineer** | `engineer@muzico.in` | Rooms, Sessions, Projects, Audio Analysis DSP & Deliverables; Billing & Analytics Revenue restricted |
| **Approved Customer** | `priya.sharma@demo-artists.in` | Full `/customer/*` portal: sessions, booking requests/reschedules, deliverables WAV playback, invoices & receipts |
| **Pending Customer** | `rhea.kapoor@demo-artists.in` | Demonstrates pending verification gate (`/customer` shows under-review state; `0` studio records accessible) |
| **Revoked Customer** | `meera.nambiar@demo-artists.in` | Demonstrates immediate access revocation (`/customer` blocked; `0` studio records accessible) |

---

## 4. Exhibition Demo Sequence (7–10 Minutes)

1. **Minute 0–1.5 — Studio Overview & Bookings (`owner@muzico.in`)**:
   - Sign in on `/login`. Show the Dashboard KPI strip and recent studio activity.
   - Open **Bookings** (`/bookings`) — demonstrate IST timezone scheduling, live room availability busy-slots preview, and PostgreSQL overlap conflict prevention (`23P01`).
2. **Minute 1.5–4.0 — AI Artist CRM & Human-Approved Follow-up (`owner@muzico.in`)**:
   - Open **Artists & CRM** (`/artists`) and select **Priya Sharma**.
   - Show grounded **AI Insights** & **CRM Recommendations** (citing real bookings, projects, and unpaid INR invoices without fabricating numbers).
   - Open **AI Follow-up Draft** → edit message → show **Approve & Send** confirmation dialog (proving AI never sends messages automatically) and manual WhatsApp Web fallback logging on the Interaction Timeline.
3. **Minute 4.0–5.5 — Deterministic Audio DSP & Persistent Storage (`engineer@muzico.in` or Owner)**:
   - Open **Audio Analysis** (`/audio-analysis`) — show deterministic Web Audio DSP readouts (True Peak dBFS, RMS, Crest Factor, Clipping detection) and saved database report linked to private `audio-analyses` storage.
   - Open **Projects** (`/projects`) → **Bengaluru Twilight (EP)** → show categorized real `.wav` deliverables in `project-deliverables` with short-lived signed URLs.
4. **Minute 5.5–7.0 — Billing Ledger, Partial Payments & Role Boundaries (`owner@muzico.in` & `engineer@muzico.in`)**:
   - Open **Invoices & Billing** (`/invoices`) — show `unpaid`, `partially_paid`, `paid`, and `refunded` tabs, record a manual UPI/Cash installment via `record_invoice_payment`, and preview a **Printable Receipt**.
   - Open **Settings** (`/settings`) — show editable studio operating hours/timezone (`Asia/Kolkata`), staff role management, and the **Audit Logs** viewer.
5. **Minute 7.0–9.0 — Dedicated Customer Portal & Security Isolation**:
   - Sign out and sign in as **`priya.sharma@demo-artists.in`** (`/customer`).
   - Walk through Overview, Bookings (submit a booking request & cancel/reschedule), Music & Stems (stream & download real signed WAV files), Billing, and Notifications.
   - Briefly sign in as **`rhea.kapoor@demo-artists.in`** (`Pending`) and **`meera.nambiar@demo-artists.in`** (`Revoked`) to prove zero-trust RLS isolation in real time.

---

## 5. Known Limitations (Honest Scope Disclosure)

- **External Email (Resend)**: `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are not configured in `.env.example`/demo setup; Email delivery requires server credentials to dispatch live emails and gracefully returns HTTP `503` otherwise.
- **Meta WhatsApp Business Cloud API**: `WHATSAPP_CLOUD_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are not configured; WhatsApp operates with the explicit manual **Open WhatsApp Web** fallback (which logs `opened_fallback` without falsely claiming Cloud delivery).
- **Online Razorpay Checkout**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are not configured; online Checkout buttons are hidden unless keys are set, while manual Cash/UPI/Bank Transfer ledger payments, partial payments, and receipts work fully locally.
- **AI Features**: AI Insights, Follow-up Drafts, and CRM Recommendations require a valid server-side `GEMINI_API_KEY` in `.env.local` (all non-AI modules work offline without it).

---

## 6. Recovery Procedure if Docker or Supabase Fails to Start

1. **Docker Desktop Not Running**:
   - Launch **Docker Desktop**, wait until the whale icon shows Engine Running, then run:
     ```powershell
     docker info
     npx supabase start
     ```
2. **Stale/Hung Containers or Port Conflict (`54321` / `54322`)**:
   ```powershell
   npx supabase stop
   npx supabase start
   ```
3. **Database Already Corrupted on Fresh Demo Laptop Only** *(Never run if preserving custom local data)*:
   ```powershell
   node scripts/seed-demo-data.mjs --reset --confirm-local-reset
   node scripts/seed-demo-data.mjs
   ```
4. **Reset Next.js Cache if UI Assets Look Stale**:
   ```powershell
   Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
   npm run build
   npm run start
   ```
