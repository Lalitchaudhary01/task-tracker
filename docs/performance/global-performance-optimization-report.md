# ARTHOVISTA — Global Application Performance Optimization Report

**Date:** 2026-12-07
**Architecture Preserved:** Next.js App Router · TypeScript · Tailwind CSS v4 · Prisma 6.19.3 · PostgreSQL
**Compliance:** Zero Redis/Upstash/Accelerate; zero weakened auth, RBAC, workspace isolation, or audit logging.

---

## 1. Summary of Changes Across the Application

### 1.1 Global Telemetry & Monitoring (`lib/perf.ts`, `features/*`, `app/api/**`)
- Upgraded [lib/perf.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/perf.ts) with `PerfBreakdown` (`requestId`, `route`, `dbConnectionDurationMs`, `queryDurationMs`, `queryCount`, `authVerificationDurationMs`, `rbacDurationMs`, `serviceDurationMs`, `serializationDurationMs`, `cacheHit`, `coldWarm`), automatic cold/warm tracking per worker, and `withPerf` export.
- Extended slow-threshold and debug logging without logging passwords, tokens, cookies, emails, or PII.
- Expanded instrumentation beyond `auth`, `tasks`, and `projects` into `providers` (`workspace.actions.ts`, `workspace.service.ts`), `analytics`, `audit`, `reports`, `roles`, `team`, `hr` (`hr:overview`), `finance` (`finance:overview`), `drive-management` (`drive:overview`), `business-analytics` (`ba:executiveDashboard`, `ba:revenueAnalytics`, `ba:misReportCatalog`, `ba:salesAnalytics`, `ba:serviceAnalytics`, `ba:marketingAnalytics`), `passwords` (`vault:bootstrap`), and API handlers (`/api/tasks/[id]/attachments/[attachmentId]`, `/api/drive/documents/[id]`, `/api/hr/documents/[id]`, `/api/finance/contracts/[id]/document`, `/api/webhooks/razorpay`, `/api/webhooks/whatsapp`).

### 1.2 Central Workspace, Auth, Navigation & Refresh (`lib/`, `components/`, `features/auth/`, `features/providers/`, `features/tasks/`, `features/projects/`, `features/users/`, `features/roles/`, `features/team/`, `features/dashboard/`, `features/settings/`)
- **Single-Wave Workspace Bundle (`lib/workspace-loader.ts`):** Consolidated `notifications`, `workspaceNote`, and `AuditLog` into `loadWorkspaceUserFeeds` SQL CTE (`loadWorkspaceBundleForUser` now runs 5 queries in 1 `Promise.all` wave instead of 2 sequential batches); optimized `loadHrWorkspaceReferenceBundle` from 6 separate queries to 2 (`loadWorkspaceCatalogAndMeta` + workspace users).
- **Selective Cache Invalidation (`lib/rbac.ts`, `tasks`, `projects`, `roles`, `team`):** Added `invalidateAuthCacheForUsers` and replaced process-wide `invalidateAuthCache()` clears with targeted user ID invalidation (skipping invalidation on status/empty-role changes).
- **Zero Prefetch Storms & Clean Server Entries:** Added `prefetch={false}` across `OverviewClient`, `HelpSupportClient`, `SettingsClient`, `ProjectCard`, `ProjectListRow`, `ProjectDetailClient`, `TasksWorkspace`, `TaskDetailsDrawer`, `ProjectMilestonesReadOnlyPanel`, and `AnalyticsPortalLayout`; converted `app/dashboard/my-tasks/page.tsx` from `'use client'` to a Server Component; prevented duplicate `router.replace()` in `LoginClient.tsx`.
- **Targeted Post-Mutation State Updates:** Replaced full `refreshWorkspace()` calls in `TaskDetailsDrawer` (attachment upload), `MyDayPlannerClient` (carry-forward), `UsersClient` (delete user), and `WorkspaceProvider` (`createTask` personal project fallback via `getProjectByIdAction`, `updateUser` self-edit, `updateRole` permission update) with direct state patching (`upsertTasksInState`); skipped redundant `getUserByIdAction` in `UserDetailsDrawer` for already-hydrated workspace users; lazy-loaded `MyDayPlannerClient` summary only when History tab opens.
- **Single-Query Task Detail & Leaf-Only Durable Post-Write Persistence (`lib/server-after.ts`, `lib/audit.ts`, `features/passwords/lib/audit.ts`, `features/auth/services/login.service.ts`):** Merged `getTaskByIdService` double-query into `findTaskDtoWithAccessById`; bound `findPlannerSummaryData` (`take: 400`); replaced `include: { permission: true }` with key selects in `roles`, `team`, `workspace` repositories; replaced Next.js `after()` deferral with inline execution using leaf-only bounded socket retry (`runWithDbRetry`: `maxAttempts: 2`, `25ms` backoff strictly for `P1001`/`P1017`/`ECONNRESET`/`EPIPE`). Pool timeouts (`P2024`) are intentionally NOT retried synchronously (preventing `3 x 20s` pool starvation stalls), outer batch retries around `Promise.all` were eliminated (preventing duplicate `AuditLog` entries on partial failure), and `AUTH_LOGIN` auditing now overlaps inside the login `Promise.all` wave.

