# Authentication Module — Refactoring, Security & Performance Report

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Module: `features/auth/` (plus shared core auth helpers in `lib/password.ts`, `lib/session.ts`, `lib/rbac.ts`, `features/providers/actions/workspace.actions.ts`, `app/login/page.tsx`)  
Related Audit Document: `features/auth/docs/auth-module-audit.md`  
Stack: **Next.js 16.4.6 (App Router + Turbopack) + React 19 + TypeScript + Prisma 6.19.3 + PostgreSQL**  
Date: December 7, 2026

---

## 1. Original Architecture & Audit Summary

Before refactoring, `features/auth/` consisted of 7 files (`1,232` total LOC across the module, anchored by a monolithic 421-line `features/auth/actions/auth.actions.ts` and a 632-line `features/auth/components/LoginClient.tsx`):
- Mixed validation, business rules, database mutations, password comparisons, cookie writes, and audit logging inside `'use server'` action handlers.
- Short-circuited `!dbUser || !verifyPassword(...)` during login, omitting scrypt work on non-existent emails (timing side-channel).
- Allowed a TOCTOU race condition during initial Administrator creation (`registerFirstAdminAction`).
- Lacked rate limiting on public registration / setup endpoints.
- Forwarded unauthenticated internal/Prisma error strings via generic error formatting on `/login`.
- Performed 6 redundant post-insert database queries (`loadAuthUserById`) on admin setup and department registration, plus an unnecessary `user.findFirst` check when `getAuthStatusAction()` was called by an already-authenticated user.

---

## 2. New Modular Authentication Architecture

```
features/auth/
├── actions/
│   ├── auth.actions.ts         (55 LOC — 'use server' compatibility facade delegating all 5 public actions)
│   ├── login.actions.ts        (13 LOC — 'use server' loginAction)
│   ├── logout.actions.ts       (8 LOC  — 'use server' logoutAction)
│   ├── registration.actions.ts (28 LOC — 'use server' registerFirstAdminAction, registerDepartmentUserAction)
│   ├── session.actions.ts      (10 LOC — 'use server' getAuthStatusAction + AuthSessionStatus type)
│   └── index.ts                (10 LOC — action barrel exports)
├── services/
│   ├── auth-session.service.ts (76 LOC  — status check & logout orchestration via auth repository)
│   ├── login.service.ts        (126 LOC — credential verification, throttling, session issuance, audit)
│   └── registration.service.ts (269 LOC — transactional admin bootstrap & department self-registration)
├── repositories/
│   ├── auth.repository.ts      (77 LOC  — isolated Prisma User/Role/Department lookups, create & Serializable tx)
│   └── index.ts                (12 LOC  — repository barrel exports)
├── lib/
│   ├── auth-errors.ts          (40 LOC  — unauthenticated error masking & DB credential scrubbing)
│   ├── cookie.service.ts       (30 LOC  — unified HttpOnly/SameSite/Secure session & vault cookie clearing)
│   ├── password.service.ts     (28 LOC  — constant-time dummy scrypt hash wrapper)
│   └── rate-limit.ts           (150 LOC — process-local sliding-window login + registration throttling)
├── schemas/
│   ├── login.schema.ts         (31 LOC  — login schema & shared password bounds constants)
│   ├── registration.schema.ts  (53 LOC  — first-admin & department registration Zod schemas)
│   ├── auth.schemas.ts         (17 LOC  — backward-compatible schema re-exports)
│   └── index.ts                (1 LOC   — schema barrel)
├── types/
│   └── auth.types.ts           (40 LOC  — AuthSessionStatus & action payload/result contracts)
├── utils/
│   └── auth.utils.ts           (72 LOC  — strict sanitizePostLoginRedirect & LOGIN_ROLE_CATALOG)
├── components/
│   ├── LoginClient.tsx         (513 LOC — focused login/setup/signup orchestrator with double-submit guard)
│   ├── PasswordField.tsx       (80 LOC  — accessible password input & visibility toggle)
│   ├── RoleSelector.tsx        (79 LOC  — React.memo workspace role radio selector + hint)
│   └── index.ts                (3 LOC   — UI component barrel)
├── __tests__/
│   └── auth-module.test.ts     (280 LOC — crypto, session, rate-limit, schema, redirect, repository & architecture suite)
├── docs/
│   ├── auth-module-audit.md
│   └── auth-module-refactoring-report.md
└── index.ts                    (29 LOC  — safe client/shared barrel)
```

---

## 3. Files Created & Modified

