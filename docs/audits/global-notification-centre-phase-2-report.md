# Global Notification Centre — Phase 2 Implementation Report

**Phase:** Phase 2 — Notification APIs, Feed Management, Pagination & Unread Accuracy  
**Date:** December 8, 2026  
**Prerequisite Verification:** Confirmed live PostgreSQL database schema was already synchronized cleanly with Phase 1 (`Notification` has 18 columns and 8 indexes; `UserNotificationPreference` and `NotificationTemplate` tables exist; 17 legacy notifications preserved with `workspaceId = "default"`).

---

## 1. Initial Audit Findings

Before writing Phase 2 code, inspection of the Phase 1 codebase (`features/notifications/`, `lib/workspace-loader.ts`, `features/providers/`, `components/layout/Header.tsx`, `components/layout/Sidebar.tsx`) identified the following gaps:
1. **Offset-only feed & missing filters:** `listUserNotificationRecords` only supported offset `page`/`pageSize` (`unreadOnly`, `category`, `search`, `includeArchived`), with no cursor pagination, no `READ` vs `ALL` vs `ARCHIVED` status filter, no `severity` filter, and no `oldest`/`newest` sort toggle.
2. **Client-side unread undercounting:** `lib/workspace-loader.ts` loaded only the latest `LIMIT 40` notifications without an exact DB unread count, causing `Header.tsx`, `Sidebar.tsx`, and `NotificationsClient.tsx` to derive `unreadCount` solely from those 40 rows.
3. **Missing lifecycle operations:** No `markNotificationUnread`, `restoreNotification`, or `archiveAllReadNotifications` actions existed; single-item mutations used `updateMany` without returning fresh transactional unread counts or verifying record ownership separately (`404`); `WorkspaceProvider.tsx` did not roll back optimistic read updates on Server Action failure.
4. **`NotificationsClient.tsx` relied solely on the 40-item SSR array:** No server-backed pagination, search, category/severity filters, archive/restore controls, or loading/error states existed.

---

## 2. Existing Functionality Reused

- Preserved Phase 1 `NotificationDispatcherService` (`dispatch`, `dispatchBatch`, `dispatchToWorkspaceAdmins`) and all migrated domain triggers (Tasks, Projects, HR, Drive, Business Analytics).
- Reused `Notification` PostgreSQL composite indexes (`[workspaceId, userId, read, archivedAt, createdAt]` and `[workspaceId, userId, category, archivedAt, createdAt]`).
- Preserved `getSafeNotificationHref` internal navigation sanitization, `openTaskDrawer` task deep-linking, and `Header.tsx` / `Sidebar.tsx` layout structure.
- Preserved legacy compatibility actions (`markNotificationReadAction`, `markAllNotificationsReadAction` in `features/providers/actions/workspace.actions.ts`, and `listNotificationsAction` in `features/notifications/actions/notification.actions.ts`).

---

## 3. New Files Created

- `features/notifications/services/notification-unread.service.ts` — Centralized unread-count summary service using database `GROUP BY category` aggregation.
- `features/notifications/__tests__/phase2-notifications.test.ts` — Automated Phase 2 unit, security, cursor-pagination, and regression invariant test suite.
- `docs/audits/global-notification-centre-phase-2-report.md` — Phase 2 implementation and verification report.

---

## 4. Existing Files Modified

