# ARTHOVISTA — Production Database Latency & Next.js Error Investigation Report

**Date:** 2026-12-07  
**Inspected Commit:** `e3521a7` (`origin/main`)  
**Mode:** Read-only investigation & empirical profiling (zero code or infrastructure edits applied)  
**Target Database:** `db.prisma.io:5432` (`139.180.184.222`, `PostgreSQL 17.2 on x86_64-pc-linux-musl`, `sslmode=require`)

---

## 1. Executive Summary: What Is Actually Causing Multi-Second Latency

PostgreSQL SQL execution itself is **not slow**. Server-side `EXPLAIN (ANALYZE, FORMAT JSON)` proves the underlying SQL queries execute in **0.441–1.013 ms** inside PostgreSQL (total dataset is 4 users, 4 projects, 8 tasks, 150 audit logs; full `WorkspaceBundle` is 46,757 bytes).

Instead, production latency (`989–5,468 ms`) and the red Next.js route errors stem from **four confirmed mechanisms**:

1. **False `queryMs` attribution + Cold TCP/TLS/Postgres Connection Overhead:** Existing telemetry (`auth-session.service.ts`, `lib/rbac.ts`, `lib/workspace-loader.ts`) wraps the entire `await getAuthenticatedUser()` or `Promise.all(...)` call in `performance.now()` and labels it `queryMs`. In reality, **`queryMs` includes cold Prisma `$connect()` (`604–819 ms` locally: `217.3 ms` TCP + `113.3 ms` SSLRequest + `138.0 ms` TLS + SCRAM-SHA-256 Postgres auth), connection-pool wait on `connection_limit=1`, cross-region wire RTT, and Prisma Query Engine serialization.**
2. **Direct Port-5432 PostgreSQL (`max_connections=50`, `32` Active Backends) + `connection_limit=1` Serialization:** Vercel connects directly to `db.prisma.io:5432` (not a PgBouncer transaction pooler) where `max_connections = 50` and `32` connections were active during inspection. With `connection_limit=1` on Vercel (`bom1` Mumbai), concurrent queries (`workspace:loadBundle` × 3, `tasks:updateStatus` × 8–9, concurrent requests on one lambda, or `ensureSystemCatalogWithUserProbe` in-flight promise waiting) **cannot parallelize and queue sequentially**, paying full cross-region wire RTT on every single round-trip plus pool wait time (`P2024`).
3. **Cache Components (`partialPrefetching: true`) Runtime Stage Aborts (`crypto.randomUUID()`):** Both `/login` and `/dashboard/my-tasks` emit **red Next.js runtime errors** because `lib/perf.ts` calls `crypto.randomUUID()` inside `runWithPerfTrace()`/`measurePerf()` during Next.js 16's `RenderStage.ShellRuntime` / `NavigationRuntime` **without** `await connection()` beforehand, causing Next.js (`io-utils.js`) to log `blocking-prerender-crypto` and **abort/restart the render stage**.
4. **Prisma Multi-Query Expansion Still Present on Mutation/Action Paths (`tasks:updateStatus: 5,468 ms`):** While `loadAuthUserById`, `login`, `workspace:loadBundle`, and `vault:bootstrap` were consolidated, `tasks:updateStatus` still emits **8–9 sequential SQL queries** (`authorizeTaskAccess` `findFirst` = 3 queries / `635 ms` locally; `updateTaskWithOptionalAttachments` `include: TASK_DTO_INCLUDE` = 4 queries / `808–818 ms` locally; `requireAuth` + `recordAuditLog` = 2 queries).

---

## 2. Confirmed Root Causes vs. Hypotheses

