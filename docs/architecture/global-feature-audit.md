# ArthoVista Workspace — Global Feature Architecture & Optimization Audit

Project Root: `/Users/lalit-m4/arthovista/task-tracker/`  
Reference Completed Modules: `features/projects/`, `features/tasks/`, `features/auth/`  
Remaining Modules Audited: `finance`, `hr`, `users`, `team`, `roles`, `drive-management`, `calendar`, `notifications`, `profile`, `passwords`, `settings`, `providers`, `analytics`, `business-analytics`, `reports`, `dashboard`, `audit`  
Date: December 7, 2026

---

## 1. Executive Summary & Architectural Parity Matrix

The three completed reference modules (`projects`, `tasks`, `auth`) follow a consistent layered architecture (`Server Actions → Services → Repositories → PostgreSQL`, `Pages → Feature Components → Shared Components → Hooks & Utilities`) with Zod input discipline, `workspaceId` scoping, `React.memo` + `PaginationBar` + `ProgressBar` reuse, `useDeferredValue`, and targeted `next/dynamic` code splitting.

Across the **17 remaining modules**, the audit identified five systemic patterns:

1. **Direct Prisma Access Inside Server Actions & Missing `repositories/` Layers:**
   - `features/drive-management/actions/` (`15` action files, `6,127` LOC), `features/passwords/actions/` (`9` action files, `4,043` LOC), `features/team/actions/team.actions.ts` (`674` LOC, 14 Prisma calls), `features/roles/actions/roles.actions.ts` (`333` LOC, 11 Prisma calls), `features/providers/actions/workspace.actions.ts` (`519` LOC), `features/finance/actions/finance-settings.actions.ts:116`, and `features/hr/actions/employee-document.actions.ts:283` execute Prisma queries directly inside `'use server'` action files.
   - None of the 17 remaining modules currently have a `repositories/` directory.
2. **Workspace Isolation & Zod Validation Bugs:**
   - **Hardcoded `'default'` workspace IDs / Missing `workspaceId` filters:**
     - `features/finance/lib/authorization.ts:345` accepts client-supplied `workspaceId` without verifying `user.workspaceId === workspaceId`; `finance-access.actions.ts` omits `actor.workspaceId === workspaceId` checks; Finance/Team user lookups omit `workspaceId` & `deletedAt: null`.
     - `features/drive-management/actions/*.ts`, `lib/authorization.ts`, and `app/api/drive/google/callback/route.ts` hardcode `WORKSPACE_ID = 'default'`.
     - `features/passwords/actions/` mixes `user.workspaceId || 'default'` (`totp.actions.ts`, half of `vault.actions.ts`) with hardcoded `WORKSPACE_ID = 'default'` (`items`, `sharing`, `members`, `history`, `recovery`, `migration`, `security`).
     - `features/providers/actions/workspace.actions.ts:99` (`workspaceSettings.upsert`) hardcodes `create: { id: 'default' }`, `getAnalyticsAction:396` queries `user.findMany` with no `workspaceId` or `deletedAt` filter, and `getAuditLogsAction` / `lib/workspace-loader.ts` lack workspace isolation on `AuditLog` (by actor workspace).
   - **Raw inputs read after `.safeParse()`:** Found systematically in `features/team/actions/team.actions.ts`, `features/roles/actions/roles.actions.ts`, and `features/business-analytics/actions/analytics.actions.ts`.
   - **Unvalidated actions:** Found in `features/finance` (`milestone`, `reminder`, `reminder-settings`), `features/hr` (`employee-document`, `onboarding`, `training`), `features/drive-management` (`documents`, `activity`, `requests`, `shared-drives`), and `features/business-analytics` (`goals`, `reports`, `scheduled-reports`).
3. **Database Performance Bottlenecks & N+1 Loops:**
   - Triple-nested sequential DB writes inside loops in `features/finance/services/reminder-scheduler.service.ts` and loop `create()` calls in `payment-schedule.service.ts`.
   - Sequential validation queries before `Promise.all` across `team.actions.ts`, `hr/services/employee-lifecycle.service.ts`, `hr/services/training.service.ts`, and `business-analytics/services/goals.service.ts`.
   - Sequential recipient & cron schedule loops in `business-analytics/services/scheduled-reports.service.ts`, plus duplicate Finance 5-table scans (`sales-analytics.service.ts` loads all Finance tables even when `!hasFinancePortalAccess`; `executive-dashboard` and `revenue-collections-dataset` duplicate the same 5-table query).
   - Sequential folder/permission/Google sync loops across `drive-management/actions/*.ts`.