- `types/index.ts` — Added `notificationUnreadCount?: number` to `WorkspaceBundle`.
- `features/notifications/types/notification.types.ts` — Added Phase 2 cursor pagination, filter/sort, unread summary (`UnreadCountSummary`), and mutation result (`NotificationMutationResult`) types.
- `features/notifications/schemas/notification.schemas.ts` — Added `notificationFeedStatusSchema`, `notificationSortOrderSchema`, and `notificationFeedQuerySchema`.
- `features/notifications/utils/notification.utils.ts` — Added `ALL_NOTIFICATION_CATEGORIES`, `createEmptyCategoryUnreadMap`, `summarizeCategoryUnreadRows`, `encodeNotificationCursor`, and `decodeNotificationCursor`.
- `features/notifications/repositories/notification.repository.ts` — Added `buildNotificationFeedWhere`, `buildSeekCursorCondition`, `aggregateUserUnreadCountsByCategory`, `fetchNotificationFeedPageRecords`, `executeOwnedNotificationMutation` (shared ownership-verified transaction helper), `markAllUserNotificationsReadTx`, and `archiveAllReadUserNotificationsTx`.
- `features/notifications/services/notification-feed.service.ts` — Implemented `getNotificationFeedService`, `markNotificationReadService`, `markNotificationUnreadService`, `archiveNotificationService`, `restoreNotificationService`, `markAllNotificationsReadService`, and `archiveAllReadNotificationsService`.
- `features/notifications/services/index.ts` — Re-exported `notification-unread.service.ts`.
- `features/notifications/actions/notification.actions.ts` — Added thin Server Actions (`getNotificationFeedAction`, `getUnreadNotificationSummaryAction`, `markNotificationUnreadAction`, `restoreNotificationAction`, `archiveAllReadNotificationsAction`) and upgraded read/archive actions to return `NotificationMutationResult`.
- `lib/workspace-loader.ts` — Added authoritative SQL `notificationUnreadCount` calculation inside `loadWorkspaceUserFeeds` and `loadWorkspaceBundleSingleQuery`, deterministic secondary sort (`ORDER BY n."createdAt" DESC, n."id" DESC`), and `notificationUnreadCount` mapping onto `WorkspaceBundle`.
- `features/providers/services/workspace.service.ts` — Updated `markNotificationReadService` and `markAllNotificationsReadService` to return `NotificationMutationResult`.
- `features/providers/actions/workspace.actions.ts` — Updated `markNotificationReadAction` and `markAllNotificationsReadAction` to return `ActionResult<NotificationMutationResult>`.
- `features/providers/components/WorkspaceProvider.tsx` — Added `unreadNotificationCount` state hydrated from `WorkspaceBundle`, optimistic rollback on Server Action errors, and `markNotificationUnread`, `archiveNotification`, `restoreNotification`, `archiveAllReadNotifications`, and `syncNotificationUnreadCount` handlers.
- `components/layout/Header.tsx` — Updated header bell badge/count to read authoritative `unreadNotificationCount`.
- `components/layout/Sidebar.tsx` — Updated Employee sidebar notification badge to read authoritative `unreadNotificationCount`.
- `features/notifications/components/NotificationsClient.tsx` — Upgraded Notification Centre view to use `getNotificationFeedAction` cursor pagination, `ALL | UNREAD | READ | ARCHIVED` tabs, category & severity filters, debounced search, `newest | oldest` sorting, per-item mark read/unread and archive/restore controls, `Archive Read` bulk action, and loading/empty/error states.

---

## 5. API and Server Action Changes

All Server Actions live in `features/notifications/actions/notification.actions.ts` (`'use server'`) and follow `Server Action → Service → Repository → PostgreSQL`:
- `getNotificationFeedAction(rawQuery)`: Cursor-paginated feed with status/category/severity/search/sort filters and Zod validation.
- `getUnreadNotificationSummaryAction()`: Returns `{ unreadCount, byCategory }`.
- `getUnreadNotificationCountAction()`: Returns `{ unreadCount }`.
- `markNotificationReadAction(notificationId)` & `markNotificationUnreadAction(notificationId)`: Ownership-verified read/unread toggles returning authoritative `{ updated, unreadCount, byCategory }`.
- `archiveNotificationAction(notificationId)` & `restoreNotificationAction(notificationId)`: Ownership-verified soft archive/restore preserving `read` state while adjusting active unread counts.
- `markAllNotificationsReadAction()` & `archiveAllReadNotificationsAction()`: Transactional bulk updates returning affected `count` + updated `{ unreadCount, byCategory }`.

