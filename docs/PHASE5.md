# Phase 5 development checkpoint

Phase 4 is tagged locally at `checkpoint-phase4` (`b65fc7c`). The Phase 5 checkpoint includes the incremental migration `20261126000000_gamification`. The next approval is **before applying this migration or running demo setup against Supabase**.

| Checkpoint | Status |
| --- | --- |
| Existing models, role portals and collection workflow reviewed | Complete |
| Monthly targets, streaks, achievements, rankings, catalogue and wallet operations | Implemented |
| Miss reviews and penalties, private feedback and inbox, dashboard controls and demo defaults | Implemented |
| Isolated migration with pre-existing data and RLS, plus HTTP, authorization, concurrency, legacy funding and penalty tests | 11 passed, 0 failed |
| Prisma 7.10.1 validation and generation, workspace TypeScript and production build | Passed |
| Responsive dashboard and separate portal browser tests using local identity fixtures | Passed |
| Collection-triggered awards; browser redemption, approval and fulfillment; browser complaint resolution | Passed |
| Live Supabase and real-account acceptance | Migration and demo verified. Real-account walkthrough pending. See [recovery results](PHASE5-RECOVERY.md). |

## Changed files

| Area | Files |
| --- | --- |
| Prisma | `prisma/schema.prisma`, `prisma/migrations/20261126000000_gamification/migration.sql` |
| API routes and services | `apps/api/src/routes/{benefits,workflows}.ts`, `apps/api/src/services/{gamification,redemptions,reminders,operations,workspaces}.ts` |
| Local commands | `apps/api/package.json`, `apps/api/src/scripts/{demo,setup-demo,reminders}.ts` |
| Web | `apps/web/src/{Benefits,DashboardLayout,WorkflowDashboard,WorkspaceOverview}.tsx`, `apps/web/src/workflow-types.ts`, `apps/web/src/styles.css` |
| Verification and handoff | `apps/api/test/workflow.test.ts`, `apps/api/test/phase5-checks.ts`, `docs/PHASE5.md` |

The PostgreSQL tests use temporary databases and fixture identities. Run them with `npm.cmd run test -w apps/api`. The local Chrome checks exercised 14 dashboard sections at 375, 768 and 1440 px, a household redemption through administrator fulfillment, and a complaint through resolution. A separate browser run exercised all three portals, role mismatches, unprovisioned staff, sign-out, persistence and the registration confirmation callback using a local identity provider fixture. Real email delivery, physical-camera scanning and Supabase account acceptance remain manual. The production build reports a 502 kB minified main chunk. Rankings and administrator reconciliation currently process the development dataset in memory or in one transaction; larger installations will need volume testing.

## Review and acceptance

After migration approval, apply the reviewed increment using Prisma migrate deploy with `prisma7.config.ts`, generate Prisma Client, run the demo command, and start the existing API and web development servers. The migration and demo have separate effects. Only the demo creates defaults and reconciles eligible real households. No additional environment variables are required.

1. Sign in at `/login/admin`. Open **Target configuration**, choose the current month, and set dry and wet kg and bonuses. Review **Achievement management** and **Reward catalogue**. Use a small, affordable demo product with available stock.
2. At `/login/household`, schedule a regular pickup. Assign it as administrator. At `/login/collector`, accept, start, scan the household QR or use manual entry, record both weights and complete. Check **Monthly targets**, **Collection streaks**, **Achievements**, **Reward wallet** and **Notifications**. Check monthly and all-time **Leaderboard**, then mark a notification read.
3. In **Redeem rewards**, confirm a request and check the balance and **Redemption history**. Cancel a pending request and check that stock and points return once. Submit a fresh request. As administrator, approve and fulfill it. Try a discount or simulated cash reward and check its original value in history.
4. Submit a **Complaint or feedback** from the household workspace. In **Complaint management**, add remarks, resolve, then close it. Verify that the household sees the response and notification. A different household sees only its own records.
5. For a genuine missed appointment, review the collector’s reason in **Missed appointments** and enter a review decision. The isolated test suite exercises the four-miss penalty, restoration and later credits without requiring real household absences.
6. With a pickup due within 24 hours, run `npm.cmd run reminders -w apps/api` twice. Refresh **Notifications** and check for one upcoming reminder. A new scheduled time is eligible for its own reminder.