### 1.3 Enterprise & Analytics Portals (`features/business-analytics/`, `features/hr/`, `features/finance/`, `features/drive-management/`, `features/passwords/`, `features/audit/`)
- **Business Analytics (`features/business-analytics/`):** Wrapped `checkUserFinancePortalAccess` in `React.cache` with Admin short-circuit; removed duplicate `WorkspaceSettings` queries across 5 action modules; removed duplicate `enrichDataSourcesWithSafeWorkspaceCounts` in `getDataSourceReadinessAction`; parallelized foreign-key checks in `goals.service.ts` and recipient checks in `scheduled-reports.service.ts`; executed `recordAnalyticsAuditEvent` via `runAfterResponseSafely` -> `runPostWriteDurably` inline with retry; memoized `RevenueTrendChart` calculations.
- **HR (`features/hr/`):** Added `React.cache` on workspace settings lookup in `requireHrContext`; parallelized default onboarding template seeding (`Promise.all`) and eliminated double `findMany` in `listOnboardingTemplates`.
- **Finance (`features/finance/`, `app/api/finance/`):** Wrapped `requireFinanceContext` metadata/settings query and `getOrInitializeFinanceProfile` with `React.cache`; limited contract PDF download query to `versions` `take: 1` cleanly.
- **Drive Management (`features/drive-management/`):** Moved `getDriveOverviewAction()` from every filter/page reload into mount-only `useEffect` across `usePermissionMatrix`, `useTeamAccess`, `ActivityLogsClient`, `DriveClientsClient`, `DriveAccessManagementClient`, and `AccessRequestsClient`; batched security finding inserts via `findMany` + `createMany`; parallelized Google connection check inside `overview.service.ts` and bulk revokes inside `useTeamAccess.ts`.
- **Passwords (`features/passwords/`):** Parallelized sequential WebCrypto key/item decryption loops in `VaultUnlockCard`, `SharingCenterPanel`, `TrashPanel`, `VaultItemDetailsDrawer`, and `BackupRecoveryPanel`; converted sequential transaction loops in `members.actions.ts` (`createMany`) and `recovery.actions.ts` (`Promise.all`); hardened standalone `recordVaultAuditEvent` to execute inline with `runWithDbRetry` instead of post-response deferral.
- **Audit (`features/audit/`):** Memoized metadata serialization in `AuditLogsClient`.

---

## 2. Local Benchmarks vs Vercel Production Measurements

> **Strict Environment Separation:**
> - **Local Benchmark Column Below:** Measured from **local macOS** directly against the remote `.env` PostgreSQL host (`db.prisma.io:5432`). Note that audit/notification inline retry changes in `lib/server-after.ts`, `lib/audit.ts`, and `features/passwords/lib/audit.ts` were applied after those local query-latency runs; only build/lint/typecheck/unit-tests were re-run after final edits.
> - **Vercel Production / Preview Measurements:** Baseline Vercel Runtime Log failures (`auth:loadUserById`: `19,945 ms`, `workspace:loadBundle`: `16,102 ms`, `auth:getStatus`: `12,419 ms`, `auth:login`: `28,079.5 ms`, `tasks:create`: `6,343.7 ms`, `tasks:myDaySummary`: `1,084.8 ms`, `P2024` `connection limit: 1`, `FATAL: too many connections for role "prisma_migration"`) came from previously deployed `main` builds on Vercel (`bom1`). Post-fix **Vercel Preview measurements were NOT executed** in this verification pass (see Section 3 for blockers).