4. **Cross-Feature Duplication:**
   - **Analytics & Reports:** Three separate task/project metric engines (`workspace.actions.ts:getAnalyticsAction`, `ReportsClient.tsx`, and `features/business-analytics/services/*`) instead of sharing `buildProjectTaskStatsMap` and shared analytics helpers.
   - **Employee Directory & Lifecycle:** Shared actions cleanly live in `team.actions.ts` / `hr/services/*`, while UI directory modals & tables are partially duplicated between `UsersClient.tsx` (`800` LOC) and `HrEmployeesClient.tsx` (`1,127` LOC), and `UserDetailsDrawer.tsx` omits the 18 Business Analytics permissions from `lib/permissions-catalog.ts`.
   - **Client UX & Schema Drift Bugs:** `CalendarClient.tsx` hardcodes `'2026-12-01'` as "Today"; `ProfileClient.tsx` sends `'Focus Mode'` (rejected by server Zod `'In Focus'`) and `roleTitle` (ignored by server schema); `PasswordVaultWorkspace.tsx` decrypts up to 100 items sequentially instead of `Promise.all`; `NotificationsClient.tsx` calls `router.push(n.link)` unsanitized.
5. **Frontend Consolidation, Lazy Loading & Rendering Opportunities:**
   - **Reused Global Primitives (`components/common/`):** Multiple inline progress bars (`MyDay` was fixed; remaining duplicates exist in `AnalyticsClient`, `FinanceReportsClient`, `HrOnboardingDetailClient`, `MyOnboardingClient`, `MyTrainingClient`, and 8 `business-analytics` components), unpaginated raw tables (`AnalyticsClient`, `ReportsClient`, `Finance`, `HR`, `Drive`, `AuditLogsClient`), and un-deferred search fields firing synchronous filters or Server Actions per keystroke (`AuditLogsClient`, `UsersClient`, `HrEmployeesClient`, `Finance`, `BusinessAnalytics`, `Passwords`).
   - **Monolithic Components & Context:** `WorkspaceProvider.tsx` (`1,702` LOC, 30+ consumers re-rendering on any UI/data change), `DriveFoldersDocumentsClient.tsx` (`1,655` LOC), `ContractsClient.tsx` (`1,272` LOC), `MilestonesClient.tsx` (`1,188` LOC), `HrEmployeesClient.tsx` (`1,127` LOC), `HrOffboardingDetailClient.tsx` (`1,070` LOC), `UsersClient.tsx` (`800` LOC), `RolesClient.tsx` (`562` LOC).

---

## 2. Batch Execution Plan

| Batch | Modules | Core Goals |
| --- | --- | --- |
| **Batch 1 — Core Business** | `finance`, `hr`, `users`, `team`, `roles` | Add `repositories/` & `services/` to `team` and `roles`; eliminate Prisma from `finance`/`hr` actions; enforce `workspaceId` matching across `finance` auth, `team`, and `hr`; fix Zod raw-input bypasses; sync `UserDetailsDrawer` permissions catalog; lazy-load inline modals (`Roles`, `Users`, `HR`, `Finance`), share `ProgressBar`/`PaginationBar`, add `useDeferredValue`, batch DB inserts. |
| **Batch 2 — Operations** | `drive-management`, `calendar`, `notifications`, `profile`, `passwords`, `settings`, `providers` | Replace hardcoded `'default'` workspace IDs in `drive-management`, `passwords`, and `workspace.actions.ts`; fix `ProfileClient` availability/roleTitle & `CalendarClient` date bugs; sanitize `NotificationsClient` redirects; add `repositories/` for `drive-management`, `passwords`, and `providers`; parallelize vault decryption & batch Drive writes; reduce `WorkspaceProvider` unnecessary UI re-renders; lazy-load panels & add `PaginationBar`/`useDeferredValue`. |
| **Batch 3 — Reporting & Analytics** | `analytics`, `business-analytics`, `reports`, `dashboard`, `audit` | Add `repositories/` to `business-analytics`, `analytics`, and `audit`; fix cross-workspace audit log/analytics scoping; add `AbortSignal.timeout` on scheduled delivery HTTP `fetch`; skip unneeded Finance table loads; consolidate duplicate `workspaceSettings` lookups & stats math (`buildProjectTaskStatsMap`); dynamic-load drawers/charts, replace inline progress bars, add `PaginationBar` & `useDeferredValue`, add server CSV export action for `reports`. |
