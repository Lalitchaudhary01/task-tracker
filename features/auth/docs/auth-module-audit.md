# Authentication Module — Complete Audit & Security Review

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Module: `features/auth/` (plus shared core auth primitives in `lib/session.ts`, `lib/password.ts`, `lib/rbac.ts`, `proxy.ts`)  
Date: December 7, 2026

---

## 1. Current File Inventory (`features/auth/`)

| File | LOC | Responsibility | Notes / Findings |
| --- | --- | --- | --- |
| `features/auth/index.ts` | 1 | Barrel re-exporting `./components` | Clean (`LoginClient` only). |
| `features/auth/actions/index.ts` | 1 | Re-exports `./auth.actions` | Single barrel. |
| `features/auth/actions/auth.actions.ts` | 421 | `'use server'` module mixing session status, login, admin bootstrap, department registration, logout, Prisma queries, cookie mutation, password verification, rate limiting, and audit logging. | Monolithic action file mixing transport validation, business rules, and raw Prisma calls; raw `input` fields read directly after schema parse; duplicate DB lookup after `user.create`; timing side-channel when email does not exist; unthrottled registration endpoints; bootstrap admin TOCTOU race. |
| `features/auth/components/index.ts` | 1 | Re-exports `LoginClient` | Clean. |
| `features/auth/components/LoginClient.tsx` | 632 | Full-page client UI handling role selection, first-admin setup, department sign-up, sign-in, password visibility toggle, DB warning, and post-login redirect. | Oversized (`632` LOC); duplicates `getSafeNextPath()` from `app/login/page.tsx`; lacks double-submit lock guard inside `handleSubmit`; password input + show/hide toggle implemented inline; hardcoded `minLength={6}` not shared with schema constants. |
| `features/auth/lib/rate-limit.ts` | 119 | Process-local sliding-window rate limiter (`Map`) for login attempts (`8` per email+IP/UA fingerprint, `30` per IP/UA fingerprint over 10 min window). | Well-structured process-local throttle (no Redis by design), but covers only login and lacks throttling on public registration / first-admin setup endpoints. |
| `features/auth/schemas/auth.schemas.ts` | 58 | Zod schemas for login, first-admin registration, and department registration. | Good baseline (`authEmailSchema`, `authPasswordSchema`, `authNameSchema`, `authRoleSchema`, `departmentSelfSignupRoleSchema`), but lacks modular split / shared constants (`AUTH_MIN_PASSWORD_LENGTH`) and type exports. |

---

## 2. Shared Core Authentication Infrastructure Outside `features/auth/`

| File | LOC | Role in Auth Lifecycle |
| --- | --- | --- |
| `lib/session.ts` | 134 | HMAC-SHA256 stateless session cookie token (`arthovista_session`, `7d` TTL, `HttpOnly`, `SameSite=Lax`, `Secure` in production) with Edge-compatible Web Crypto (`crypto.subtle`) and React `cache()` wrapper `getSessionFromCookies`. |
| `lib/password.ts` | 23 | Node `crypto.scryptSync` (`64`-byte key, `16`-byte random salt, `salt:hex` format) + `timingSafeEqual` verification. |
| `lib/rbac.ts` | 643 | `getAuthenticatedUser` (`React.cache` + 4s `globalThis` warm auth cache + mandatory DB `status`/`deletedAt`/`tokenVersion` check), `loadAuthScopeRelations`, `hydrateAuthUserFromDbRow`, `requireAuth`, `requirePermission`, `requireAdmin`, `buildProjectScopeWhere`, `buildTaskScopeWhere`. |
| `lib/vault.ts` | 136 | Vault AES-256-GCM encryption + `arthovista_vault_unlock` cookie HMAC (`hkdfSync`). |
| `lib/bootstrap.ts` | 158 | `ensureSystemCatalog()` seeding/verifying default departments, permissions, system roles, and `WorkspaceSettings`. |
| `lib/serializers.ts` | 282 | `serializeAuthUser` / `serializeUser` converting DB rows into client-safe `TeamMember` objects (explicitly excludes `passwordHash`). |
| `proxy.ts` | 39 | Next.js Edge middleware checking `verifySessionToken(token)` on `/dashboard`, `/admin`, `/finance`, `/hr`, `/analytics` and redirecting to `/login?next=...`. |