### Created in `features/auth/`
- `actions/`: `login.actions.ts`, `logout.actions.ts`, `registration.actions.ts`, `session.actions.ts`
- `services/`: `auth-session.service.ts`, `login.service.ts`, `registration.service.ts`
- `repositories/`: `auth.repository.ts`, `index.ts`
- `lib/`: `auth-errors.ts`, `cookie.service.ts`, `password.service.ts`
- `schemas/`: `login.schema.ts`, `registration.schema.ts`, `index.ts`
- `types/`: `auth.types.ts`
- `utils/`: `auth.utils.ts`
- `components/`: `PasswordField.tsx`, `RoleSelector.tsx`
- `__tests__/`: `auth-module.test.ts`
- `docs/`: `auth-module-audit.md`, `auth-module-refactoring-report.md`

### Modified
- `features/auth/actions/auth.actions.ts` (slimmed `421 → 55` LOC as a clean `'use server'` facade)
- `features/auth/actions/index.ts`, `features/auth/schemas/auth.schemas.ts`, `features/auth/components/index.ts`, `features/auth/index.ts`
- `features/auth/lib/rate-limit.ts` (added `checkRegistrationThrottle` and `recordRegistrationAttempt`)
- `features/auth/components/LoginClient.tsx` (`632 → 513` LOC; extracted `PasswordField` & `RoleSelector`, double-submit guard, shared constants & redirect validator)
- `lib/password.ts`, `lib/session.ts`, `lib/rbac.ts`
- `features/providers/actions/workspace.actions.ts` (reused `setAuthSessionCookie` on password change)
- `app/login/page.tsx` (reused `sanitizePostLoginRedirect`)

---

## 4. Old-to-New Export & Consumer Compatibility

- All existing exports from `features/auth/actions/auth.actions.ts` (`getAuthStatusAction`, `loginAction`, `registerFirstAdminAction`, `registerDepartmentUserAction`, `logoutAction`, `AuthSessionStatus`) remain intact as `'use server'` async functions/types, preserving zero-churn compatibility across `app/login/page.tsx`, `WorkspaceProvider.tsx`, `FinanceLayout.tsx`, and `AnalyticsPortalLayout.tsx`.
- All existing exports in `features/auth/schemas/auth.schemas.ts`, `features/auth/lib/rate-limit.ts`, and `features/auth` (`LoginClient`) remain fully backward-compatible for runtime callers and all security test suites.

---

## 5. Security Hardening Implemented

1. **Constant-Time Password Verification (`SEC-A1` — `login.service.ts`, `password.service.ts`):**
   - `verifyPasswordConstantTime(password, dbUser?.passwordHash)` computes scrypt against a cached valid-format dummy hash when the email does not exist, eliminating missing-user timing discrepancies while returning a uniform `'Invalid email or password.'` error for missing, wrong-password, inactive, or soft-deleted accounts.
2. **Serializable Admin Bootstrap Transaction (`SEC-A2` — `registration.service.ts`, `auth.repository.ts`):**
   - `registerFirstAdminService` runs `hasAnyWorkspaceUsers(tx)`, `findRoleIdByName('ADMIN', tx)`, `findDepartmentByName('Admin', tx)`, and `createWorkspaceUser(..., tx)` inside `runSerializableAuthTransaction(...)` (`isolationLevel: 'Serializable'`) and maps `P2002` / `P2034` cleanly, closing concurrent initial-admin registration races while keeping Prisma encapsulated in `repositories/`.
3. **Registration Flood & Enumeration Throttling (`SEC-A3` — `rate-limit.ts`, `registration.service.ts`):**
   - Added `checkRegistrationThrottle` / `recordRegistrationAttempt` (`15` attempts per `10`-minute sliding window per request fingerprint) to both first-admin bootstrap and department sign-up.
   - Note: As with login throttling, the sliding-window counter uses **process-local memory (`Map`)** with FIFO cap (`2,000` keys) per Node instance—not distributed Redis state.
4. **Validated Input Discipline & Safe Error Masking (`SEC-A4`, `SEC-A5` — `auth-errors.ts`):**
   - Replaced raw `input.*` accesses after Zod parsing with strictly validated `parsed.data.*`.
   - Replaced raw error forwarding in auth services with `getSafeAuthErrorMessage` (exposing only explicit `AuthError` instances) and `sanitizeDbStatusError` (scrubbing embedded `postgres://` credential strings if a DB error surfaces on `/login`).
5. **Session & Password Hardening (`SEC-A6`, `SEC-A7`, `SEC-A8` — `lib/session.ts`, `lib/password.ts`, `cookie.service.ts`, `auth.utils.ts`):**
   - Bound newly issued session tokens with explicit `typ: 'session'`, `iss: 'arthovista'`, and `iat`, enforced token length (`<= 2048`) and exact 2-part verification, and preserved `tokenVersion` revocation checks (`lib/rbac.ts`).
   - Enforced explicit scrypt parameters (`N: 16384, r: 8, p: 1, maxmem: 32 MiB`) and strict hex format validation in `lib/password.ts` (100% compatible with existing stored hashes).
   - Unified cookie set/clear attributes (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production) across login, admin bootstrap, logout, and profile password rotation (`workspace.actions.ts`), clearing stale Vault cookies on session switches/logout.
   - Consolidated `sanitizePostLoginRedirect` in `features/auth/utils/auth.utils.ts` rejecting `//`, backslashes, CRLF, and non-matching prefixes (e.g., `/dashboardevil`).

