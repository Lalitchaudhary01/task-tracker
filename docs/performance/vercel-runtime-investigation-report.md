# ARTHOVISTA — Vercel Production Performance Investigation Report

**Date:** 2026-12-07
**Deployed Commit Baseline Inspected:** `baa0504` (`origin/main`, pushed `2026-12-07 14:09:41 +0530`) vs local uncommitted optimizations built and verified below
**Database Target Observed in `.env`:** `db.prisma.io:5432` (`sslmode=require`, Vultr DNS `139.180.184.222`)
**Live Row Counts Verified:** `users=4`, `projects=4`, `tasks=8`, `attachments=0`, `notifications=17`, `notes=0`, `audit_logs=150`, `departments=6`, `roles=5`, `permissions=66` (`WorkspaceBundle` JSON = `46,757 bytes`)

---

## 1. Deployed Commit vs Local Comparison

- `git log -n 5` confirmed `HEAD` and `origin/main` were both at `baa0504` (`2026-12-07 14:09:41 +0530`), built directly on `eed16b4` and `c7c0d17`.
- **Crucial finding:** The database itself is tiny (~46.7 KB workspace payload, all FK columns indexed cleanly in `prisma/schema.prisma`). Therefore, multi-second production timings were **not** caused by large datasets or missing indexes—they were caused by **hidden Prisma multi-query expansion**, **Server Action `/login` re-rendering**, **cold TLS handshakes (~1s)**, and **Vercel `connection_limit=1` pool serialization**.

---

## 2. Confirmed Root Causes vs Hypotheses (With Code & Measured Evidence)

| Operation | Observed Vercel Prod Timing | Confirmed Root Causes (Verified in Code + SQL Profiler) | Hypotheses / Environment Factors (Requires Post-Deploy Vercel Logs) |
|---|---|---|---|
| `auth:getStatus` | `989–2,993 ms` | **1.** Ran `Promise.all([ensureSystemCatalog(), getAuthenticatedUser()])` concurrently on `connection_limit=1`, queuing cold/warm queries.<br>**2.** On unauthenticated requests (`!authUser`), sequentially called `hasAnyWorkspaceUsers()` **after** `ensureSystemCatalog()` (2 sequential round-trips).<br>**3.** On `POST /login` Server Action submit, Next.js 16 re-rendered `app/login/page.tsx`, invoking `auth:getStatus` a **second** time.<br>**Measured locally on cold `next start`:** `auth:getStatus` logged `1,240.3 ms` (`state=cold`) and `1,873.4 ms` (`state=warm` under pool wait) before dropping to `87.2–146.6 ms`. | Cross-region RTT (`bom1` Mumbai → `db.prisma.io`) + `connection_limit=1` queuing across concurrent browser asset/RSC bursts. |
| `auth:loadUserById` | `991–2,612 ms` | **1.** Cold container Prisma TCP+TLS+PostgreSQL handshake measured at **`1,087 ms`** locally (`191 ms` SQL + **`~896 ms` connect/TLS handshake**); warm `$queryRaw` took `203–220 ms` locally.<br>**2.** Per-lambda `authCache` (`AUTH_CACHE_TTL_MS=4000`) misses on cold/different lambdas and expires every 4s.<br>**3.** Concurrent `ensureSystemCatalog()` / sibling callers on `connection_limit=1` add pool wait (`dbConnMs`) on top of connect+SQL. | Multi-worker Vercel lambda cold starts and cross-region `bom1` → `db.prisma.io` RTT variance (~150–400 ms per RTT). |
| `auth:login` | `~3,590 ms` | **1. Query amplification (CONFIRMED):** `findUserForLoginByEmail` used nested `AUTH_LOGIN_USER_SELECT` without `relationJoins`, emitting **5 sequential SQL queries** (`User` → `Role` → `RolePermission` → `Permission` → `Department`), measured at **`961–1,391 ms`** even on a warm local connection.<br>**2.** Non-admin logins also ran `loadAuthScopeRelations` (1 query) + `recordAuditLog` (1 query) = **6–7 total SQL round-trips**.<br>*(Password `scryptSync` CPU verified fast at **`18 ms`**; JWT HMAC `createSessionToken` **`16 ms`**.)* | Cold connection acquisition (~1s) + 6–7 serialized queries on `connection_limit=1` account for ~3.59s on Vercel. |
| `workspace:loadBundle` (including on `/login`) | `2,418–8,657 ms` | **1. Why it triggered from `/login` (CONFIRMED in Next.js `action-handler.js:239-300, 816-842`):** `WorkspaceProvider.loginWithCredentials` invoked `loginAction()` (`POST /login` Server Action) returning `{ ok: true }` after `cookies().set(...)`. Next.js re-rendered `app/login/page.tsx` (`LoginGateInner`) during `POST /login` → saw `authenticated: true` → threw `redirect('/dashboard')` → `createRedirectRenderResult` forwarded `/dashboard` (`DashboardWorkspaceGuard` → `loadWorkspaceBundleForUser`), while `LoginClient` also triggered `router.replace('/dashboard')`.<br>**2. Why it took up to 8.6s (CONFIRMED via Prisma query logs):** `loadWorkspaceBundleForUser` reported `queryCount: 5`, but Prisma emitted **9–12 SQL queries**: `prisma.project.findMany(include)` emitted **3 queries (`712 ms` local)** and `prisma.user.findMany(WORKSPACE_USER_SELECT)` emitted **3–6 queries (`807 ms` local)** + `task.findMany` (`241 ms`) + catalog CTE + feeds CTE. Locally on a 46.7 KB warm connection this still took **`1,203 ms`** (`878–1,203 ms`). | On Vercel `connection_limit=1`, all 9–12 queries serialize onto 1 connection alongside `auth:loadUserById` and `P2024` pool wait queues, pushing total wall-clock time to 2.4–8.6s. |
| `dashboard/my-tasks` | `2,893–5,480 ms` | `app/dashboard/my-tasks/page.tsx` only renders client component `<TasksWorkspace onlyMine />` (0 own queries). All server time comes from `app/dashboard/layout.tsx` (`DashboardWorkspaceGuard`) running `getAuthenticatedUser()` + `loadWorkspaceBundleForUser()` sequentially. | Direct function of `auth:loadUserById` + `workspace:loadBundle` duration in `bom1`. |
| `vault:bootstrap` | `~3,754 ms` | `getVaultBootstrapAction` runs `requireAuth()` (1–2 queries) followed by **5 separate `Promise.all` Prisma queries** (`vaultAccount`, `passwordEntry` × 2 counts, `vaultMigrationState`, `userTotpSecurity`), measured at **`1,130 ms` locally**. On `connection_limit=1`, all 5 serialize (`6–7` total RTTs). | Cold connection + `connection_limit=1` queue delay behind `/dashboard` loads. |