---

## 3. Repository-Wide Exports & Consumer Map

| Export / Symbol | Source | Consumers |
| --- | --- | --- |
| `LoginClient` | `features/auth` / `features/auth/components` | `app/login/page.tsx` |
| `getAuthStatusAction` | `features/auth/actions/auth.actions.ts` | `app/login/page.tsx`, `features/auth/components/LoginClient.tsx` |
| `loginAction` | `features/auth/actions/auth.actions.ts` | `features/providers/components/WorkspaceProvider.tsx` (`loginWithCredentials`) |
| `logoutAction` | `features/auth/actions/auth.actions.ts` | `features/providers/components/WorkspaceProvider.tsx` (`logout`), `features/finance/components/layout/FinanceLayout.tsx`, `features/business-analytics/components/AnalyticsPortalLayout.tsx` |
| `registerFirstAdminAction` | `features/auth/actions/auth.actions.ts` | `features/auth/components/LoginClient.tsx` |
| `registerDepartmentUserAction` | `features/auth/actions/auth.actions.ts` | `features/auth/components/LoginClient.tsx` |
| `AuthSessionStatus` | `features/auth/actions/auth.actions.ts` | `features/auth/components/LoginClient.tsx`, `app/login/page.tsx` |
| `loginInputSchema`, `registerAdminInputSchema`, `registerDepartmentUserSchema` | `features/auth/schemas/auth.schemas.ts` | `features/auth/actions/auth.actions.ts`, `lib/__tests__/audit-hardening.test.ts` |
| `checkLoginThrottle`, `clearLoginThrottle`, `recordLoginFailure`, `getLoginRequestFingerprint`, `resetInMemoryLoginThrottleForTests` | `features/auth/lib/rate-limit.ts` | `features/auth/actions/auth.actions.ts`, `lib/__tests__/audit-hardening.test.ts`, `lib/__tests__/performance-optimization.test.ts` |
| `createSessionToken`, `verifySessionToken`, `SESSION_COOKIE_NAME`, `SESSION_COOKIE_OPTIONS`, `getSessionFromCookies` | `lib/session.ts` | `proxy.ts`, `lib/rbac.ts`, `features/auth/actions/auth.actions.ts`, `features/providers/actions/workspace.actions.ts`, `features/hr/__tests__/phase1-hr-foundation.test.ts` |

*(Confirmed: The application implements credential login, first-admin setup, public department registration (`EMPLOYEE` least-privilege), logout, cookie-based HMAC+`tokenVersion` session verification, and self-service/admin password updates in `workspace.actions.ts` / `team.actions.ts`. It does **not** currently implement separate forgot-password email tokens, refresh token rotation tables, or email verification OTP routes.)*

---

## 4. Security Findings (Phase 3 Audit)

