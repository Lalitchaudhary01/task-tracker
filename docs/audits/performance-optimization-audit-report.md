# ArthoVista Task Manager — Code Audit & Performance Optimization Report

**Date:** 2026-12-08  
**Project Path:** `/Users/lalit-m4/arthovista/task-tracker/`  
**Stack:** Next.js 16.4.6 (App Router + Turbopack), TypeScript, Tailwind CSS v4, Prisma 6.19.3, PostgreSQL

---

## 1. Executive Summary

This audit analyzed full-stack execution paths across Authentication, `WorkspaceProvider`, Tasks, Notifications (Phases 1–5), HR, Finance, Drive Management, Business Analytics, and Next.js production bundles. Connecting observed Vercel runtime logs (`[perf:slow:auth]`, `[perf:slow:dashboard]`, `[perf:slow:action]`) to source code revealed five high-impact bottlenecks implemented safely in this pass:

1. **Notification Dispatcher Multi-Query Preflight Overhead (CRITICAL):** `NotificationDispatcherService` executed up to three separate Prisma queries (`User`, `WorkspaceSettings`, `UserNotificationPreference`) per dispatch. Replaced with a single PostgreSQL CTE (`fetchDispatcherPreflightBundle`) while preserving mock-friendly fallbacks for tests.
2. **Over-Fetching Nested Relations on Task Updates (CRITICAL):** `updateTaskStatusService` and scalar updates in `updateTaskService` fetched the full `TASK_DTO_INCLUDE` graph (attachments metadata, comments, nested replies, authors, roles, and history). Switched non-attachment updates to `TASK_SLIM_SELECT` (`updateTaskSlimReturn` + `serializeSlimTask`), with `mergeUpdatedTaskPayload` in `WorkspaceProvider` preserving already-loaded drawer details.
3. **25-Second No-Op Polling Re-Render Storm (CRITICAL):** Every idle poll tick caused `WorkspaceProvider` and `NotificationRealtimeEngine` to allocate a new `notifications` array reference and broadcast `syncing` -> `idle` snapshot updates, triggering unnecessary React context updates. Added strict no-op short-circuiting (`changed: false`) and `trackSnapshot: false` in `WorkspaceProvider`.
4. **Standalone Portal Bundle Coupling via `@/features/providers` (HIGH):** Seven Finance, Analytics, and Drive components imported `useWorkspaceToasts` from the `@/features/providers` barrel instead of directly using `useGlobalToasts` from `@/components/providers/ToastProvider`. Switched all seven consumers and enforced this isolation in tests.
5. **HR Over-Fetching, Finance Duplicate Row Scans & Unscoped Project Queries (HIGH):** Replaced full-table 5-relation employee scans in `getHrOverviewMetrics` with a slim scalar scan + `take: 6` join query; replaced full-table status scans in Finance reconciliation, milestones, and reports with SQL `groupBy` aggregations; and scoped `project.findMany` calls in four Finance services to `department: { workspaceId }`.

All 292 automated unit tests, schema validation, TypeScript check, ESLint, and production Next.js build (`96/96` routes) pass after the final edit.

---

## 2. Production Bottleneck Root Causes vs. Codebase Findings

| Area | Observed Symptom | Root Cause in Code | Resolution |
| :--- | :--- | :--- | :--- |
| **Tasks Mutations + Notifications** | `[perf:slow:action] tasks:update` (`4911.3ms`), `tasks:updateStatus` (`5414.9ms`) | Heavy `TASK_DTO_INCLUDE` return query + 3 separate inline post-write notification preflight queries over WAN PostgreSQL (`db.prisma.io:5432`) | Switched to `TASK_SLIM_SELECT` for status/scalar updates + 1-query CTE preflight in `NotificationDispatcherService` |
| **Client Dashboard Rendering** | Periodic UI re-render churn on idle sessions | `onDelta` in `WorkspaceProvider` returned a newly mapped `notifications` array even when `newItems` was empty and no `stateUpdates` changed | Added no-op reference equality preservation + `trackSnapshot: false` |
| **Auth Cold Start** | `[perf:slow:auth] auth:getStatus` (`2175ms–5027ms`, `queries=1, queryMs=2368.2`) | Single cold SQL probe (`ensureSystemCatalogWithUserProbe`) over cross-region TCP/TLS to `db.prisma.io`; concurrent requests share promise (`queries=0`) | Verified minimal (`1` query); region alignment (`sin1` in `vercel.json` vs `sfo1` execution) & PgBouncer documented below |
| **Finance / Analytics / Drive Chunks** | Standalone portals importing `@/features/providers` barrel | `useWorkspaceToasts` imported from `@/features/providers` barrel instead of `ToastProvider` | Replaced with `useGlobalToasts` from `@/components/providers/ToastProvider` across 7 files |
| **HR & Finance Queries** | Unnecessary payload weight & full-table scans | `getHrOverviewMetrics` joined 5 relations for all users to show 6 recent rows; Finance fetched full status lists instead of `groupBy`; 4 `project.findMany` queries lacked workspace filter | Split HR metrics (`take: 6` joins), switched Finance summaries to `groupBy`, added `department: { workspaceId }` filter |