---

## 3. Time Breakdown (Measured Local vs Remote DB `db.prisma.io:5432`)

| Component | Baseline Measurement | Optimized Measurement (New Code) |
|---|---|---|
| TCP+TLS+Postgres Cold Connect + `SELECT 1` | `1,087 ms` (`191 ms` SQL + `~896 ms` connect/TLS) | Unchanged (network physics without DB region/infra change) |
| Warm Ping (`SELECT 1`) | `88–101 ms` | `88–101 ms` |
| `scryptSync` + `createSessionToken` (CPU) | `18 ms` + `16 ms` = `34 ms` | `34 ms` |
| Login User+Role+Perms+Scopes Query | `961–1,391 ms` (**5** SQL + **1** scope query) | **`313 ms`** (**1** `$queryRaw` query, `-67%` to `-77%`) |
| Catalog + User Probe (`/login` cold unauth) | **2** sequential round-trips (`1,240–1,873 ms` cold/contended) | **`171 ms`** (**1** `$queryRaw` query) |
| `loadAuthUserById` | `203–238 ms` (**1** SQL query; lacked `traceId`/`serMs`) | **`220.6 ms`** (`queryMs=220, serMs=0.5`, with `trace`/`req`) |
| `loadWorkspaceBundleForUser` | `1,203 ms` (**9–12** SQL queries serialized by Prisma) | **`876.5 ms`** cold (**3** `$queryRaw` queries, `queryMs=875.2, serMs=1.4`) |
| `loadHrWorkspaceReferenceBundle` | `521.18 ms` (4–7 SQL queries) | **`286.6 ms`** (**2** `$queryRaw` queries, `-45%`) |
| `vault:bootstrap` DB queries (post-auth) | `1,130 ms` (**5** Prisma calls) | Consolidated into **1** `$queryRaw` query |

*(Note: `P2024` retry amplification was previously verified removed in [lib/server-after.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/server-after.ts): `P2024` and `"too many connections"` are NEVER retried.)*

---

## 4. Prioritized Fixes Implemented & Modified Files

