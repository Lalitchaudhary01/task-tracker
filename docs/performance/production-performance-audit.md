# ARTHOVISTA — Production Website Performance Audit

**Audit Date:** 2026-12-07
**Environment Audited:** Next.js 16.4.6 (App Router + Turbopack) · React 19.3.0 · Prisma 6.19.3 · PostgreSQL · Vercel (`bom1` Mumbai)

---

## 1. Executive Summary

Vercel Runtime Logs for the deployed application captured severe latency regressions on core auth, workspace initialization, and task write paths:

| Operation | Observed Production Duration (Vercel Logs) | Configured Slow Threshold |
|---|---:|---:|
| `auth:login` | `28,079.5 ms` | `800 ms` |
| `auth:loadUserById` | `19,945.8 ms`, `13,461.9 ms`, `12,112.7 ms`, `10,797 ms`, `9,449 ms` | `800 ms` |
| `workspace:loadBundle` | `16,102 ms`, `15,098.9 ms`, `9,087.3 ms` | `800 ms` |
| `auth:getStatus` | `12,419.3 ms`, `8,424.8 ms`, `2,703.6 ms`, `2,224.7 ms` | `800 ms` |
| `tasks:create` | `6,343.7 ms` | `800 ms` |
| `tasks:myDaySummary` | `1,084.8 ms` | `800 ms` |

Also observed in Vercel Runtime Errors:
- `FATAL: too many connections for role "prisma_migration"`
- `PrismaClientKnownRequestError`: `Timed out fetching a new connection from the connection pool. (Current connection pool timeout: 20, connection limit: 1)` on `prisma.task.findMany()`, `prisma.permission.findMany()`, `prisma.role.findMany()`, `prisma.team.findMany()`, `prisma.department.findMany()`, `prisma.notification.findMany()`, and `prisma.user.findMany()`.

Crucially, live row-count inspection of the production database (`db.prisma.io:5432`) showed tiny dataset sizes (**4 users, 4 projects, 6 tasks, 0 comments, 17 notifications, 0 notes, 136 audit logs**). Therefore, the 6–28 second latencies were **not** caused by large table scans. Instead, they resulted from a **four-layer compounding bottleneck**:

1. **Database Connectivity, Geography & Pool Saturation (`db.prisma.io:5432` vs Vercel `bom1`)**
2. **Next.js App Router Navigation Prefetch Storms (`Sidebar.tsx` + `LoginClient.tsx` + `DashboardWorkspaceGuard`)**
3. **Sequential & Multi-Connection Fan-Out in Auth (`loadAuthUserById`, `loadAuthScopeRelations`, `ensureSystemCatalog`, `loginWithCredentialsService`)**
4. **Heavy Multi-Level Relation Hydration & Over-Eager Queries (`loadWorkspaceBundleForUser`, `createTaskService`)**

---

## 2. Database & Network Latency Findings (Measured)

Note: The measurements below were collected by running read-only timing probes from local macOS directly against the configured `.env` PostgreSQL database (`db.prisma.io:5432`, SSL enabled). Production Vercel serverless functions run in `bom1` (Mumbai, India) over direct TCP/TLS to `db.prisma.io`, adding cross-region RTT and cold-start TLS costs.