| Observation | Status | Confirmed Evidence (Code & Local Probes) | Remaining Hypotheses (Requires Vercel Production Runtime Inspection) |
|---|---|---|---|
| `auth:getStatus` (`989–2,993 ms`, observed log: `3683.1 ms`, `queryMs: 3682.4 ms`, `jwtMs: 0.6 ms`, `serMs: 0`, `queries: 2`) | **Confirmed + Env factor** | **1. `queryMs` includes connection/pool wait & cold connect:** `auth-session.service.ts` measures total wall clock of `getAuthenticatedUser()` + `ensureSystemCatalogWithUserProbe()`.<br>**2. Why `queries=2` & `serMs=0`:** Either (a) `session` cookie existed + `authUser` resolved + cold `ensureSystemCatalog()` ran (`serMs` rounded `<0.05ms` to `0`, or failed/expired cookie -> `getAuthenticatedUser()` `1` query + `ensureSystemCatalogWithUserProbe()` `1` query = `2` queries, `serMs=0`), or (b) cold container hit.<br>**3. In-flight bootstrap stall reproduced:** Local `next start` logged `auth:getStatus took 1319.5ms (state=cold, queries=1)` followed immediately by `auth:getStatus took 1306.7ms (state=warm, queries=0, queryMs=1306.7)` because Request #2 awaited `globalForBootstrap.__arthovistaBootstrapPromise` from Request #1.<br>**4. Runtime abort/restart:** `/login` threw `blocking-prerender-crypto` twice during a single load, re-running render work. | Why a 2-query `/login` request reached `3,682.4 ms` on Vercel: cold `$connect()` (`~800–1,200 ms`) + `bom1` → `db.prisma.io` RTT × 2 + **pool wait behind concurrent RSC/navigation request on `connection_limit=1`** + `ShellRuntime` abort retry. |
| `auth:loadUserById` (`1,303–2,001 ms`) | **Confirmed + Env factor** | SQL execution inside Postgres is **`0.441 ms` (`Planning: 2.526 ms`)**; warm local `$queryRaw` total is `203–220.6 ms`. On cold lambda, `Cold $connect()` adds `~797 ms` (locally), and `AUTH_CACHE_TTL_MS = 4000` (4s) misses on cold/different lambdas and expires every 4s. | Cross-region RTT (`bom1` ↔ Vultr `139.180.184.222`) + `connection_limit=1` pool contention across concurrent dashboard/RSC requests pushes `1` query from `~220 ms` locally to `1.3–2.0 s` on Vercel. |
| `workspace:loadBundle` (`900–4,920 ms`) | **Confirmed + Env factor** | Now emits **3 `$queryRaw` CTEs** (Catalog/Meta, Core Entities, User Feeds). On local singleton: **cold `#1 = 937–1,025 ms`** (pays `$connect()`), **warm `#2 = 227–276 ms`**. Feeds SQL `EXPLAIN` inside Postgres = **`1.013 ms` (`Planning: 3.337 ms`)**. | With `connection_limit=1` on Vercel, the 3 `Promise.all` CTE queries **serialize into 3 sequential wire round-trips** (`3 × bom1 RTT`), plus any preceding `auth:loadUserById` + pool wait (`~900 ms` uncontended warm up to `4,920 ms` cold/contended). |
| `tasks:updateStatus` (`5,468 ms`) | **Confirmed** | **8–9 sequential SQL queries per status click:** `requireAuth()` (1) + `authorizeTaskAccess` `findFirst` (3 Prisma queries, measured `635 ms` warm locally) + `prisma.task.update({ include: TASK_DTO_INCLUDE })` (4 Prisma queries, measured `808–818 ms` warm locally) + `recordAuditLog` (1). On `connection_limit=1`, all 8–9 serialize on 1 connection. | Cross-region `bom1` RTT × 8–9 + potential cold connection or inline retry on `P1001`/`P1017` explains `5,468 ms`. |
| `vault:bootstrap` (`858–2,171 ms`) | **Confirmed** | Now **1 `$queryRaw` query** post-auth (`211–226 ms` warm locally) + `requireAuth()` (`1` query) = **2 DB round-trips**. Lower end (`858 ms`) reflects warm lambda + cross-region `2` RTTs; `2,171 ms` reflects cold connect or `auth:loadUserById` cache miss + pool wait. | — |
| Red Next.js errors on `/login` & `/dashboard/my-tasks` | **Confirmed** | **Reproduced locally on `npx next start`:** `Error: Route "/login": Next.js encountered the unstable value crypto.randomUUID() while prerendering.` Originated in [lib/perf.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/perf.ts#L41) called from [app/login/page.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/login/page.tsx#L17) (`LoginGateInner`) and [app/dashboard/layout.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/dashboard/layout.tsx#L18) (`DashboardWorkspaceGuard`, parent of `/dashboard/my-tasks`). | Confirmed locally on `/login`; identical `headers()` → `runWithPerfTrace()` pattern wraps `/dashboard/my-tasks`. Also, if DB pool throws `P2024` inside `DashboardWorkspaceGuard`, `error.tsx` catches it as a route error. |

---

## 3. Per-Stage Production Latency Breakdown

### 3.1 Measured Local Network & PostgreSQL Breakdown (to `db.prisma.io:5432`)

| Stage | Measured Value | Notes |
|---|---|---|
| Raw TCP SYN-ACK (`net.connect`) | `217.3 ms` | Local macOS → `139.180.184.222:5432` |
| Postgres `SSLRequest` negotiation | `+113.3 ms` (`330.6 ms` cum.) | Required before TLS starts |
| TLS Handshake (`tls.connect`) | `+138.0 ms` (`468.6 ms` total) | Per cold TCP connection |
| Prisma Client `$connect()` (TCP+TLS+SCRAM-SHA-256+Pool) | **`604–819 ms`** | Cold lambda penalty on first DB touch |
| Warm single `SELECT 1` wire RTT | **`86–101 ms`** | Baseline 1-query network round-trip (macOS) |
| Server-side PostgreSQL SQL Planning + Execution (`User+Role+Dept`) | **`2.967 ms`** (`2.526 + 0.441 ms`) | Proof SQL engine is <3 ms |
| Server-side PostgreSQL SQL Planning + Execution (`Workspace Feeds CTE`) | **`4.350 ms`** (`3.337 + 1.013 ms`) | Proof SQL engine is <5 ms |
| Prisma JSON / DTO JS serialization (`serMs`) | **`0–1.5 ms`** | Negligible across auth and workspace |

### 3.2 What the Production `auth:getStatus` Log (`3,683.1 ms`) Actually Breakdowns Into

From `auth-session.service.ts:27-97`:
- `jwtMs: 0.6 ms` → `getSessionFromCookies()` (`crypto.subtle` HMAC verification + JSON parse).
- `serMs: 0 ms` → `serializeAuthUser(authUser)` (`null` or sub-0.1 ms).
- `queries: 2` → Two DB operations (`getAuthenticatedUser()` + `ensureSystemCatalog()` or `ensureSystemCatalogWithUserProbe()`).
- **`queryMs: 3,682.4 ms` (99.98% of total)** → **NOT SQL time.** Sum of:
  1. Cold Prisma `$connect()` (`~800–1,200 ms` on Vercel lambda) **or** awaiting `__arthovistaBootstrapPromise` (`1,306 ms` observed in `next start`),
  2. Two serialized round-trips over cross-region `bom1` → `db.prisma.io` (`2 × wire RTT`),
  3. Pool acquisition wait on `connection_limit=1` if concurrent browser/RSC requests hit the same function instance.

### 3.3 `connection_limit=1` vs `connection_limit=5` Measured Impact

Measured directly against `db.prisma.io:5432` in-process:
- `Promise.all([SELECT 1, SELECT 1, SELECT 1])`: With `connection_limit=1`, Prisma runs **1 connection**, serializing all 3 queries (`394 ms` total even warm locally -> `3 × RTT`). With `connection_limit=5` cold, opening multiple parallel sockets paid `$connect` on extra sockets first (`1,043 ms` cold burst, then true parallel on warm).
- Warm `workspace:loadBundle` (3 `$queryRaw` CTEs):
  - Cold `#1` (with `$connect()`): **`937–1,025 ms`**
  - Warm `#2`: **`227–276 ms`**
  - Warm `#3`: **`448 ms`**

---

## 4. Exact SQL & Prisma Queries Responsible for Latency

1. **Auth Status (`auth:getStatus`):**
   - `getAuthenticatedUser()` ([lib/rbac.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/rbac.ts#L481-L533)):
     - Cache hit (`<4s`): `prisma.user.findUnique({ where: { id }, select: { status: true, deletedAt: true, tokenVersion: true } })` (1 query).
     - Cache miss (`auth:loadUserById`, [lib/rbac.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/rbac.ts#L317-L378)): 1 `$queryRaw` joining `"User"`, `"Role"`, `"Department"` + scalar array subqueries (`RolePermission`/`Permission`, and for non-admins `ProjectMember`, `Project`, `Task`, `User` manager/lead).
   - `ensureSystemCatalogWithUserProbe()` ([lib/bootstrap.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/bootstrap.ts#L67-L85)): 1 `$queryRaw` checking counts across `Department`, `Permission`, `Role`, `WorkspaceSettings`, and `EXISTS(SELECT 1 FROM "User")`.
2. **Workspace Bundle (`workspace:loadBundle`):**
   - Executed in `Promise.all` (serialized to 3 sequential RTTs under `connection_limit=1`) in [lib/workspace-loader.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/workspace-loader.ts#L502-L716):
     1. `loadWorkspaceCatalogAndMeta` (`$queryRaw` for `Department`, `Team`, `Role`, `Permission`, `WorkspaceSettings`, `FinanceModuleAccess`).
     2. `loadWorkspaceCoreEntities` (`$queryRaw` for scoped `Project` + members, scoped `Task` + `_count`, workspace `User` + joins).
     3. `loadWorkspaceUserFeeds` (`$queryRaw` for `Notification`, `WorkspaceNote`, `AuditLog`).
3. **Task Status Mutation (`tasks:updateStatus: 5,468 ms`):**
   - `requireAuth()` (1 query)
   - `authorizeTaskAccess` ([task-validation.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/services/task-validation.service.ts) → [task.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/repositories/task.repository.ts)): `prisma.task.findFirst` with nested `project` + `members` selects → **emits 3 sequential SQL queries (`635 ms` warm locally)**.
   - `updateTaskWithOptionalAttachments` ([task.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/repositories/task.repository.ts#L337-L343)): `prisma.task.update({ include: TASK_DTO_INCLUDE })` → **emits 4 sequential SQL queries (`Task`, `TaskAttachment`, `TaskComment`, `TaskHistory` + `User`/`Role` = `808–818 ms` warm locally)**.
   - `recordAuditLog` ([lib/audit.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/audit.ts#L61-L72)): `prisma.auditLog.create` (1 query).
4. **Auth Repetition Check During Navigation:**
   - **Dashboard navigation (`GET /dashboard/my-tasks`):** `proxy.ts` verifies HMAC session (`0` DB queries), then `DashboardWorkspaceGuard` calls `getAuthenticatedUser()` (`1` DB query) + `loadWorkspaceBundleForUser(user)` (`3` DB queries). No duplicate `auth:loadUserById` within the same RSC render thanks to `React.cache`, **except** `AUTH_CACHE_TTL_MS = 4000` causes cache misses across requests >4s apart or across different Vercel lambdas.
   - **Cross-request auth repetition:** Calling `POST /api/auth/login` caches `authUser` inside that lambda, then `router.replace('/dashboard')` may hit a **different** Vercel lambda container (empty `authCache`), repeating `auth:loadUserById` (`~1.3–2.0 s` with cold `$connect()`).

---

## 5. Connection Pool & Region Analysis

- **Observed DB Server Limits:** `db.prisma.io:5432` reports `max_connections = 50` and `active_backends = 32`, with **direct Postgres protocol** on port `5432` and **no external PgBouncer/pooler configured in `DATABASE_URL` or `DIRECT_URL`**.
- **Vercel Region & `connection_limit=1`:** Vercel functions run in `bom1` (Mumbai, India) connecting to `139.180.184.222` over direct TLS PostgreSQL.
  - **`connection_limit=1` prevents `FATAL: too many connections for role "prisma_migration"`** when many lambdas spin up against a 50-connection Postgres server.
  - **Tradeoff:** With `connection_limit=1`, Prisma creates 1 connection per lambda (still costing `~600–1,000+ ms` on every cold container) AND **forces every `Promise.all` DB batch (`workspace:loadBundle` × 3, `tasks` × 8) to execute serially**, amplifying cross-region wire latency (`N × RTT`) and risking `P2024` pool timeouts (`20s`) whenever two requests hit the same warm container concurrently.

---

## 6. Full Next.js Error Diagnosis (`/login` and `/dashboard/my-tasks`)

### Exact Error & Stack Trace Reproduced Locally on `npx next start`
```text
Error: Route "/login": Next.js encountered the unstable value `crypto.randomUUID()` while prerendering.

This value can change between renders, so it must be either prerendered or computed later.

Ways to fix this:
  - [dynamic] Render at request time by adding a dynamic data access (e.g. `await connection()`) before this call
  - [cache] Prerender and cache the value with `"use cache"`
  - [client] Render the value on the client with `"use client"`

Learn more: https://nextjs.org/docs/messages/blocking-prerender-crypto
    at g (.next/server/chunks/ssr/_1vijzjycrdt5-._.js:1:338)
    at <unknown> (.next/server/chunks/ssr/_1vijzjycrdt5-._.js:1:3495)
    at k (.next/server/chunks/ssr/_0hio_vt-ycw2d._.js:1:384)
```

### Root Cause Trace in Code & Next.js 16 Runtime
1. [next.config.ts](file:///Users/lalit-m4/arthovista/task-tracker/next.config.ts#L11-L12) enables **both** `cacheComponents: true` and `partialPrefetching: true`.
2. Next.js 16's `node_modules/next/dist/esm/server/node-environment-extensions/io-utils.js` explicitly enforces Sync-IO guards during `RenderStage.ShellRuntime` / `PrefetchRuntime` / `NavigationRuntime` **whenever `partialPrefetching` is enabled**—even *after* `await headers()`!
3. Both [app/login/page.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/login/page.tsx#L14-L17) (`LoginGateInner`, `k` in `_0hio_vt-ycw2d._.js`) and [app/dashboard/layout.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/dashboard/layout.tsx#L15-L18) (`DashboardWorkspaceGuard`, parent layout of `/dashboard/my-tasks`) execute:
   ```tsx
   const hdrs = await headers();
   const traceId = hdrs.get('x-trace-id') ?? undefined;
   return runWithPerfTrace({ traceId, route: ... }, async () => { ... });
   ```
4. Because `proxy.ts`'s `matcher` excludes `/login` (so `x-trace-id` is `undefined` on `/login`) and client RSC prefetches/internal renders may also lack `x-trace-id`, `runWithPerfTrace` calls `createPerfRequestId()` → **`crypto.randomUUID()`** (and nested `measurePerf()` calls inside `loadWorkspaceBundleForUser` also call `createPerfRequestId()`), **triggering `createSyncIORuntimeError(..., 'crypto')` and aborting the render stage** (`stageController.syncInterruptCurrentStageWithReason(syncIOError)`)!
5. Note on `redirect()` and `unstable_rethrow`: All `redirect(...)` calls in `app/login/page.tsx`, `app/dashboard/layout.tsx`, and `app/page.tsx` occur outside `try/catch` blocks, so `NEXT_REDIRECT` is NOT swallowed there. Any secondary route errors on `/dashboard/my-tasks` beyond `blocking-prerender-crypto` would surface to [app/dashboard/error.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/dashboard/error.tsx) → [RouteErrorState.tsx](file:///Users/lalit-m4/arthovista/task-tracker/components/common/RouteErrorState.tsx) only if a DB query (such as `P2024` / `P1001`) throws uncaught inside `DashboardWorkspaceGuard`.

---

## 7. Prioritized Code Fixes (Ranked by Impact & Risk — Not Yet Applied)

| Priority | Fix | Expected Impact | Risk |
|---|---|---|---|
| **P0 (Fixes Red Next.js Errors + Stage Aborts)** | Call `await connection()` from `'next/server'` before `runWithPerfTrace` in dynamic `<Suspense>` guards (`app/login/page.tsx`, `app/dashboard/layout.tsx`), AND/OR use deterministic/telemetry-safe request IDs inside `lib/perf.ts` (avoiding `crypto.randomUUID()` / `Math.random()` inside render before `connection()`, per Next.js `08-caching.md` & `connection.md`). Also extend `proxy.ts` matcher or avoid calling `crypto.randomUUID()` unconditionally during prerender stages. | Immediately eliminates the red `blocking-prerender-crypto` route errors and stage aborts on `/login` and `/dashboard/my-tasks`. | **Very Low** |
| **P1 (Cuts `tasks:updateStatus` from 8–9 Queries → 2–3)** | In [task.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/repositories/task.repository.ts) + [task-status.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/services/task-status.service.ts), replace `authorizeTaskAccess` (3 queries) + `update({ include: TASK_DTO_INCLUDE })` (4 queries) + `recordAuditLog` (1) with minimal update + single `$queryRaw` DTO/scope fetch (or slim response matching `WorkspaceProvider.upsertTasksInState`). | Cuts `tasks:updateStatus` DB round-trips by **~65–75%** (`5,468 ms` → `<1.5–2 s` even cross-region). | **Low** |
| **P1 (Accurate Instrumentation Separating DB Connect/Wait vs SQL)** | Add `measurePerf` sub-timings in `lib/perf.ts` / `auth-session.service.ts` / `workspace-loader.ts` + Prisma `$on('query')` duration hook so `sqlMs` (driver/query time), `dbConnMs` (cold connect/pool wait), and `inFlightWaitMs` (bootstrap lock wait) are logged separately instead of all lumped into `queryMs`. | Prevents misdiagnosing pool wait or TLS connect as slow SQL; reveals true `P2024` / connect bottlenecks in Vercel logs. | **Very Low** |
| **P2 (Further Reduce `workspace:loadBundle` from 3 Queries → 1–2)** | Combine `loadWorkspaceCoreEntities` + `loadWorkspaceUserFeeds` (and optionally `loadWorkspaceCatalogAndMeta`) into **1 single SQL CTE query** in [lib/workspace-loader.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/workspace-loader.ts) so `connection_limit=1` never serializes 3 separate round-trips on `/dashboard`. | Eliminates 2 of 3 serialized wire RTTs on `connection_limit=1` (`~30–60%` reduction in warm workspace load). | **Low–Medium** (preserve JS auth checks & existing unit tests) |
| **P2 (Reduce Unnecessary `ensureSystemCatalog()` & Cache Churn)** | On `auth:getStatus`, once `__arthovistaCatalogVerified` is `true` **and** a valid `session` exists, `getAuthenticatedUser()` already proves `User` exists (0 extra queries). On cold boot, mark catalog verified via an app build/bootstrap flag or skip `ensureSystemCatalog` when authenticated `loadAuthUserById` succeeds (returning `Role` + `Department` already joined!). | Drops cold authenticated `auth:getStatus` / `/login` DB work by 1 full round-trip (`3,682 ms` cut substantially). | **Low** |

---

## 8. Infrastructure Options Evaluation (Requires Explicit Approval Before Any Change)

| Option | Effect on Cold Connect, RTT, & `connection_limit=1` | Constraints / Risks | Approval Needed |
|---|---|---|---|
| **A. Keep current `db.prisma.io:5432` direct + `connection_limit=1`** | Baseline: `~800–1,200 ms` cold `$connect()`, `N` serialized RTTs per request, `active_backends = 32 / 50`. | High latency from `bom1` Mumbai; `P2024` queue risk under concurrent tabs/navigation. | Baseline (no change) |
| **B. Provider-Supported Pooled Connection (`pgbouncer=true` / pooled endpoint) + Higher Serverless `connection_limit` (e.g., `3–5`)** | Allows `Promise.all` queries inside one invocation to reuse multiplexed pool connections without hitting Postgres's `50`-connection cap (`"prisma_migration"` limit), reducing `P2024` and serialization. | **Wait on direct `db.prisma.io:5432`:** Raising `connection_limit` *without* a pooler risks exhausting `max_connections=50`. Requires checking your Prisma Postgres / database dashboard for its official pooled URL (`pgbouncer=true`) and keeping direct TCP URL solely for migrations (`DIRECT_URL`). | **Yes — requires your approval** |
| **C. Co-locate Database Region with Vercel Functions (`bom1` Mumbai ↔ `ap-south-1` / `ap-southeast-1`)** | Reduces per-query wire RTT from cross-region `~150–400 ms` down to **~5–20 ms**, and cuts cold TLS+SCRAM connect proportionally (`~5–15x` faster DB-heavy actions like `auth:login`, `workspace:loadBundle`, `tasks:updateStatus`). | Requires provisioning/migrating database in/near Mumbai (`ap-south-1`) or switching Vercel function region near DB region. | **Yes — requires your approval** |

---

### Next Step (Awaiting Your Direction)
Because this task specified **investigation only without speculative edits**, no source files or Vercel/database settings were modified. Confirm:
1. Whether to implement the **P0 + P1/P2 safe code fixes** above (fixing the red `crypto.randomUUID()` Next.js prerender runtime errors on `/login` & `/dashboard/my-tasks`, cutting `tasks:updateStatus` from 8–9 queries to 2–3, separating `sqlMs` vs `dbConnMs` telemetry, and consolidating `workspace:loadBundle` from 3 queries to 1–2), and
2. Whether you approve evaluating/switching Vercel's `DATABASE_URL` to a provider-pooled connection string or co-locating database/Vercel regions.
