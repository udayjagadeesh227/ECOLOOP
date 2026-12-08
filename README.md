# EcoLoop

EcoLoop connects household pickup bookings, collector assignments, QR-verified waste weights, and reward wallets. Supabase authenticates users. Express authorizes each operation against the PostgreSQL profile and pickup ownership.

## 🌐 Live Demo

EcoLoop is deployed and accessible online.

**[🚀 Launch EcoLoop](https://ecoloop-smart.vercel.app)**

### Deployment Architecture

- **Frontend:** React + Vite — Vercel
- **Backend:** Node.js + Express — Vercel
- **Database:** Supabase PostgreSQL
- **Authentication:** Supabase Auth
- **ORM:** Prisma

Both the frontend and backend are hosted on Vercel.

## Install and prepare

Use Node.js 22.12 or later on the Node 22 line, or Node.js 24, and run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd exec -- prisma validate --config prisma7.config.ts
npm.cmd exec -- prisma generate --config prisma7.config.ts
```

Prisma Client is generated in `apps/api/src/generated/prisma`.

## Configure the dedicated development project

1. Open the dedicated EcoLoop development project in the Supabase Dashboard. If you already have a root `.env`, preserve its `DATABASE_URL`. Otherwise, run `Copy-Item .env.example .env` and fill in the PostgreSQL connection string from the project's **Connect** dialog. Use the direct connection or the session pooler if your network lacks IPv6.
2. Find the Project URL and the **Publishable** API key in the project's **Connect** dialog or **Settings → API Keys**. In the root `.env`, set `SUPABASE_URL` and `VITE_SUPABASE_URL` to that URL. Set `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the same `sb_publishable_…` key. Keep the URL, key, and database connection on the same Supabase project.
3. Under **Authentication → Providers → Email**, enable email sign-up and **Confirm email**. Under **Authentication → URL Configuration**, set the Site URL to `http://localhost:5173` and add `http://localhost:5173/auth/confirm` to Redirect URLs. Open Vite at that exact origin during testing. For confirmation emails sent to addresses outside the project team, configure custom SMTP under **Authentication**.
4. The dedicated EcoLoop development database has migration `20261125000000_phase2_initial` applied. To check migration history from the repository root, run `npm.cmd exec -- prisma migrate status --config prisma7.config.ts`.

Only public Supabase URL/key values belong in `VITE_` variables. Keep database credentials in the ignored root `.env`. This phase uses the database connection for staff provisioning, so no Supabase secret key is required.

## Run locally

Start each command in its own terminal.

```powershell
npm.cmd run dev:api
npm.cmd run dev:web -- -- --strictPort
```

Open `http://localhost:5173`. The Vite development server forwards `/api` to Express on port 3001. Set `PORT=3001` for this local setup.

If a newly added dashboard section shows “Route not found,” check which EcoLoop process owns port 3001. A running `node apps/api/dist/server.js` keeps its loaded routes even after a successful build. Stop that instance and start the API with `npm.cmd run dev:api` to watch source changes. Run one Vite instance on port 5173. The health endpoint also exists in older builds, so confirm the fix by opening the affected section after signing in.

## Provision collector and administrator accounts after migration

1. In the same Supabase project, open **Authentication → Users → Add user → Create new user**. Create a fresh email/password account with **Auto Confirm User** selected. Use distinct accounts for the collector and administrator.
2. Copy the user's UUID from the Users list. Before signing in with that user, run the local provisioning command from the repository root. The command confirms the UUID exists in the connected database's Supabase Auth schema and creates the PostgreSQL role and profile. Repeating the same role is safe. A different existing role blocks provisioning.
3. Sign into EcoLoop with the account you created. Use the account password in the browser sign-in form.

```powershell
npm.cmd run provision -w apps/api -- <USER_UUID> COLLECTOR "Collector Name"
npm.cmd run provision -w apps/api -- <USER_UUID> ADMIN "Administrator Name"
```

Replace `<USER_UUID>` with the actual UUID, without angle brackets.

## Verify

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test -w apps/api
Invoke-RestMethod http://localhost:3001/api/health
```

After setting up Supabase and applying the approved migration, register a household account, confirm its email, and sign in. Reload the dashboard and verify the session persists. Visit `/dashboard/admin` and `/dashboard/collector` as the household and verify the browser returns to the household dashboard. With a household access token in an Authorization bearer header, both privileged API endpoints must return 403. With no token they must return 401. Sign out and check that the dashboard requires sign-in again. Sign in with each provisioned staff account and check that it opens its own dashboard.

## API

| Method and path | Access |
| --- | --- |
| `GET /api/health` | Public |
| `GET /api/auth/me` | Signed-in user with a confirmed email |
| `GET /api/household/me` | Household's own QR identifier and wallet balance |
| `GET /api/collector/me` | Collector's own service area |
| `GET /api/admin/me` | Administrator's own profile |

At `/login`, select the household, collector, or administrator portal. Each form uses Supabase Auth and checks the database role through `POST /api/auth/portals/household`, `/collector`, or `/admin` under the same prefix before persisting the session. Staff portal checks and `GET /api/auth/me` only read existing profiles. Confirmed household registrations initialize a household profile and empty wallet atomically through the household endpoint. Public registration is at `/register/household`; older `/register` links redirect there.

See [known security issues](docs/KNOWN_SECURITY_ISSUES.md) for the existing dependency notes.

## Phase 3 development setup

The dedicated development database has migration `20261125010000_collection_workflow` applied and demo setup completed. The migration extends the existing tables with service-area slot times and an alternate-day anchor, a household contact number, and booking type and category selections. It adds accepted and in-progress states and permits zero-point collection ledger entries. The migration preserves the integer wallet, historical rate references, and unique collection and credit constraints.

To reproduce setup in another dedicated development database, run these commands from the repository root:

```powershell
npm.cmd exec -- prisma migrate deploy --config prisma7.config.ts
npm.cmd exec -- prisma generate --config prisma7.config.ts
npm.cmd run demo -w apps/api
```

The setup command creates missing dry and wet categories and base rates and an active **EcoLoop Demo Area**. It skips existing rates and area settings. Restart the API and frontend using the local run commands above so they serve the new code. Sign in via the browser with the existing Phase 2 accounts.

### Demonstrate a collection

1. **Administrator → Service areas**. Open EcoLoop Demo Area. Check the alternate-day anchor and the morning and evening times. Defaults are 08:00 and 17:00 in Asia/Kolkata. Under **Collectors**, select the demonstration collector, choose that area and save. Under **Waste reward rates**, check the latest rates for both categories.
2. **Household → Profile**. Enter the household name, phone, address, city and six-digit postal code. Choose the same area and save. Open **Schedule pickup**, choose regular or additional service, select both waste categories and a future slot, then **Confirm pickup**. Review **My bookings** and open **My QR code**. Keep the QR visible on another screen or copy the identifier.
3. **Administrator → Pickup management**. Refresh, find the booking by date, area or status, choose the collector and assign. An assigned booking can be reassigned until the collector accepts.
4. **Collector → Assigned pickups**. Refresh, accept the pickup and select **Start pickup**. Open **Scan and record**, start the camera and allow access, or enter the household UUID manually. Use localhost or HTTPS for camera access. Enter **1.250 kg dry** and **0.500 kg wet**, then **Complete collection**. With the default rates the single credit is **15 points**. The demo permits starting and collecting before the booked time; marking an appointment missed requires its time to have arrived and a reason.
5. **Household → Overview**. Refresh, check the weight totals and wallet increase, then inspect **Collection history**, **Reward wallet** and the booking's status history. **Administrator → Collection records** and **Reward transactions** show the corresponding records. When sharing one browser across roles, sign out between accounts or use separate browser profiles.

Regular slots follow every other calendar day relative to the area's anchor. Additional bookings use either daily slot. The booking window covers today and the following 29 Kolkata dates. A household can hold one non-cancelled booking per slot across its addresses. Future booked pickups can be rescheduled, and future booked or assigned pickups can be cancelled. Existing bookings retain their address when a household moves.

Only the assigned collector can accept, start, complete, or mark a pickup missed. Completion verifies the QR against the booked household. The server accepts weights up to three decimal places, with a default limit of 100 kg per category (override `MAX_WEIGHT_KG` from 0 exclusive to 1000 inclusive). It multiplies each positive weight by its effective rate using decimal arithmetic, sums the products and floors the total once. A zero-point result still gets a ledger entry. Rate changes append a new effective rate. Completion, weights, wallet increment, ledger entry, notification, and status history share one serializable transaction.

### Workflow API

All paths below start with `/api`. Each role prefix requires its matching database role. GET workspace responses include the caller's dashboard data. Household identifiers and collector assignments are derived from the verified user.

| Role | Read | Write (POST) |
| --- | --- | --- |
| Household | `/household/workspace` | `/household/profile`, `/household/pickups`, `/household/pickups/:id/reschedule`, `/household/pickups/:id/cancel` |
| Collector | `/collector/workspace` | `/collector/pickups/:id/accept`, `/collector/pickups/:id/start`, `/collector/pickups/:id/complete`, `/collector/pickups/:id/missed` |
| Administrator | `/admin/workspace` (optional `status`, Kolkata `date`, `areaId` pickup filters) | `/admin/areas`, `/admin/collectors/:id/area`, `/admin/pickups/:id/assign`, `/admin/rates` |

`npm.cmd test -w apps/api` runs authorization, scheduling, reward arithmetic and workflow integration tests. The integration test starts its own temporary PostgreSQL cluster, applies both migration files there, and exercises the Express routes with test profiles.

## Phase 7B Vercel setup

Create two Hobby projects from the same Git repository. Configure the API project first so its stable production origin is available for the web project.

| Vercel setting | API | Web |
| --- | --- | --- |
| Root Directory | `apps/api` | `apps/web` |
| Framework Preset | Express | Vite |
| Node.js Version | 24.x | 24.x |
| Include source files outside the Root Directory | Enabled | Enabled |
| Install Command | `cd ../.. && npm ci --include=dev` | `cd ../.. && npm ci --include=dev` |
| Build Command | `cd ../.. && npm run prisma:generate && npm run build --workspace=@ecoloop/api` | `npm run build` |
| Output Directory | Framework default | `dist` |
| Enable access to System Environment Variables | Enabled | Optional |

Leave dashboard command overrides off to use the checked-in settings. The web project's `vercel.json` forwards `/api/*` to the stable API origin. The Express builder discovers the default export in `apps/api/src/app.ts`. Local development still uses `src/server.ts`. Prisma client generation runs before the API build using the existing schema and performs no database writes.

| Environment variable names | Project and purpose |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Web build. Public Supabase configuration. |
| `VITE_AUTH_RECOVERY_ENABLED` | Web build. Leave unset to keep password recovery disabled. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | API. Use the same Supabase project as the web app. |
| `DATABASE_URL`, `SUPABASE_SECRET_KEY` | API secrets. Use the existing Supabase project and a TLS Supavisor transaction pooler connection on port `6543`. The secret key enables administrator-driven collector provisioning. |
| `CORS_ALLOWED_ORIGINS` | API, optional. Exact, comma-separated HTTPS origins for clients that call the API directly. The web rewrite is same-origin. |
| `TRUST_PROXY_HOPS` | API, optional. Set to one trusted hop for Vercel ingress when using its forwarded client IP. |
| `GPS_INTERVAL_SECONDS`, `MAX_WEIGHT_KG` | API, optional. Retain the existing settings if customized. |

Scope production credentials to the API project's Production environment. The static rewrite also applies to previews. For previews that exercise writes, point the rewrite at an isolated API and use matching Supabase settings. The API reuses one Prisma client with up to two PostgreSQL connections per Function instance on Vercel. The adapter sends unnamed statements by default, which fits Supavisor transaction mode. Keep the existing database and Auth users. Use the production frontend origin as the Supabase Site URL and allow its exact `/auth/confirm` URL. Public signup confirmation requires working SMTP. Existing users sign in on the production frontend origin.

After deployment approval, verify `/api/health` through the web domain and a JSON 401 from a protected API route while signed out. Open a dashboard or confirmation route directly to verify the SPA fallback. Check existing account sign-in and session refresh, confirmation delivery, and GPS and QR scanning over HTTPS on a phone. Keep local `.env` files, credentials, `report/`, and `.vscode/` out of commits.

The in-memory rate limits apply per warm Function instance and reset when it recycles. Confirm the rewrite preserves client IP attribution. Pickup reminders remain unscheduled on Vercel. The existing `npm run reminders --workspace=@ecoloop/api` command remains available for manual runs. Shared rate limits and automated reminder scheduling are deferred.

[Vercel Express](https://vercel.com/docs/frameworks/backend/express) · [Vercel configuration](https://vercel.com/docs/project-configuration) · [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls)