- **Cold DB connection establishment (`SELECT 1 #1`):** `994.3 ms` – `1,036.37 ms` (~1.0 s for DNS + TCP + TLS + Prisma Postgres endpoint auth).
- **Warm single-query RTT (`SELECT 1 #2..#5`):** `79.54 ms` – `155.72 ms` (~90 ms avg from local machine; higher from `bom1` Mumbai if `db.prisma.io` terminates in US/EU).
- **Parallel pool connection fan-out penalty:** Running 4 trivial counts in `Promise.all` (`ensureSystemCatalog`) took **`703.12 ms`** when pool connections were un-warmed (`178.97 ms` on existing connection #1, vs `702–703 ms` on connections #2–#4 opening parallel TLS handshakes).
- **Root Pool Contention:**
  - When `connection_limit=1` is set on serverless Lambdas, `Promise.all` batches of 5–12 Prisma queries serialize sequentially behind 1 connection (`N * RTT`), while concurrent prefetches queue up to the 20s pool timeout (`P2024`).
  - Raising `connection_limit` too high exhausts the `"prisma_migration"` role connection cap across concurrent Vercel function instances (`FATAL: too many connections for role "prisma_migration"`).

---

## 3. Operation-by-Operation Execution Trace (Before Optimization)

### 3.1 `auth:loadUserById` (`lib/rbac.ts`)
- **Entry points:** `getAuthenticatedUser()` (called by `app/dashboard/layout.tsx`, `app/page.tsx`, `getAuthStatusService()`, and Server Actions via `requireAuth()`).
- **Previous execution path:**
  1. Sequential Query 1: `prisma.user.findUnique` (`AUTH_USER_SELECT`: joining `role`, nested `rolePermissions -> permission`, and `department`) — measured **`607.52 ms`** (non-admin) to **`1,063.36 ms`** (admin) live.
  2. Sequential Batch 2 (non-admin only): `loadAuthScopeRelations(userId, isAdmin)` waited for Query 1 to finish, then launched **5 parallel Prisma queries** (`projectMember.findMany`, `project.findMany`, `task.findMany distinct`, `user.findMany teamLead`, `user.findMany manager`) — measured **`902.81 ms`** (`270 ms` + four `~882–902 ms` queries opening additional TLS connections).
  3. **Warm cache overhead:** Even within the 4s `AUTH_CACHE_TTL_MS`, `getAuthenticatedUser()` ran a synchronous `prisma.user.findUnique({ select: { status, deletedAt, tokenVersion } })` check per request.
- **Measured Baseline Total (`loadAuthUserById` non-admin):** **`1,906.97 ms`** (6 queries, 2 sequential phases, 5 pool connections).
- **Production Multiplier:** Concurrent prefetches queued behind the pool produced stacked completions at `9,449 ms` → `10,797 ms` → `12,112.7 ms` → `13,461.9 ms` → `19,945.8 ms`.

### 3.2 `auth:getStatus` (`features/auth/services/auth-session.service.ts`)
- **Entry points:** `app/login/page.tsx` (`getAuthStatusAction()`) and client mount fallback.
- **Previous execution path:**
  1. `Promise.all([ensureSystemCatalog(), getAuthenticatedUser()])` — on cold lambda start, `ensureSystemCatalog()` fired 4 parallel queries (`department.count`, `permission.count`, `role.count`, `workspaceSettings.findUnique` = `703.12 ms` un-warmed), competing for connections with `getAuthenticatedUser()`.
  2. When unauthenticated, ran sequential `hasAnyWorkspaceUsers()` (`prisma.user.findFirst`).

### 3.3 `auth:login` (`features/auth/services/login.service.ts`)
- **Previous execution path:**
  1. Sequential `findUserForLoginByEmail` (user + role + permissions + department + passwordHash).
  2. `verifyPasswordConstantTime` (`scrypt`).
  3. Sequential `Promise.all([loadAuthScopeRelations (5 queries!), createSessionToken, clearLoginThrottle])`.
  4. Sequential `await recordAuditLog(...)` (`prisma.auditLog.create`).
- **Impact:** 4 sequential steps totaling up to 7+ DB queries on non-admin sign-in (`28,079.5 ms` observed in production logs during pool saturation).

### 3.4 `workspace:loadBundle` (`lib/workspace-loader.ts`)
- **Entry points:** `DashboardWorkspaceGuard` in `app/dashboard/layout.tsx` (runs on **every** `/dashboard/*` SSR request & RSC navigation/prefetch) and `getWorkspaceDataAction()`.
- **Previous execution path:**
  - Ran **12 queries** across two 6-query `Promise.all` batches (`allProjects`, `allTasks`, `allUsers`, `departments`, `teams`, `roles`, `permissionsCatalog`, `notifications`, `notes`, `workspaceSettings`, `recentActivityLogs`, `financeModuleAccess`).
  - `allTasks` used `include` across `attachments`, `comments -> author -> role`, `comments -> replies -> author -> role`, and `history`. Even with just 6 tasks and 0 comments, **`allTasks` alone took `1,464.78 ms`** vs **`440.46 ms`** for a flat slim projection (**3.3x slower** due to nested relation subqueries).
  - Concurrent RSC prefetches from `Sidebar.tsx` (`<Link>` without `prefetch={false}` for ~18 routes, e.g., `/dashboard/my-documents` firing in Vercel logs during `/dashboard/my-tasks` interaction) and `LoginClient.tsx:71` (`router.prefetch(nextPath)`) triggered redundant full `DashboardWorkspaceGuard` renders.

### 3.5 `tasks:create` (`features/tasks/services/task.service.ts`)
- **Previous execution path:**
  1. `requireAuth()` → `getAuthenticatedUser()`.
  2. `prepareProjectAndAssigneeForCreate` (`features/tasks/services/task-validation.service.ts`): called `findTaskCodesForProject(projectId)` fetching every historical task `code` row in the project, plus `findProjectForTaskAccess` and `findAssignableUserInWorkspace` (even when self-assigning to `user.id`, who was already verified active in `requireAuth()`).
  3. `createTaskWithRelations`: executed `prisma.task.create` with full `TASK_DTO_INCLUDE`, causing Prisma to query empty `comments`, `replies`, `author`, and `role` relations for a brand-new task.
  4. Sequential `await Promise.all([notification.create, recordAuditLog])` blocking the Server Action response for an extra DB write RTT.

### 3.6 Observability Gaps (`lib/perf.ts`)
- `lib/perf.ts` logged only total `durationMs`, `operation`, `category`, and `ok`. It lacked `queryCount`, `queryDurationMs`, `authVerificationDurationMs`, `rbacDurationMs`, `serializationDurationMs`, and `cacheHit`, making it impossible to separate DB latency vs serialization vs auth overhead in Vercel logs.