## API additions

Paths below are relative to `/api`. Existing middleware authenticates the Supabase session and checks the persisted role. The household identity comes from that session.

| Role | GET | POST |
| --- | --- | --- |
| Household | `/household/progress?month=YYYY-MM`, `/household/leaderboard?scope=month&month=YYYY-MM` (or `scope=all`), `/household/rewards`, `/household/redemptions`, `/household/feedback`, `/household/notifications` | `/household/redemptions` with product ID, expected cost and request UUID, `/household/redemptions/:id/cancel`, `/household/feedback`, `/household/notifications/:id/read` |
| Administrator | `/admin/targets`, `/admin/achievements`, `/admin/rewards`, `/admin/redemptions`, `/admin/misses`, `/admin/feedback` | `/admin/targets`, `/admin/achievements`, `/admin/rewards`, `/admin/redemptions/:id`, `/admin/misses/:id`, `/admin/feedback/:id` |

## Operating rules

- Collection time determines the earning month. A target uses the first day of its Asia/Kolkata calendar month. Dry and wet targets each have a separate one-time ledger entry, including a zero-point completion. Editing the bonus affects future awards. A category weight is fixed after its first award. Saving a target evaluates earlier collections in that month.
- Regular completed pickups extend the streak in scheduled order. A reviewed household-caused regular miss breaks it. Pending or excused misses, unfinished bookings, cancellations and additional pickups are skipped. Late reviews recalculate the historical streak. Earned badges stay unlocked.
- The leaderboard ranks all households by collection credits plus target bonuses minus penalties. Spending and refunds do not affect rank. Ties use a deterministic anonymous alias. The API returns the top 20 and the caller’s own rank.
- Redeeming reserves one unit and immediately deducts its cost. The request stores its original name, type, price, simulated cash value and funding months. The default simulated rate is ₹10 per 100 points, editable per cash reward. A household can cancel a pending request. An administrator can approve or reject pending requests, then fulfill or reject approved requests. Cancellation or rejection restores the original cost and one unit once. Fulfilled requests are final.
- The administrator reviews each reported miss once and records a reason. Both regular and additional appointments can qualify for the monthly policy. The fourth validated household-caused miss in the scheduled Kolkata month cancels only that month’s provably unspent earnings. Reservations and fulfilled requests stay honored. Spending uses the newest earning month first. Older months and unattributed opening balances are protected. Legacy deductions with unknown funding reduce the amount eligible for confiscation conservatively. Later earnings and later legitimate refunds stay available. The ledger records even a zero adjustment so further misses cannot trigger a second deduction. The audit log records reviewer, appointment, month, count and amount.
- Households see their own complaints, redemption history and notifications. Administrators can review submissions, add remarks, resolve and close. Collector permissions and the three portal routes continue to use the existing authentication middleware.
- Reminders run on demand with `npm.cmd run reminders -w apps/api`. Run locally at intervals shorter than 24 hours with database access. Each upcoming booked, assigned or accepted pickup within 24 hours gets one in-app reminder per scheduled time. Delivery requires a successful run before the pickup. The web inbox shows persisted messages when opened or refreshed.
- Run `npm.cmd run demo -w apps/api` only after the migration is approved and applied. It inserts missing defaults for the current Kolkata month, six achievement definitions and three demonstration products. Existing configurations are preserved. It reconciles real collection history and can award eligible points or badges. Previous combined target definitions need an administrator to configure a category split. Existing badge definitions without eligibility rules need review before activation.