| ID | Location | Vulnerability / Risk | Severity | Planned Remediation |
| --- | --- | --- | --- | --- |
| **SEC-A1** | `auth.actions.ts:125-130` | **Timing side-channel in login:** Short-circuiting `!dbUser \|\| !verifyPassword(...)` skips `scryptSync` when the email does not exist, producing a ~0.5ms vs ~25–50ms response difference useful for user enumeration. | **High** | Always execute `verifyPassword(password, dbUser?.passwordHash ?? DUMMY_PASSWORD_HASH)` so password work is constant-time whether or not the account exists. |
| **SEC-A2** | `auth.actions.ts:201-253` | **TOCTOU Race in Initial Admin Bootstrap:** `registerFirstAdminAction` checks `prisma.user.findFirst()` outside an atomic transaction before calling `prisma.user.create()`, allowing concurrent requests during initial setup to register multiple workspace `ADMIN` accounts. | **High** | Wrap first-user check + admin creation inside `prisma.$transaction(..., { isolationLevel: 'Serializable' })` and handle `P2002`/`P2034` atomically. |
| **SEC-A3** | `auth.actions.ts:193-398` | **Unthrottled Registration Endpoints:** `registerDepartmentUserAction` and `registerFirstAdminAction` lack rate limiting, exposing account creation spam and email-existence probing (`An account with this work email already exists`). | **Medium** | Add process-local registration rate limiting per request fingerprint (`checkRegistrationThrottle` / `recordRegistrationAttempt`). |
| **SEC-A4** | `auth.actions.ts:242,249,340,360` | **Raw Input Read After Zod Validation:** Actions read raw `input.roleTitle`, `input.location`, `input.loginRole` rather than validated/trimmed `parsed.data` fields. | **Low** | Consume strictly `parsed.data.*` inside services. |
| **SEC-A5** | `auth.actions.ts:83-86,188,279,395` | **Raw Error Leakage at Unauthenticated Boundary:** `getActionErrorMessage(err, ...)` forwards raw `Error.message` (including potential Prisma connection/query errors) directly to `/login` clients. | **Medium** | Introduce `getSafeAuthErrorMessage()` that reveals only `AuthError` or known safe messages while masking internal Prisma/runtime errors; sanitize `dbError` details in `getAuthStatusAction`. |
| **SEC-A6** | `lib/session.ts:62-117` | **Missing Token Type/Issuer Binding & Length Guard:** Signed session tokens lack explicit `typ: 'session'`, `iss: 'arthovista'`, `iat` claims, and token length/format bounds. | **Low** | Add `typ`, `iss`, `iat` claims on newly issued tokens and enforce strict structural/length validation in `verifySessionToken` (preserving backward-compatible payload contract `{ userId, tokenVersion, exp }` + existing `tokenVersion` tests). |
| **SEC-A7** | `auth.actions.ts:403-406` & `LoginClient.tsx:82-96` | **Cookie Clearing & Post-Login Redirect Consistency:** Logout uses bare `cookieStore.delete(...)` rather than unified attribute-matched clear helpers; `getSafeNextPath` / `resolveSafeNextRedirect` are duplicated cleanly in two files without backslash/segment-boundary regex hardening. | **Low** | Centralize `setAuthSessionCookie` / `clearAllAuthCookies` in `cookie.service.ts` and `sanitizePostLoginRedirect` in `features/auth/utils/auth.utils.ts`. |
| **SEC-A8** | `lib/password.ts:11-21` | **Implicit scrypt cost & loose hash string validation:** `verifyPassword` relies on implicit defaults without hex format validation. | **Low** | Enforce explicit `{ N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }` options and strict `salt:keyHex` validation before `timingSafeEqual` (100% compatible with existing stored hashes). |

---

## 5. Performance Bottlenecks & Frontend Findings (Phase 4 & 5 Audit)

| ID | Location | Bottleneck / Duplication | Optimization Plan |
| --- | --- | --- | --- |
| **PERF-A1** | `auth.actions.ts:255, 373` | `registerFirstAdminAction` and `registerDepartmentUserAction` run `prisma.user.create(...)` then immediately call `await loadAuthUserById(created.id)`, firing **6 redundant SQL queries** (`user.findUnique` + 5 scope relation queries) for a newly created user who has zero projects, tasks, or reports. | Pass `select: AUTH_USER_SELECT` to `prisma.user.create` (`INSERT ... RETURNING`) and hydrate directly via `hydrateAuthUserFromDbRow(created, emptyAuthScopeRelations())` + `setAuthCache(authUser)`. |
| **PERF-A2** | `auth.actions.ts:329-341` | `registerDepartmentUserAction` executes sequential `prisma.user.findUnique({ where: { email } })` (fetching all columns including `passwordHash`) before `Promise.all([role, department])`. | Merge `{ id: true }` email uniqueness check with `role.findUnique({ select: { id: true } })` and `department.findUnique({ select: { id: true, name: true } })` into a single parallel batch. |
| **PERF-A3** | `auth.actions.ts:58-62` | `getAuthStatusAction` always runs `prisma.user.findFirst({ select: { id: true } })` even when the visitor already holds a valid authenticated session. | Skip `prisma.user.findFirst` when `getAuthenticatedUser()` resolves a valid `authUser` (`hasAnyUsers = true` is guaranteed). |
| **FE-A1** | `LoginClient.tsx` (`632` LOC) | Monolithic client form component missing double-submit guard in `handleSubmit`, inline duplicate `getSafeNextPath`, and inline password field markup. | Modularize into focused immediate-render subcomponents (`RoleSelector`, `PasswordField`), share `AUTH_MIN_PASSWORD_LENGTH` & `sanitizePostLoginRedirect`, and enforce double-submit protection (`if (submitting) return;`). |