| Operation | Local Baseline (Local → `db.prisma.io:5432`) | Local After Code Optimization (Local → `db.prisma.io:5432`) | Vercel Production (`bom1`) Before | Vercel Preview After |
|---|---:|---:|---:|---:|
| DB Cold Connection (`SELECT 1`) | `991.08 ms` | `1,060.59 ms` *(remote TCP+TLS)* | `—` | **Not measured** |
| DB Warm Ping (`SELECT 1`) | `146.89 ms` | `109.63 ms` | `—` | **Not measured** |
| Catalog Bootstrap (`ensureSystemCatalog`) | `703.12 ms` *(4 queries)* | `268.89 ms` *(1 SQL query)* | `—` | **Not measured** |
| Auth Lookup — Admin (cache miss) | `1,043.40 ms` | `238.30 ms` | `19,945 ms` / `13,461 ms` | **Not measured** |
| Auth Lookup — Non-Admin (cache miss) | `1,906.97 ms` | `175.64 ms` | `—` | **Not measured** |
| Workspace Bundle (`workspace:loadBundle`) | `1,479.33 ms` *(warm `#2`: `1,044.32 ms`)* | `1,266.82 ms` cold · **`829.33 ms`** warm `#2` (`queries=5`) | `16,102 ms` / `15,098 ms` | **Not measured** |
| HR Reference Bundle (`loadHrWorkspaceReferenceBundle`) | `1,032.78 ms` *(6 queries)* | **`521.18 ms`** *(2 queries, -49.5%)* | `—` | **Not measured** |
| HR Overview (`getHrOverviewMetrics`) | `684.57 ms` | `614.23 ms` | `—` | **Not measured** |
| HR Document Summary (`getEmployeeDocumentSummary`) | `281.74 ms` | `238.00 ms` | `—` | **Not measured** |
| Analytics Summary (`getAnalyticsSummaryService`) | `641.64 ms` | `520.36 ms` | `—` | **Not measured** |
| Audit Logs (`getAuditLogsService`) | `353.92 ms` | `266.17 ms` | `—` | **Not measured** |
| Finance Overview (`loadFinanceOverviewData`) | `1,010.90 ms` | `1,030.52 ms` *(profile/context `React.cache`-d)* | `—` | **Not measured** |
| Drive Permission Matrix (`loadPermissionMatrixData`) | `—` *(previously +11 overview queries per filter)* | **`488.08 ms`** | `—` | **Not measured** |
| Business Analytics Executive (`queryExecutiveDashboardBundle`) | `1,188.01 ms` | **`965.27 ms`** | `—` | **Not measured** |
| Passwords Core Query (`vaultAccount`+`Member`+`Item`) | `—` | **`171.18 ms`** *(+ parallel WebCrypto)* | `—` | **Not measured** |
| Login (`auth:login`), My Day, Task CRUD | `—` | `—` *(covered by unit tests; inline retryable writes added)* | `28,079.5 ms` / `6,343.7 ms` / `1,084.8 ms` | **Not measured** |

---

## 3. Infrastructure, Durability & Production Verification Status

### Audit Logs & Notification Retry Review (Latency & Pool Safety)
- **Silent-loss gap identified & removed:** Deferring audit logs and notifications via Next.js `after()` (`waitUntil`) risks silent data loss after HTTP 200 and post-response `P2024` contention on `connection_limit=1`.
- **Latency & pool-pressure review fixes:**
  1. Excluded `P2024` / `"too many connections"` from synchronous retry in [lib/server-after.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/server-after.ts) so a 20s pool wait never multiplies into 60s of request blocking.
  2. Restricted `runWithDbRetry` to leaf single-record writes (`maxAttempts: 2`, `25ms` delay on `P1001`/`P1017`/`ECONNRESET`/`EPIPE`) instead of retrying multi-op `Promise.all` blocks, eliminating nested retries and duplicate `AuditLog` writes.
  3. Overlapped `AUTH_LOGIN` auditing into `login.service.ts`'s parallel `Promise.all` wave (`[loadAuthScopeRelations, createSessionToken, clearLoginThrottle, recordAuditLog]`) so login incurs no extra sequential write wait on non-admin paths.

### Latest Local Verification Results (Re-Run After All Final Code Edits)
- `npx prisma validate`: **Passed**
- `npx tsc --noEmit`: **Passed** (`0` errors)
- `npm run lint`: **Passed** (`0` errors, `0` warnings)
- `npx tsx --test lib/__tests__/*.test.ts features/*/__tests__/*.test.ts`: **265 / 265 passed** across **12 suites** (`0` failures, `0` skipped)
- `npm run build` (`next build` via Turbopack): **Passed** (`94/94` routes built cleanly)

### Vercel Preview Deployment & Connection-Limit (`P2024` / `prisma_migration`) Status
- **Production performance remains UNVERIFIED live:** `vercel` CLI is absent locally, uncommitted changes require approval to push/deploy, and Chrome DevTools remote debugging was inactive (`DevToolsActivePort` missing).
- **Connection-limit assessment (`P2024` & `FATAL: too many connections for role "prisma_migration"`):** App-side query consolidation, `prefetch={false}`, targeted refresh removal, and non-blocking retry guardrails reduce concurrent pool pressure; however, [lib/prisma.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/prisma.ts) uses Vercel's `DATABASE_URL` directly, so connection-limit errors cannot be declared resolved until tested on Vercel against an appropriately pooled connection string.

---

## 4. Transactional Outbox Pattern Evaluation