---

## 3. Changes Applied (With File References)

### 3.1 Notification Dispatcher Single-Query Preflight CTE
- [notification.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/repositories/notification.repository.ts): Added `fetchDispatcherPreflightBundle()` executing a single PostgreSQL `$queryRaw` query returning `contacts`, `workspacePolicy`, and `userPreferences` JSON payloads (with automatic `Promise.all` fallback when `db.$queryRaw` is unavailable in unit-test mocks).
- [notification-dispatcher.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/services/notification-dispatcher.service.ts): Updated `executePreparedDispatch()` to call `fetchDispatcherPreflightBundle()` when no custom repository dependency overrides are supplied, eliminating 2 PostgreSQL network round-trips per notification dispatch.

### 3.2 Slim Task Update Return & Drawer Detail Preservation
- [task.repository.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/repositories/task.repository.ts): Added `TASK_SLIM_SELECT` and `updateTaskSlimReturn()` selecting only scalar task columns + `_count` (`attachments`, `comments`, `history`).
- [task-status.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/services/task-status.service.ts): Switched `updateTaskStatusService()` from `updateTaskWithOptionalAttachments` + `serializeTask` to `updateTaskSlimReturn` + `serializeSlimTask`.
- [task.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/tasks/services/task.service.ts): Switched `updateTaskService()` to `updateTaskSlimReturn` + `serializeSlimTask` when `attachmentsSync` is undefined (preserving full `TASK_DTO_INCLUDE` when syncing attachments). Also fixed an unreachable type bug caught by TypeScript (`updated.priority === 'Urgent'` instead of `'Critical'`).
- [WorkspaceProvider.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/providers/components/WorkspaceProvider.tsx): Added `mergeUpdatedTaskPayload()` in `updateTask()` and `updateTaskStatus()` so slim server responses preserve already-hydrated `attachments`, `comments`, and `history` in the UI without wiping open drawer state.

### 3.3 Notification Polling No-Op Re-Render Elimination
- [notification-sync.utils.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/utils/notification-sync.utils.ts): Extended `applyDeltaToNotificationList()` to compute and return `changed: boolean` and preserve the existing `currentItems` array reference when a delta produces zero additions, state changes, or filter removals.
- [realtime-sync.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/lib/realtime-sync.ts): Updated `NotificationRealtimeEngine.refreshNow()` to keep `this.snapshot.items` unchanged when `!merged.changed`.
- [useNotificationRealtimeSync.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/hooks/useNotificationRealtimeSync.ts): Added `trackSnapshot?: boolean` (default `true`) so callback-only subscribers avoid re-rendering on `syncing`/`idle` state transitions.
- [WorkspaceProvider.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/providers/components/WorkspaceProvider.tsx): Passed `trackSnapshot: false` to `useNotificationRealtimeSync` and short-circuited both `onDelta` and `onBroadcast` state updaters to return `prev` untouched on no-op polls or unchanged unread counts.

### 3.4 Standalone Portal Toast Decoupling
Replaced `useWorkspaceToasts` (`@/features/providers`) with `useGlobalToasts` (`@/components/providers/ToastProvider`) across all standalone Finance, Business Analytics, and Drive portal components:
- [FinanceLayout.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/components/layout/FinanceLayout.tsx)
- [AnalyticsPortalLayout.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/business-analytics/components/AnalyticsPortalLayout.tsx)
- [DriveAccessManagementClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/drive-management/components/DriveAccessManagementClient.tsx)
- [DriveOverviewClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/drive-management/components/DriveOverviewClient.tsx)
- [DriveClientsClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/drive-management/components/DriveClientsClient.tsx)
- [MyDriveClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/drive-management/components/MyDriveClient.tsx)
- [DriveFoldersDocumentsClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/drive-management/components/DriveFoldersDocumentsClient.tsx)

### 3.5 HR & Finance Query Optimization and Workspace Scoping
- [hr-dashboard.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/services/hr-dashboard.service.ts): Split `getHrOverviewMetrics()` user fetch into a slim 4-field aggregate query plus a `take: 6` 5-relation query for `recentEmployees`.
- [reconciliation.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/services/reconciliation.service.ts): Replaced `paymentReconciliationIssue.findMany` status scan with `groupBy({ by: ['status'], ... _count: { _all: true } })`.
- [milestone.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/services/milestone.service.ts): Replaced `projectMilestone.findMany` status/release scan with `groupBy({ by: ['status', 'releaseState'], ... })` and scoped `project.findMany` to `where: { department: { workspaceId: context.workspaceId } }`.
- [finance-report.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/services/finance-report.service.ts): Replaced `paymentReconciliationIssue.findMany` and `financeReminderJob.findMany` scans with `groupBy({ by: ['status'], ... })` and scoped `project.findMany` to `where: { department: { workspaceId: context.workspaceId } }`.
- [contract.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/services/contract.service.ts) & [payment-schedule.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/finance/services/payment-schedule.service.ts): Scoped `project.findMany` to `where: { department: { workspaceId: context.workspaceId } }`.