---

## 6. Pagination and Filtering Implementation

- **Deterministic Keyset Cursor Pagination:** Queries sort by `[{ createdAt: dir }, { id: dir }]` (`desc` for `newest`, `asc` for `oldest`) and apply explicit keyset seek predicates:
  - `newest`: `(createdAt < cDate) OR (createdAt = cDate AND id < cId)`
  - `oldest`: `(createdAt > cDate) OR (createdAt = cDate AND id > cId)`
- **Safety Against Identical Timestamps & Concurrent Mutations:** Fetching `limit + 1` rows determines `hasMore` accurately without offset drift, and encoding the last item's `{ createdAt, id }` into a validated `base64url` cursor prevents duplicates or skipped rows even when multiple notifications share identical timestamps. Tampered/invalid cursors are rejected cleanly with `400 Invalid pagination cursor.`
- **Filtering:**
  - Status (`ALL` / `UNREAD` / `READ` exclude archived via `archivedAt: null`; `ARCHIVED` filters `archivedAt: { not: null }`)
  - Optional `category` (`NotificationCategory`), `severity` (`NotificationSeverity`), and case-insensitive `search` across `title` and `message`.

---

## 7. Unread-Count Implementation

- **Single-Query Category Aggregation:** `aggregateUserUnreadCountsByCategory` executes `prisma.notification.groupBy({ by: ['category'], where: { workspaceId, userId, read: false, archivedAt: null }, _count: { _all: true } })`, computing both total `unreadCount` and per-category breakdown `byCategory` in one query without loading notification rows into memory.
- **Transactional Consistency:** Every single-item and bulk mutation (`MARK_READ`, `MARK_UNREAD`, `ARCHIVE`, `RESTORE`, `markAllRead`, `archiveAllRead`) computes updated `UnreadCountSummary` inside the same `prisma.$transaction`, eliminating stale badge counts.
- **Zero-Extra-Query Dashboard SSR:** `lib/workspace-loader.ts` embeds `notificationUnreadCount` directly inside the existing consolidated CTE query.

---

## 8. Security and Workspace Isolation

- **Zero Client Trust:** Every Server Action derives `user.id` and `user.workspaceId` exclusively from `requireAuth()`; client-supplied `userId`/`workspaceId`/`role` are never accepted.
- **Ownership Verification Before Modification:** `executeOwnedNotificationMutation` verifies `{ id, userId, workspaceId }` inside a transaction before modifying any row; cross-user or cross-workspace IDs fail cleanly with `Notification not found.`
- **Zod Input Validation:** All query filters, IDs, pagination bounds (`limit` `1..100`), and search lengths (`<= 120`) are validated via `notificationFeedQuerySchema` and `notificationIdSchema`; decoded cursors are validated for timestamp and ID integrity.
- **XSS / Open-Redirect Protection:** Preserved `getSafeNotificationHref` in `NotificationsClient.tsx` and safe internal links (`sanitizeNotificationLink`).

---

## 9. Performance Improvements

- Eliminated client-side filtering/slicing workarounds beyond 40 items for `/dashboard/notifications` using database-level keyset pagination (`take: limit + 1`).
- Replaced separate unread counts with a single `groupBy(['category'])` aggregation utilizing existing Phase 1 composite indexes (`[workspaceId, userId, read, archivedAt, createdAt]` and `[workspaceId, userId, category, archivedAt, createdAt]`).
- Added 250ms search debouncing and monotonic request sequence tracking (`requestSeqRef`) in `NotificationsClient.tsx` to avoid redundant overlapping Server Action calls.
- Consolidated SSR unread count directly into `loadWorkspaceBundleSingleQuery` and `loadWorkspaceUserFeeds` (0 additional DB queries).
- Optimistic updates in `WorkspaceProvider.tsx` prevent UI lag while cleanly rolling back if an action fails.

---

## 10. Tests Executed and Actual Results