### Implemented Fixes (Evidence-Backed, Zero Schema/Infra Changes)
1. **Priority 1 — Eliminate `POST /login` Server-Action Re-Render & `workspace:loadBundle` Cascade (Impact: removes redundant `auth:getStatus` + `/dashboard` forward on `/login`; Risk: Low)**
   - [app/api/auth/login/route.ts](file:///Users/lalit-m4/arthovista/task-tracker/app/api/auth/login/route.ts): Added `POST /api/auth/login` delegating to `loginWithCredentialsService` (with `x-trace-id` propagation) while preserving `loginAction` compatibility.
   - [features/providers/components/WorkspaceProvider.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/providers/components/WorkspaceProvider.tsx#L608-L625): Updated `loginWithCredentials` to call `fetch('/api/auth/login', ...)`.
2. **Priority 1 — Collapse `workspace:loadBundle` & HR Bundle Prisma Query Expansion (Impact: 9–12 SQL queries → 3 SQL queries; Risk: Low, JS defense-in-depth preserved)**
   - [lib/workspace-loader.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/workspace-loader.ts): Added `loadWorkspaceCoreEntities` and `loadWorkspaceUsersSingleQuery` consolidated `$queryRaw` CTEs replacing `prisma.project.findMany(include)` (3 queries), `prisma.task.findMany(_count)` (1 query), and `prisma.user.findMany(WORKSPACE_USER_SELECT)` (3–6 queries).
3. **Priority 1 — Collapse `auth:login` Query Expansion from 6–7 Round-Trips to 2 (Impact: `961–1,391 ms` → `313 ms` locally; Risk: Low)**
   - [features/auth/repositories/auth.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/auth/repositories/auth.repository.ts) & [index.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/auth/repositories/index.ts): Added `findUserWithScopesForLoginByEmail` (`1` SQL query fetching user, `passwordHash`, role, permissions, department, and all 5 RBAC scopes).
   - [features/auth/services/login.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/auth/services/login.service.ts): Switched login flow to `findUserWithScopesForLoginByEmail` + parallel post-auth `[createSessionToken, clearLoginThrottle, recordAuditLog]`.
4. **Priority 2 — Eliminate Sequential `/login` Probes & `connection_limit=1` Contention in `auth:getStatus` (Impact: cold unauthenticated status 2 sequential queries → 1; Risk: Low)**
   - [lib/bootstrap.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/bootstrap.ts): Added `ensureSystemCatalogWithUserProbe()` (`EXISTS(SELECT 1 FROM "User")`) and `isSystemCatalogVerified()`.
   - [features/auth/services/auth-session.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/auth/services/auth-session.service.ts): Checks `getSessionFromCookies()` first (`0` DB queries), avoids parallel `ensureSystemCatalog` + `getAuthenticatedUser` pool collisions on `connection_limit=1`, and avoids extra `hasAnyWorkspaceUsers()` round-trips on cold boot.
5. **Priority 2 — Collapse `vault:bootstrap` 5 Queries into 1 SQL Query (Impact: 5 queries → 1 query post-auth; Risk: Low)**
   - [features/passwords/actions/vault.actions.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/passwords/actions/vault.actions.ts#L49-L165): Consolidated 5 `Promise.all` Prisma calls into one `$queryRaw` LEFT JOIN + `authVerificationDurationMs` / `queryDurationMs` breakdown.
6. **Priority 2 — End-to-End Request/Trace ID Correlation & Stage Breakdown (Impact: isolates separate logs accurately; Risk: None)**
   - [lib/perf.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/perf.ts): Added `AsyncLocalStorage` trace context (`runWithPerfTrace`, `getPerfTraceContext`, auto-populated `traceId` + `requestId` + `route`).
   - [proxy.ts](file:///Users/lalit-m4/arthovista/task-tracker/proxy.ts), [app/login/page.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/login/page.tsx), [app/dashboard/layout.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/dashboard/layout.tsx), [lib/rbac.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/rbac.ts): Propagate `x-trace-id` and record serialization/hydration breakdown (`serMs`, `jwtMs`, `queryMs`, `queries`).

### Test Coverage Updated
- [lib/__tests__/performance-optimization.test.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/__tests__/performance-optimization.test.ts)

---

## 5. Production Status Note

- All fixes above are verified locally (Prisma validate, TypeScript, ESLint, unit tests, production build).
- **Production performance is NOT claimed fixed** until these changes are pushed/deployed to Vercel Preview/Production and verified in live Vercel Runtime Logs (`trace=...`, `req=...`, `queryMs=...`, `P2024` absence). Note that cold TCP+TLS handshake overhead (~896–1,100 ms locally) and `db.prisma.io` cross-region RTT remain governed by the configured database location and connection string.