---

## 6. Database Query, Performance & Frontend Optimizations

- **Dedicated Repository Isolation (`Server Actions → Services → Repositories → PostgreSQL`):**
  - Moved all Prisma queries (`prisma.user.findFirst`, `prisma.user.findUnique`, `prisma.user.create`, `prisma.role.findUnique`, `prisma.department.findUnique`, and `prisma.$transaction`) from `auth-session.service.ts`, `login.service.ts`, and `registration.service.ts` into `features/auth/repositories/auth.repository.ts` with `AuthDbClient` (`Prisma.TransactionClient | typeof prisma`) support and strict `select` projections (`AUTH_LOGIN_USER_SELECT`, `AUTH_USER_SELECT`, `{ id: true }`, `{ id: true, name: true }`).
- **Registration Query Reduction (`PERF-A1`, `PERF-A2`):**
  - Replaced sequential `findUnique` + post-create `loadAuthUserById` (6 follow-up queries) in `registerFirstAdminService` and `registerDepartmentUserService` with `createWorkspaceUser` (`select: AUTH_USER_SELECT` directly on `user.create`) + `createEmptyAuthScopeRelations()` hydration (+ `setAuthCache` on admin setup).
  - Combined `registerDepartmentUserService`'s email uniqueness check (`findUserIdByEmail`, avoiding `passwordHash` fetch) with role and department lookups (`findRoleIdByName`, `findDepartmentByName`) into a single parallel `Promise.all`.
- **Authenticated Status Skip (`PERF-A3`):**
  - `getAuthStatusService` skips `hasAnyWorkspaceUsers()` whenever `getAuthenticatedUser()` returns an authenticated session.
- **Component Modularization Without Critical-Path Delay (`FE-A1`):**
  - Extracted reusable `PasswordField` and `React.memo` `RoleSelector`, added double-submit protection (`if (submitting || dbError) return;`), and kept initial sign-in/registration immediate without dynamic fallback spinners.

---

## 7. Verification Results (Post Final Edit)

| Check | Command | Observed Result |
| --- | --- | --- |
| Prisma Schema Validation | `npx prisma validate` | Valid (`prisma/schema.prisma`) |
| Prisma Client Generation | `npx prisma generate` | Generated `v6.19.3` cleanly in `472ms` |
| TypeScript Compiler | `npx tsc --noEmit` | **0 errors** |
| ESLint | `npm run lint` | **0 errors, 0 warnings** |
| Complete Automated Test Suite | `npx tsx --test` across all 12 test suites (`auth`, `tasks`, `projects`, `hr`, `business-analytics`, `finance`, `drive-management`, `passwords`, `lib`) | **`249 / 249` passed, `0` failed, `0` skipped** in `4885.2ms` (includes `features/auth/__tests__/auth-module.test.ts`) |
| Production Next.js Build | `npm run build` (`BypassSandbox: true` due to macOS sandbox Keychain `-50`) | **Passed (`Compiled successfully in 1645ms`, `Finished TypeScript in 5.9s`, `94/94` pages)** |

---

## 8. Required Environment Variables & Deployment Notes

- **`AUTH_SECRET`** *(required in production)*: HMAC secret signing session tokens (`lib/session.ts`) and fallback Vault key derivation (`lib/vault.ts`). Set a high-entropy random secret (`>= 32` bytes) in production; startup throws in `NODE_ENV=production` if unset.
- **`DATABASE_URL`** *(required)*: PostgreSQL connection string used by Prisma (`prisma/schema.prisma`).
- **`VAULT_ENCRYPTION_KEY`** *(recommended in production)*: Dedicated secret separating Vault encryption from `AUTH_SECRET`.
- **`NODE_ENV`**: Controls `Secure` cookie flag (`NODE_ENV === 'production'`) and production `AUTH_SECRET` requirement.

### Remaining Security Risks & Production Considerations
- **Process-local rate limiting:** `features/auth/lib/rate-limit.ts` uses an in-process `Map`, so rate limits apply per running Node.js worker rather than globally across multi-instance serverless deployments. Backing failed attempt counters with PostgreSQL (or edge/WAF rate limiting in front of `/login`) would enforce cross-instance global lockouts if deployed horizontally across multiple processes.
- **Credential recovery / email verification:** Dedicated forgot-password email token flows and email verification OTP flows are not implemented in `features/auth/` today; password resets currently require an authenticated Admin (`updateTeamMemberAction`) or an active user updating their password in profile settings (`updateMyProfileAction`).