### 10.1 Schema, TypeScript & Lint Checks
- `npx prisma validate && npx tsc --noEmit` → **Passed (exit code 0, 0 errors)**
- `npm run lint` (`eslint`) → **Passed (exit code 0, 0 errors/warnings)**

### 10.2 Automated Unit & Security Test Suite (In-Memory / Mocked Repository Tests)
Executed via:
```bash
npx tsx --test \
  features/notifications/__tests__/phase2-notifications.test.ts \
  features/notifications/__tests__/phase1-notifications.test.ts \
  features/providers/__tests__/operations-batch2.test.ts \
  features/tasks/__tests__/task-module.test.ts \
  features/projects/__tests__/project-module.test.ts \
  features/drive-management/__tests__/phase6-requests-activity.test.ts \
  features/hr/__tests__/phase4-onboarding-training.test.ts \
  features/finance/__tests__/phase5-collections-reminders.test.ts \
  features/business-analytics/__tests__/phase9-scheduled-reports.test.ts \
  lib/__tests__/performance-optimization.test.ts \
  lib/__tests__/audit-hardening.test.ts
```
- **Observed Result:** **84/84 tests passed (0 failed, 0 skipped)**.
- **Important Distinction:** Tests inside `phase1-notifications.test.ts` and `phase2-notifications.test.ts` validate service logic, cursor seek pagination on identical timestamps, cross-user/cross-workspace isolation, preference rules, unread count state transitions, Zod bounds, unauthenticated Server Action rejection, and source invariants using **in-memory repository fakes** (not mutating live production data).

### 10.3 Read-Only Live PostgreSQL Query Check (Non-Mutating)
Executed a read-only Prisma query script against live PostgreSQL (`db.prisma.io:5432`) replicating `groupBy` unread aggregation and 2-page keyset cursor pagination across existing non-archived rows:
- **Observed Result:** `groupedUnread: [{ category: "GENERAL", _count: { _all: 2 } }]`, `page1Returned: 5`, `hasMore: true`, `page2Count: 5`, `overlapCount: 0` (exit code 0).

### 10.4 Production Build
- `npm run build` (`next build` with Next.js 16.4.6 Turbopack) → **Passed (exit code 0)**; compiled cleanly, TypeScript check passed, and generated all 95 static/PPR routes and API endpoints cleanly.

### 10.5 Cron Restriction Confirmation
- `/api/cron/finance-reminders` and `/api/cron/analytics-reports` remain **PAUSED**.
- `vercel.json` has zero `crons` entries and was not modified.

---

## 11. Remaining Blockers

- **End-to-End Authenticated Live DB Integration Test:** Live PostgreSQL writes (`markUnread`, `archive`, `restore`, `markAllRead`, `archiveAllRead`) are verified in unit tests via in-memory repository simulation + read-only query checks on live data so no test mutations polluted the existing production database. Full authenticated UI/DB end-to-end testing should run in a dedicated staging/test database environment.

---

## 12. Phase 3 Recommendations

1. **Global Navigation & Cross-Portal Notification Presence:**
   - Extract a shared `<NotificationBell />` dropdown component from `Header.tsx` and mount it across standalone portals (`HrLayout`, `FinanceLayout`, `AnalyticsPortalLayout`, `DrivePortalLayout`).
   - Add `{ label: 'Notifications', href: '/dashboard/notifications' }` to `Sidebar.tsx` for all roles (not only `EMPLOYEE`), add a `"View all notifications"` footer link inside the dropdown, and fix non-task clicks in `Header.tsx` dropdown to navigate via `getSafeNotificationHref(n.link)`.
2. **Real-Time / Visibility-Aware Polling & Preferences UI:**
   - Add visibility-aware lightweight polling (or SSE endpoint) for `getUnreadNotificationSummaryAction()`.
   - Add a Notification Preferences settings UI bound to `getMyNotificationPreferencesAction` / `upsertMyNotificationPreferenceAction`.