- **Recommendation for in-DB `Notification` & `AuditLog` writes: Do NOT adopt a separate `Outbox` table.**
  - Both `Notification` and `AuditLog` live in the **same PostgreSQL database** as `Task`, `Project`, and `User`.
  - Adding an `Outbox` table for same-DB records would require a schema migration, perform `2x` DB writes (`Outbox` insert + poller drain → `Notification`/`AuditLog`), introduce cron polling DB connection pressure (`P2024` risk on `connection_limit=1`), and break immediate read-your-own-writes visibility in `Notifications` and `/dashboard/audit-logs`.
  - For true zero-extra-RTT in-DB durability without polling overhead, critical mutations (`createTask`, `createProject`, `createRole`) can incrementally consolidate `notification` + `auditLog` writes directly into the primary Prisma `$transaction` / nested write when touched next.
- **Recommendation for external side effects: Adopt Transactional Outbox later (requires schema/cron approval).**
  - Outbox IS ideal for external delivery paths that cannot join PostgreSQL ACID commits (e.g., outbound email/WhatsApp reminders in `finance-reminders`, `scheduled-report-delivery`, or external SIEM log forwarding) drained in bounded batches by `/api/cron/*`.

---

## 5. Pre-Production Deployment & Live Verification Checklist

> **Rule:** Do NOT modify Vercel infrastructure, push to `main`, or alter environment variables without explicit approval.

### Phase A — Approve & Deploy to Vercel Preview (Never `--prod` First)
1. Review local diff (`git status` / `git diff`) and approve committing changes onto a preview branch (e.g., `perf/prod-readiness-verify`) or authenticating Vercel CLI (`vercel login`).
2. Push branch (`git push -u origin perf/prod-readiness-verify`) or run `vercel deploy` (Preview target only) to build on Vercel (`bom1`).
3. **Database Env Check (Only if explicitly approved before/after Preview):** Verify Vercel `DATABASE_URL` uses a region-local pooled non-migration role (`?sslmode=require&pgbouncer=true&connection_limit=5&pool_timeout=30`) while reserving direct TCP for `DIRECT_URL`/migrations only — avoiding `"prisma_migration"` role caps and `connection_limit=1` contention.

### Phase B — Live Functional & Performance Verification on Vercel Preview
Open Chrome DevTools (`Network` + `Console`) alongside the Vercel Preview **Runtime Logs** view (`bom1`) and test each flow sequentially while checking `[perf:slow:*]` and error logs:

1. **Login (`/login`):**
   - Load `/login` cold and warm; verify zero `"Database connection required"` / `"prisma_migration"` banner appears.
   - Sign in with a real workspace account; verify redirect to `/dashboard` happens once cleanly, `auth:login` completes promptly in Vercel Runtime Logs, and `AUTH_LOGIN` appears in Audit Logs.
2. **Page Refresh (`Cmd+R` on `/dashboard`, `/dashboard/my-tasks`, `/dashboard/tasks`, `/finance`, `/hr`, `/analytics`):**
   - Reload each page after auth; verify `auth:loadUserById` and `workspace:loadBundle` durations in Runtime Logs and confirm zero `P2024` / connection-pool timeouts.
3. **Navigation (Sidebar & Top Tabs):**
   - Navigate across `/dashboard` → `/dashboard/my-tasks` → `/dashboard/tasks` → `/dashboard/projects` → `/dashboard/team` → `/analytics` → `/hr` → `/finance`.
   - Verify no `<Link>` prefetch storms fire duplicate RSC/DB bursts in DevTools Network tab.
4. **Dashboard Loading:**
   - Open `/dashboard`, `/analytics`, `/hr`, `/finance`, and `/admin/drive-management`; inspect Runtime Logs for `workspace:loadBundle`, `ba:executiveDashboard`, `hr:overview`, `finance:overview`, `drive:overview` and compare warm vs cold timings against the 800 ms telemetry threshold.
5. **CRUD & Notification/Audit Read-Your-Own-Writes Verification:**
   - **Tasks:** Create a test task (assigned to another teammate), change status, edit a field, add a comment/reply, upload an attachment, then delete the test task (`TaskDetailsDrawer`, `MyDayPlannerClient`). Confirm immediate UI state updates without full workspace reloads, and verify notifications + `TASK_*` audit rows exist immediately in `/dashboard/audit-logs`.
   - **Projects / Roles / Team:** Update a project status or description and verify targeted state update + audit entry; confirm zero silent failures in Runtime Logs.
6. **Confirm Error-Free Log Window:**
   - Filter Vercel Runtime Logs for `P2024`, `Timed out fetching a new connection`, `too many connections`, `prisma:error`, and `[postWrite:`/`[AuditLog]` over a 10–15 minute test window before promoting Preview to Production.
