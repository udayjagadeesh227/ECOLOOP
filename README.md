# EcoLoop

EcoLoop is a QR-enabled household waste collection and rewards system. Phase 2 adds the database foundation, Supabase Auth, and role-specific dashboards. Pickup scheduling, collection, and reward workflows are shown as pending.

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

Registration, confirmation, sign-in, and sign-out use Supabase Auth. Express verifies access tokens with Supabase and uses the database role for authorization. The first authenticated profile request creates the household profile and empty wallet atomically.

See [known security issues](docs/KNOWN_SECURITY_ISSUES.md) for the existing dependency notes.