---

## 4. Build, Bundle & Verification Measurements

### Bundle & Build Comparison
- **Baseline Build:** Compiled in `3.1s`, TypeScript in `5.1s`, Static pages (`96/96`) in `369ms`; `.next/static` = `4.0M`, `.next/static/chunks` = `3.7M` (`7608` 512B blocks).
- **Post-Optimization Build (`npm run build`):** Compiled in `4.3s`, TypeScript in `8.0s`, Static pages (`96/96`) in `361ms`; `.next/static` = `4.0M`, `.next/static/chunks` = `3.7M` (`7640` 512B blocks); largest client chunks (`282K`, `276K`, `238K`, `224K`, `223K`). Zero standalone Finance, Business Analytics, or Drive source files import `@/features/providers`.

### Verification Suite Results (Executed After Final Code Edit)
| Check / Suite | Command | Result |
| :--- | :--- | :--- |
| Prisma Schema Validation | `npx prisma validate` | Passed (exit `0`) |
| TypeScript Check | `npx tsc --noEmit` | Passed (exit `0`) |
| ESLint Check | `npm run lint` | Passed (exit `0`) |
| Notifications Tests (Phases 1–5) | `npx tsx --test features/notifications/__tests__/phase*.test.ts` | `31/31` passed (`0` failed, `0` skipped) |
| Core / Auth / Tasks / Projects / HR / Team / Vault Tests | `npx tsx --test lib/__tests__/*.test.ts features/auth/__tests__/*.test.ts features/tasks/__tests__/*.test.ts features/projects/__tests__/*.test.ts features/hr/__tests__/*.test.ts features/team/__tests__/*.test.ts features/passwords/__tests__/*.test.ts` | `117/117` passed (`0` failed, `0` skipped) |
| Finance / Drive / Business Analytics Tests | `npx tsx --test features/finance/__tests__/*.test.ts features/drive-management/__tests__/*.test.ts features/business-analytics/__tests__/*.test.ts` | `144/144` passed (`0` failed, `0` skipped) |
| Production Next.js Build | `npm run build` (`BypassSandbox: true`) | Passed (`96/96` routes generated, exit `0`) |

---

## 5. Proposed Database & Hosting Recommendations (Not Applied — Pending Approval)

`prisma/schema.prisma`, `.env`, `vercel.json`, and cron routes were left untouched.

1. **PostgreSQL Composite Index Candidates (for `EXPLAIN ANALYZE` review before approval):**
   - `Task` currently indexes `[projectId, createdAt]`, `[assigneeId, createdAt]`, `[assignedById]`, `[createdAt]`, `[status]`, `[projectId, status]`, `[assigneeId, plannedDate]`, and `[assigneeId, status]`. Adding `@@index([assigneeId, dueDate])` and `@@index([projectId, dueDate])` would accelerate overdue/deadline queries once task volume grows.
   - `FinanceContract` can add `@@index([workspaceId, status, createdAt])` alongside existing indexes on `FinanceContractVersion` and `FinanceContractHistory`.
   - `AuditLog` already indexes `[actorId]`, `[action]`, `[targetType]`, `[createdAt]`, and `[actorId, createdAt]`; adding `@@index([targetType, createdAt])` can optimize target-filtered audit log views if volume grows.
   - `PaymentInstallment` already has `[workspaceId, status, dueDate]`, `[workspaceId, clientId]`, and `[paymentScheduleId]`, and `DriveFolderPermission` already indexes `[workspaceId, userId, revokedAt]`, `[clientId, revokedAt]`, `[expiresAt]`, `[googlePermissionId]`, and `[googleSyncStatus]` — no immediate changes needed on those two tables.
2. **Function-to-Database Region & Connection Pooling Alignment:**
   - [vercel.json](file:///Users/lalit-m4/arthovista/task-tracker/vercel.json) pins `regions: ["sin1"]`, while observed Vercel runtime logs ran in `sfo1` against `db.prisma.io:5432` (~`2.3s` per cold TCP/TLS + single-query round-trip). Ensure runtime function region and database region match cleanly and use a pooled connection URL (`?pgbouncer=true` / pooling appropriate for serverless functions) without adding Redis or third-party caches.
3. **Cron Safety Confirmation:**
   - Both [finance-reminders route](file:///Users/lalit-m4/arthovista/task-tracker/app/api/cron/finance-reminders/route.ts) and [analytics-reports route](file:///Users/lalit-m4/arthovista/task-tracker/app/api/cron/analytics-reports/route.ts) remain `PAUSED` (`503` on execution checks), no cron jobs were added to `vercel.json`, and no database push, migration, or Git push was executed.
