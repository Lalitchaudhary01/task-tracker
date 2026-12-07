# ARTHOVISTA — Production Performance Optimization Report

**Date:** 2026-12-07
**Architecture Preserved:** `Server Actions → Services → Repositories → PostgreSQL` (Pure Next.js + Prisma, zero Redis/Upstash/Accelerate, full auth/RBAC/workspace isolation & audit integrity retained)

---

## 1. Summary of Implemented Optimizations

### 1.1 Auth & Bootstrap Consolidation (`lib/rbac.ts`, `lib/bootstrap.ts`, `features/auth/services/*`)
- **Single-Query Auth Hydration (`loadAuthUserById` in `lib/rbac.ts`):**
  - Replaced the 2-step / 6-query flow (sequential `prisma.user.findUnique` + 5 parallel `loadAuthScopeRelations` queries) with **1 single consolidated PostgreSQL `$queryRaw` query** returning the user record, `Role`, `Department`, `Permission` keys, and all 5 RBAC scope arrays in **1 round-trip on 1 pool connection**.
  - Added per-`userId` in-flight promise deduplication (`__arthovistaAuthInFlight`) to coalesce simultaneous auth lookups inside the same Node.js worker.
  - Preserved `hydrateAuthUserFromDbRow` and real-time `tokenVersion` / `status` / `deletedAt` revocation validation inside `getAuthenticatedUser`.
- **Single-Query Scope Loader (`loadAuthScopeRelations` in `lib/rbac.ts`):**
  - Consolidated the 5 separate Prisma scope queries (`ProjectMember`, `Project`, `Task`, `User.teamLeadId`, `User.managerId`) into **1 single `$queryRaw` query** for non-admin users (returning empty sets immediately with 0 queries for admins).
- **Single-Query Catalog Bootstrap Verification (`ensureSystemCatalog` in `lib/bootstrap.ts`):**
  - Consolidated 4 parallel count/find queries (`department.count`, `permission.count`, `role.count`, `workspaceSettings.findUnique`) into **1 single `$queryRaw` check** using 1 pool connection on cold lambdas.
- **Login Write-Path Streamlining (`loginWithCredentialsService` in `features/auth/services/login.service.ts`):**
  - Parallelized single-query scope loading with session token signing and throttle reset, and moved `recordAuditLog('AUTH_LOGIN')` onto safe post-response execution (`runAfterResponseSafely` in `lib/server-after.ts`) so login returns cleanly without awaiting audit log insertion sequentially.

### 1.2 Workspace Bundle & Navigation Prefetch Optimization (`lib/workspace-loader.ts`, `components/layout/*`, `features/providers/*`, `features/tasks/*`)
- **Metadata Query Consolidation (`loadWorkspaceCatalogAndMeta` in `lib/workspace-loader.ts`):**
  - Consolidated 6 catalog/config queries (`departments`, `teams`, `roles`, `permissionsCatalog`, `workspaceSettings`, `financeModuleAccess`) into **1 single PostgreSQL `$queryRaw` query** wrapped in `React.cache`, while preserving existing individual `React.cache` exports for callers.
  - Reduced `loadWorkspaceBundleForUser` total database queries from **12 queries (with deep nested subqueries)** down to **7 lightweight queries** (`meta`, `projects`, `slim tasks`, `users`, `notifications`, `notes`, `recentActivityLogs`).
- **Slim Task Serialization + On-Demand Detail Hydration (`lib/serializers.ts`, `types/index.ts`, `features/providers/components/WorkspaceProvider.tsx`):**
  - Added `serializeSlimTask` in `loadWorkspaceBundleForUser`, fetching task rows with `_count` (`attachments`, `comments`, `history`) instead of joining multi-level `comments -> author -> role` and `replies -> author -> role` across every dashboard page transition.
  - Added deduplicated `ensureTaskDetailsLoaded(taskId)` in `WorkspaceProvider.tsx`, triggered automatically when opening `TaskDetailsDrawer`, expanding `TaskInlineComments`, or editing via `openEditTaskModal`, fetching full task relations via `getTaskByIdAction` only for tasks that actually have unhydrated nested items (`detailsLoaded === false`).
  - Updated comment count badges in `TaskListRow.tsx` and `TaskKanbanBoard.tsx` to read `task.commentCount ?? task.comments.length`.
- **Prefetch Storm Elimination:**
  - Added `prefetch={false}` to `<Link>` navigation items in `components/layout/Sidebar.tsx` and `components/layout/Header.tsx` to prevent Next.js viewport prefetch bursts from hitting `DashboardWorkspaceGuard` + PostgreSQL concurrently for ~18 routes on every page visit.
  - Removed eager `router.prefetch(nextPath)` on `/login` mount in `features/auth/components/LoginClient.tsx`.

### 1.3 Task Creation Pipeline Optimization (`features/tasks/`)
- **Bounded Code Seed Lookup (`findTaskCodeSeedForProject` in `features/tasks/repositories/task.repository.ts`):**
  - Replaced unbounded full-project task code scans (`findTaskCodesForProject`) during task creation with a single bounded SQL query returning `{ totalCount, recentCodes }` (latest 50 codes).
