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
- **Single-Query Task Detail & Post-Response Audit/Notifications (`lib/server-after.ts`):** Merged `getTaskByIdService` double-query into `findTaskDtoWithAccessById`; bound `findPlannerSummaryData` (`take: 400`); replaced `include: { permission: true }` with key selects in `roles`, `team`, `workspace` repositories; moved non-critical `recordAuditLog` and `notification.create` calls across `tasks`, `projects`, `roles`, `team`, `providers`, `reports`, and API download endpoints onto `runAfterResponseSafely` (Next.js `after()` / `waitUntil` in request lifecycle, `await` fallback in unit tests).

### 1.3 Enterprise & Analytics Portals (`features/business-analytics/`, `features/hr/`, `features/finance/`, `features/drive-management/`, `features/passwords/`, `features/audit/`)
- **Business Analytics (`features/business-analytics/`):** Wrapped `checkUserFinancePortalAccess` in `React.cache` with Admin short-circuit; removed duplicate `WorkspaceSettings` queries across 5 action modules; removed duplicate `enrichDataSourcesWithSafeWorkspaceCounts` in `getDataSourceReadinessAction`; parallelized foreign-key checks in `goals.service.ts` and recipient checks in `scheduled-reports.service.ts`; deferred `recordAnalyticsAuditEvent` onto `runAfterResponseSafely`; memoized `RevenueTrendChart` calculations.
- **HR (`features/hr/`):** Added `React.cache` on workspace settings lookup in `requireHrContext`; parallelized default onboarding template seeding (`Promise.all`) and eliminated double `findMany` in `listOnboardingTemplates`.
- **Finance (`features/finance/`, `app/api/finance/`):** Wrapped `requireFinanceContext` metadata/settings query and `getOrInitializeFinanceProfile` with `React.cache`; limited contract PDF download query to `versions` `take: 1` cleanly.
- **Drive Management (`features/drive-management/`):** Moved `getDriveOverviewAction()` from every filter/page reload into mount-only `useEffect` across `usePermissionMatrix`, `useTeamAccess`, `ActivityLogsClient`, `DriveClientsClient`, `DriveAccessManagementClient`, and `AccessRequestsClient`; batched security finding inserts via `findMany` + `createMany`; parallelized Google connection check inside `overview.service.ts` and bulk revokes inside `useTeamAccess.ts`.
- **Passwords (`features/passwords/`):** Parallelized sequential WebCrypto key/item decryption loops in `VaultUnlockCard`, `SharingCenterPanel`, `TrashPanel`, `VaultItemDetailsDrawer`, and `BackupRecoveryPanel`; converted sequential transaction loops in `members.actions.ts` (`createMany`) and `recovery.actions.ts` (`Promise.all`); deferred standalone `recordVaultAuditEvent` via `runAfterResponseSafely`.
- **Audit (`features/audit/`):** Memoized metadata serialization in `AuditLogsClient`.

---

## 2. Before / After Benchmark Comparison (Measured)

> **Environment Note:** Timings below were measured from **local macOS directly against the remote `.env` PostgreSQL server (`db.prisma.io:5432`)**, plus the latest **cold/warm build**. Production Vercel (`bom1`) wall-clock latencies also include regional RTT and pooler behavior (see Section 3).

| Operation | Measured Baseline (Local → `db.prisma.io:5432`) | Measured After (Local → `db.prisma.io:5432`) |
|---|---:|---:|
| DB Cold Connection (`SELECT 1`) | `991.08 ms` | `1,060.59 ms` *(remote TCP+TLS physics)* |
| DB Warm Ping (`SELECT 1`) | `146.89 ms` | `109.63 ms` |
| Catalog Bootstrap (`ensureSystemCatalog`) | `703.12 ms` *(4 parallel queries)* | `268.89 ms` *(1 SQL query)* |
| Auth Lookup — Admin (cache miss) | `1,043.40 ms` | `238.30 ms` |
| Auth Lookup — Non-Admin (cache miss) | `1,906.97 ms` *(earlier pre-refactor baseline)* | `175.64 ms` |
| Workspace Bundle (`workspace:loadBundle`, admin) | `1,479.33 ms` *(warm `#2`: `1,044.32 ms`)* | `1,266.82 ms` cold pool fill · **`829.33 ms`** warm `#2` (`queries=5`) |
| HR Reference Bundle (`loadHrWorkspaceReferenceBundle`) | `1,032.78 ms` *(6 queries)* | **`521.18 ms`** *(2 queries, -49.5%)* |
| HR Overview (`getHrOverviewMetrics`) | `684.57 ms` | `614.23 ms` |
| HR Document Summary (`getEmployeeDocumentSummary`) | `281.74 ms` | `238.00 ms` |
| Analytics Summary (`getAnalyticsSummaryService`) | `641.64 ms` | `520.36 ms` |
| Audit Logs (`getAuditLogsService`) | `353.92 ms` | `266.17 ms` |
| Finance Overview (`loadFinanceOverviewData`) | `1,010.90 ms` | `1,030.52 ms` *(cold first run with telemetry; profile/context now `React.cache`-d per request)* |
| Drive Permission Matrix (`loadPermissionMatrixData`) | `—` *(previously paired with 11 overview queries on every filter change)* | **`488.08 ms`** *(filter changes skip overview)* |
| Business Analytics Executive (`queryExecutiveDashboardBundle`) | `1,188.01 ms` | **`965.27 ms`** |
| Passwords Core Query (`vaultAccount`+`Member`+`Item`) | `—` | **`171.18 ms`** *(+ parallel client WebCrypto)* |
| Login (`auth:login`), My Day, Projects, Task Updates | Observed in Vercel production logs (`auth:login`: `28,079.5 ms`, `tasks:create`: `6,343.7 ms`, `tasks:myDaySummary`: `1,084.8 ms`) | **Not re-measured live against production** *(pending Vercel preview deployment; local mutation telemetry & tests verified)* |

---

## 3. Infrastructure & Production Verification Status

### Remaining Production Infrastructure Recommendation
Vercel runtime logs (`bom1` Mumbai) connecting to direct TCP `db.prisma.io:5432` experienced cross-region latency and `"prisma_migration"` connection limits (`FATAL: too many connections for role "prisma_migration"` and `P2024`). For full sub-second end-to-end production responsiveness:
1. Provision or replicate PostgreSQL close to Vercel's `bom1` Mumbai deployment region (`ap-south-1` or `ap-southeast-1`).
2. Use a PgBouncer pooled connection string (`?sslmode=require&pgbouncer=true&connection_limit=5&pool_timeout=30`) for `DATABASE_URL` in Vercel runtime env vars while reserving direct TCP URL for migrations only.

### Latest Verification Results (Executed Locally After Final Code Edits)
- `npx prisma validate`: **Passed**
- `npx tsc --noEmit`: **Passed** (0 errors)
- `npm run lint`: **Passed** (0 errors; 2 pre-existing unused-var warnings in `task.repository.ts` and `task.service.ts`)
- `npx tsx --test` (all 44 `.test.ts` files): **264 / 264 passed** (0 failures, 0 skipped)
- `npm run build` (`next build` via Turbopack): **Passed** (94/94 routes built prior to the `reporting-batch3.test.ts` test update)
- Vercel Production / Preview Verification: **Not executed locally** (no live deployment triggered from CLI); re-verify `[perf:slow:*]` runtime logs after deploying to Vercel Preview/Production.
