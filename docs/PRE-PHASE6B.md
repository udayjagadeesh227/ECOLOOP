# Collector setup and pickup maps
Module A checkpoint: workspace TypeScript checks and all 13 tests passed on isolated PostgreSQL, including rejected roles, duplicate accounts and recovery after a lost Auth response.

Configure SUPABASE_SECRET_KEY in the backend environment only, from the same Supabase project as SUPABASE_URL. Never prefix it with VITE_ or share it with the browser. Restart the API. Use HTTPS or localhost. In Administrator → Collectors → Add Collector, verify the email owner, choose an active area, and set a unique password of at least 14 characters. Deliver it privately using a password manager. This uses Auth Admin createUser with a confirmed email; it sends no email and does not use the email quota. The contact phone and creation details are in server-controlled Auth app metadata. A partially created identity can be resumed by the same admin with the same details and original password. The database role, area and audit record commit together. Existing identities are never adopted or assigned another role. Admin provisioning remains manual. Live identity creation requires an operator acceptance test.

## Pickup maps and location sharing

Module B adds two one-to-one records. AddressPoint attaches to the immutable household address version referenced by a booking. Saving a new pin creates a new address version. Rescheduling an existing booking retains its original address and service-area schedule. CollectorPosition holds one latest fix and sharing session per collector. Both tables enable RLS and revoke direct browser-role grants. Existing addresses may have no pin.

The reviewed increment is prisma/migrations/20261127000000_pickup_locations/migration.sql. It was applied to the dedicated development database on 27 November 2026 after the private backup and isolated restore described below. Include both new tables in future backups.

| Access | Endpoints |
| --- | --- |
| Admin | POST /api/admin/collectors; GET /api/admin/tracking (optional areaId) |
| Household | POST /api/household/profile with optional numeric latitude and longitude; GET /api/household/pickup-location and /api/household/tracking |
| Collector | GET /api/collector/tracking; POST /api/collector/tracking/start, /update and /stop under that same prefix |

The server scopes sharing to one assigned ACCEPTED or IN_PROGRESS booking within two hours either side of its scheduled time. Households receive only their own eligible pickups. Collector IDs come from verified sessions. The session ID and assignment time prevent an old tab from updating a replacement session. Set GPS_INTERVAL_SECONDS on the API to 10–15 (default 12). Viewers poll every ten seconds. At each poll, fixes above 45 seconds old are stale and fixes above two minutes are offline. Neither includes coordinates in the response. Stopping clears the fix. An abrupt close can leave the last fix stored until the next session, but visibility expires. Browser suspension, lost connectivity and permission denial can interrupt updates.

Maps load on demand. OpenStreetMap receives tile requests for the visible viewport, which can reveal its approximate location. Attribution is visible and browser caching is enabled. Use the public tiles for light interactive traffic only. External navigation opens Google Maps with the selected destination. EcoLoop does not calculate route distance or ETA. [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/)

## Mobile acceptance

1. On a phone, use an HTTPS development origin. A plain HTTP LAN address generally cannot request GPS permission. Use separate signed-in collector and household browsers.
2. In Household → Profile, open Set pickup location, tap Use my location or select a point. Adjust by tapping again and save. Book a pickup, then change the profile pin; the booking should retain the first pin.
3. Assign the pickup and accept it within the sharing window. In Pickup Navigation, select the destination and try Navigate to pickup. Deny GPS first and verify the message. Grant permission and start sharing. Check accuracy, timestamp and collector name in both household and dispatch views.
4. Switch service areas and collectors in dispatch. Check an unrelated household cannot see this pickup. Stop sharing and refresh. The fix should disappear. Repeat with connectivity interrupted to exercise stale and offline states. Complete or cancel an eligible booking through its allowed workflow and check household visibility ends.

## Verification checkpoint

Prisma 7.10.1 validated and generated successfully. Workspace TypeScript checks and production build passed; Vite retained its main-chunk size warning. All 14 API tests passed, including all 12 previous regressions. Local Chrome verified each role map at 375, 768 and 1440 pixels, the collector form, permission denial, a simulated fix with accuracy, and stopping. The browser used isolated fixture identities, simulated coordinates and intercepted tile traffic. Real device positioning, network tile delivery and a real Supabase Admin createUser call remain manual acceptance items.

Implementation files include API services collectors.ts, locations.ts, operations.ts, workspaces.ts and profiles.ts; routes tracking.ts and workflows.ts; the staff provision script; workflow.test.ts; web components PickupMap.tsx, Tracking.tsx, WorkflowForms.tsx, WorkflowDashboard.tsx and DashboardLayout.tsx; workflow-types.ts; the web package manifest and root lockfile; the Prisma schema and pickup_locations migration. New packages are leaflet, react-leaflet and the development-time @types/leaflet. Next checkpoint is manual acceptance with existing accounts.

## Live development integration

The backend key passed a read-only Auth Admin request against the project matching the database and web configuration. The root .env is Git-ignored. The configured key was absent from tracked files, frontend-prefixed environment values and the rebuilt frontend bundle.

Pre-migration archive in the current-user-restricted directory outside Git:

- Location: %LOCALAPPDATA%\EcoLoop\Recovery\pickup-20261127T141357Z\ecoloop-public.dump
- Completed: 27 November 2026 at 19:44:13 IST
- Size: 82,154 bytes
- SHA-256: 6d71c066eb5fe80dfcd4fc77b53d909bb53d518bd2ef9f49e111e672d1129a77

The PostgreSQL 17.12 transactional restore matched all 25 application tables and all three existing Prisma migration records. Catalog comparisons matched 154 columns, 72 constraints, 61 indexes, RLS settings and policy inventory, relation and column grants, seven schema grants, 72 default privileges and 25 enum entries. The Phase 5 recovery procedure includes the verified local-only schema grant step. The archive covers the public application schema; managed Auth and Storage recovery require separate procedures. Auth records were compared privately before and after migration.

Prisma reports all four migrations applied and up to date. Full-row fingerprints matched across the 25 pre-existing application tables, four Auth users and four identities. Two wallets and two ledger entries retained their original values. AddressPoint and CollectorPosition started empty, with validated constraints, RLS and no direct browser-role grants. All 27 application tables have RLS.

Prisma 7.10.1 validation and generation, TypeScript, production build and all 14 isolated tests passed. One current source API owns port 3001. Direct and Vite-proxied health returned 200, and the eight protected collector and map requests returned 401 without a session. Authenticated automated feature checks used isolated fixtures. The operator confirmed manual acceptance Tests A, B and C. Physical-device GPS testing remains pending.