- **Redundant Self-Assignee Lookup Removal (`prepareProjectAndAssigneeForCreate` in `features/tasks/services/task-validation.service.ts`):**
  - Skipped the extra `findAssignableUserInWorkspace` DB query when `assigneeId === user.id`, because `requireAuth()` already verified that the authenticated user is `ACTIVE` and non-deleted.
- **Slim Create Return Projection (`TASK_CREATE_RETURN_INCLUDE`):**
  - Removed unnecessary nested `comments` and `replies` queries on newly created tasks (`comments: []` returned directly).
- **Reliable Post-Response Notification & Audit (`lib/server-after.ts`, `features/tasks/services/task.service.ts`):**
  - Executed `prisma.notification.create` and `recordAuditLog('TASK_CREATED')` inside `runAfterResponseSafely` (backed by Next.js `after()` / Vercel `waitUntil` in requests, and `await` fallback outside request lifecycle such as unit tests).

### 1.4 Privacy-Safe Structured Telemetry (`lib/perf.ts`)
- Extended `PerfSample` and `recordPerfMetric` / `measurePerf` with `PerfBreakdown`: `requestId`, `route`, `dbConnectionDurationMs`, `queryDurationMs`, `queryCount`, `authVerificationDurationMs`, `rbacDurationMs`, `serializationDurationMs`, `cacheHit`.
- Slow action/query logs now emit compact diagnostic metrics (`queries=...`, `queryMs=...`, `jwtMs=...`, `rbacMs=...`, `serMs=...`, `cacheHit=...`) without logging tokens, passwords, cookies, or PII.

---

## 2. Measured Results (Local macOS → Remote `db.prisma.io:5432`)

**Important Distinction:** The timings below are direct live measurements against `db.prisma.io:5432` from local macOS (cold TLS handshake measured at `977.75 ms` – `1,036.37 ms`; warm `SELECT 1` RTT measured at `80–155 ms`). Production timings in Vercel (`bom1`) will depend additionally on Vercel-to-DB network RTT and pooler configuration (see Section 3).

| Operation | Before (Queries / Measured Time) | After (Queries / Measured Time) | Improvement |
|---|---:|---:|---:|
| `auth:loadUserById` (non-admin, cache miss) | 6 queries across 2 phases / **`1,906.97 ms`** | 1 SQL query / **`177.06 ms`** | **-90.7% (10.8x faster)** |
| `auth:loadUserById` (admin, cache miss) | 1 deep nested query / **`1,043.40 ms`** | 1 SQL query / **`95.08 ms`** | **-90.9% (11.0x faster)** |
| `loadAuthScopeRelations` (non-admin) | 5 parallel queries / **`902.81 ms`** | 1 SQL query / **`241.44 ms`** | **-73.3% (3.7x faster)** |
| `ensureSystemCatalog` check | 4 parallel queries / **`703.12 ms`** (un-warmed) | 1 SQL query / **`180.78 ms`** | **-74.3% (3.9x faster)** |
| `workspace:loadBundle` (admin) | 12 queries (nested tasks) / **`1,479.33 ms`** (warm `#2`: `1,044.32 ms`) | 7 light queries (slim tasks) / **`1,525.43 ms`** (cold pool fill, warm `#2`: **`835.55 ms`**) | **~5x fewer task subqueries; prefetch storms eliminated** |
| `tasks` query alone (6 tasks, 0 comments) | `TASK_DTO_INCLUDE` / **`1,464.78 ms`** | Slim select + `_count` / **`440.46 ms`** (isolated baseline) | **-69.9% (3.3x faster)** |

---

## 3. Infrastructure Gaps & Remaining Production Recommendations

Code optimizations dramatically reduce per-request query count, TLS connection fan-out, and prefetch concurrency, **but cannot remove physical cross-region network latency or strict direct-TCP connection limits on `db.prisma.io`**:

1. **Co-Locate PostgreSQL with Vercel Deployment Region (`bom1`):**
   - Vercel Runtime Logs confirm deployments run in **Mumbai (`bom1`)**. Hosting PostgreSQL in a nearby region (**Mumbai `ap-south-1` / Singapore `ap-southeast-1`**) cuts per-query RTT from cross-continent (~200–350 ms) down to ~5–35 ms.
2. **Use a Connection Pooler Endpoint (`-pooler` PgBouncer) on Vercel:**
   - Replace the direct `db.prisma.io:5432` URL (which enforces strict `"prisma_migration"` session caps and ~1 s TLS handshakes) in Vercel Production Environment Variables with a pooled PgBouncer endpoint (`?sslmode=require&pgbouncer=true&connection_limit=5&pool_timeout=30`), keeping the direct URL only for Prisma schema pushes/migrations.
3. **Verify Production After Re-Deploying:**
   - Re-check Vercel Runtime Logs (`[perf:slow:*]`) after deploying these changes: any remaining slow entries will print exact `queries=...`, `queryMs=...`, and `serMs=...` attribution directly in logs.

---

## 4. Verification Status

- `npx prisma validate`: **Passed**
- `npx tsc --noEmit`: **Passed** (0 errors)
- `npm run lint`: **Passed** (0 errors, 1 pre-existing unused `_timestamp` warning in `features/tasks/repositories/task.repository.ts`)
- Full unit/integration test suite (`npx tsx --test` across all 44 `.test.ts` files): **262 / 262 passed** (0 failures, 0 skipped)
- `npm run build` (`next build`): **Passed** (94/94 static/partial routes generated)
