# Phase 6B security and production readiness

Phase 6B is closed for the college-project scope. Feature development is frozen at this checkpoint. Custom SMTP and domain setup are deferred. Email-based recovery remains disabled by default until SMTP and the recovery template are configured and verified. Live email delivery, physical-device GPS and camera testing remain pending. The unmatched household profile remains untouched.

Baseline is GitHub checkpoint f94182b. This phase covers dependency review, Auth and onboarding, API and GPS controls, performance, and deployment preparation. Live database work consisted of read-only verification.

## Dependency checkpoint

| Audit | Before | After |
| --- | --- | --- |
| Full | 3 high entries from one Effect advisory, 2 moderate React Router entries | 0 findings |
| Production (npm --omit=dev) | Same findings | 0 findings |

Prisma remains at 7.10.1. Its configuration package pins Effect 3.20.0. A root override and lockfile pin install patched Effect 3.22.1. A clean npm ci with lifecycle scripts disabled reproduced the patch, and Prisma checks and regressions ran against the patched installation. npm ls still flags the mismatch with Prisma's exact upstream pin. Keep the override until Prisma ships a compatible fixed dependency and its upgrade is approved. See [the advisory](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw) and [known issues](KNOWN_SECURITY_ISSUES.md).

React Router and react-router-dom now resolve to 7.18.7, beyond the 7.18.0 patched threshold for both previous advisories. The v7 compatibility exports continue to support the existing declarative routes. Node 20 or newer is required. npm audit reports no findings for Leaflet 1.9.4 or React Leaflet 5.0.0. [React Router changelog](https://reactrouter.com/changelog)

## Authentication, SMTP and onboarding

All three portals link to a shared password recovery page. Recovery starts with a generic result, verifies the mailbox code with Supabase, updates the password in a dedicated in-memory session and requests global sign-out. Issued access tokens may remain valid until expiry. Signs of provider rate limiting, an unconfirmed email and incorrect credentials have actionable messages. Registration and recovery each use a 60-second cooldown in the browser tab in addition to in-flight locking. Supabase enforces the authoritative service and recipient rate limits for direct Auth requests.

Supabase's built-in sender is for testing, restricts delivery, and shares a project-level limit of two messages per hour. Use a free Brevo transactional account with an existing domain or subdomain you control. Its free tier allows 300 sends per day; provider quotas and Supabase limits both apply. A domain is a separate prerequisite for an authenticated branded sender. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Brevo free limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)

1. Create a free Brevo account. Open **Senders, Domains & Dedicated IPs**, add a domain you control and apply the DNS records Brevo displays for domain verification, DKIM and DMARC. Add and verify a sender address on that domain. [Domain authentication](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC)
2. In Brevo **SMTP & API**, copy its SMTP login and generate a dedicated SMTP key. In Supabase **Authentication → SMTP Settings**, enable custom SMTP and enter the verified sender, host `smtp-relay.brevo.com`, port `587`, SMTP login and SMTP key. Store the key only in Supabase. Review Supabase's sending limits and disable provider click tracking on authentication emails. [Brevo SMTP setup](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)
3. In **Authentication → URL Configuration**, set the HTTPS frontend as Site URL and allow its exact `/auth/confirm` and `/auth/recovery` URLs. Keep the exact local equivalents in the development project. Keep confirmation enabled and retain the existing household confirmation template.
4. In **Authentication → Email Templates**, edit **Reset Password** to display the code. Example HTML is included below. Then configure `VITE_AUTH_RECOVERY_ENABLED=true` on the frontend and rebuild. Until enabled, the recovery page directs users to the administrator and the collector form offers its existing password setup. [Supabase template variables](https://supabase.com/docs/guides/auth/auth-email-templates)
5. Verify delivery with an authorized mailbox. Use the code in the requesting browser tab, sign in with the new password, and check that repeating the code fails. Test household registration confirmation separately. Live SMTP and templates require owner approval and remain pending.

```html
<p>Your EcoLoop password recovery code is <strong>{{ .Token }}</strong>.</p>
<p>Enter this code in the EcoLoop tab where you requested it.</p>
<p>If you did not request a code, disregard this email.</p>
```

Collectors can set their own password using this verified-mailbox flow. The administrator creates a collector profile with a server-generated random password that never returns to the browser. The collector requests their code from the Collector portal. The administrator-set option remains available for the verified, privately delivered password workflow. The Auth marker binds interrupted attempts to the initiating administrator and setup details. The role, area and audit event commit together. Backend manually provisioned administrators and existing collectors retain their current sign-in flows.

## API and GPS checkpoint

- Supabase verifies bearer tokens and the API loads roles from PostgreSQL. Profile creation remains household-only through the public path. Onboarding is administrator-only and pins COLLECTOR. Claims and password setup do not carry arbitrary roles.
- Reviewed Prisma parameterized queries, request validation, role/workflow scoping, JSON errors, QR assignment and terminal-state checks, and transactional credits and redemption accounting. QR identifies a household within the assigned pickup workflow, with duplicate collection blocked by status transitions and unique records. It does not attest physical presence.
- API responses set no-store, nosniff, frame denial, a restrictive API CSP, and an origin-aware CORS policy. Per-instance IP limits cover the API and tighter login portal/onboarding routes. Same-origin hosting needs no CORS entry. Applications at separate origins need the exact frontend origin in `CORS_ALLOWED_ORIGINS`. Only configure `TRUST_PROXY_HOPS` for a fixed, controlled proxy path that strips incoming forwarding headers. Multi-instance deployments need a shared limiter or edge enforcement.
- Tracking derives collector identity from the session. An eligible active pickup within two hours of its scheduled time and an unchanged assignment are required. Only the assigned household gets that pickup's collector location. Stale and offline responses omit coordinates. GPS fixes are validated and throttled. Terminal pickup transitions and reassignment clear the latest stored fix. Explicit stop also clears it. Map polling pauses in hidden tabs and gets fresh data on return. Collector sharing stops on tab hide or unmount when lifecycle events run. Browser suspension can prevent the final stop request, so server freshness checks still govern visibility.
- Keep GPS and camera on HTTPS or localhost. Check real devices, permissions, stale behavior and navigation. Tile fetches may reveal the approximate viewport to OpenStreetMap. Follow attribution, caching and light interactive traffic requirements. [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/)

## Performance checkpoint

The existing dashboard and map routes remain lazy, and recovery and scanner UI are separate lazy chunks. The camera library loads only when scanning. Supabase now uses a separate shared chunk. The initial JS total remains about 502 kB uncompressed across the main and SDK chunks. The main chunk fell from 502.02 kB to about 272 kB, with a 230.49 kB SDK chunk and a 458.34 kB lazy scanner engine. The bundle warning threshold is unchanged. Maps remain about 156 kB and load on demand.

The dashboard skips the unused notification preview query, while the inbox loads its own data. Reminder inserts batch up to 500 rows with existing idempotency keys. Express drains connections and disconnects the shared Prisma client on shutdown. Existing histories, inbox and admin listings still fetch complete result sets. Introduce cursor pagination together with UI navigation after measuring dataset growth and query latency. Polling stays at ten seconds while the dashboard is visible.

## Unmatched household

Read-only results show one profile without a matching Supabase Auth ID. It has one address, one accepted booking, one wallet with zero points, one status-history event and two notifications. Counts for collections, reward transactions, redemptions, feedback and actor audit events were zero. The available evidence establishes the missing identity link without establishing its cause.

Keep the profile intact pending review. If the legitimate owner needs a current account, have them register separately through the household portal. If investigation confirms a historical ownership link, plan a separately approved audited transfer or archival workflow, account for the active booking and dependencies, and verify recovery first.

## Verification and file inventory

- Prisma 7.10.1 validation and Client generation, workspace TypeScript checks and production build passed. With recovery disabled by default, the main chunk is 272.27 kB, SDK 230.49 kB, and the largest chunk is the lazy scanner engine at 458.34 kB.
- All 14 isolated API regressions passed, including strengthened security header, CORS, rate-limit and collector setup assertions. Direct and Vite-proxied health returned 200. A signed-out request to collector tracking returned 401 in both cases.
- Local Chrome verified separate portal sign-in, session persistence, role rejection, confirmation and recovery, including email cooldown, invalid code and password update. All role map views passed at 375, 768 and 1440 px. GPS permission denial, accuracy and stop used simulated geolocation and isolated Auth responses.
- Changes cover the root manifest and lockfile, .env.example, API app and server, security middleware, workflow routes, collector provisioning, pickup status, reminders, workspace queries and authorization/workflow tests. Frontend changes cover App, auth, Recovery, CollectorSetup, Tracking, WorkflowDashboard, WorkflowForms, WorkspaceOverview, workflow-types and vite.config. The two readiness documents record dependencies and deployment steps.
- Pending operator actions are SMTP and template configuration, real mailbox delivery for registration and recovery, collector email setup acceptance, and physical-phone GPS and camera verification.

## Production checklist

- For a free preview use a static frontend and Node service, for example Render static site and free web service. A production API needs persistent service availability and a scheduler. Render's free service can sleep and is intended for preview. [Render free service limits](https://render.com/docs/free)
- Build from the repository root with a current Node LTS supported by the lockfile, run `npm ci`, Prisma generate with `prisma7.config.ts`, and `npm run build`. Publish `apps/web/dist` with an SPA fallback. Start the API with `node apps/api/dist/server.js`. Route `/api/*` to the backend ahead of the SPA fallback. Vite's dev proxy is development-only.
- Put `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, optional backend `SUPABASE_SECRET_KEY`, `PORT`, `GPS_INTERVAL_SECONDS` and `MAX_WEIGHT_KG` in backend runtime configuration. Set the public `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and optional recovery flag at frontend build time.
- Terminate HTTPS at a controlled proxy. Set HSTS on the HTTPS frontend, deny framing, allow geolocation and camera for self only, and start with a tested frontend CSP that permits required Auth and map traffic and Leaflet styles. Avoid recording authorization headers, recovery codes, passwords, email payloads and precise positions.
- Schedule `npm.cmd run reminders -w apps/api` on Windows or `npm run reminders -w apps/api` on Linux at a suitable interval, for example hourly. Monitor job failures and duplicate counts. Track 429/5xx rates, API health, database connection saturation and changes in polling latency.
- Use the verified backup and isolated restore procedure. A public-schema logical backup covers EcoLoop data and migration records. Auth identities and managed Storage need separate coverage. Follow the [recovery runbook](PHASE5-RECOVERY.md).
- Complete device GPS, camera, live email and secure collector setup acceptance. Review dependency advisories before production. See the [device walkthrough](PRE-PHASE6B.md).

## Dependency security completion

React Router 7.18.7 passes the full and production npm audits with zero findings. Clean npm ci completed in an isolated workspace copy using the same manifests and lockfile. A Windows Rollup lock prevented npm ci in the active workspace; npm install restored that workspace. Prisma remains 7.10.1 and Effect 3.22.1 retains the npm ls exact-pin warning. Prisma validation, generation, TypeScript, production build and all 14 isolated API tests passed. A headless browser verified the three portals and dashboards, map navigation, scanner opening and closing, sign-out, protected redirects, registration redirect and recovery and confirmation routes using mocked Auth and API responses. Real email and physical GPS remain manual acceptance.
