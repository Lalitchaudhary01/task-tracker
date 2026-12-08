# Global Notification Centre — Phase 3 Implementation Report

**Phase:** Phase 3 — Global UI, Notification Preferences & Multi-Portal Integration  
**Date:** December 8, 2026  
**Scope:** Global notification bell, upgraded Notification Centre UI, `/dashboard/settings/notifications` preference management backed by `UserNotificationPreference`, role-based accessibility across all Task Manager roles, and multi-portal header integration (excluding Sales CRM).

---

## 1. Initial Audit Findings

1. **Portal Notification Access Gaps:**
   - Main Dashboard (`/dashboard/*`) rendered notifications inside `components/layout/Header.tsx`, but non-task clicks ignored `n.link` and always redirected to `/dashboard/notifications`, the dropdown lacked `"View all notifications"` / `"Preferences"` links, and the unread badge had no `99+` overflow cap.
   - `components/layout/Sidebar.tsx` exposed `{ label: 'Notifications', href: '/dashboard/notifications' }` exclusively to `EMPLOYEE`, hiding it from `ADMIN`, `MANAGER`, `TEAM_LEAD`, `VIEWER`, and custom roles.
   - `app/hr/layout.tsx` and `app/admin/finance-access/layout.tsx` wrapped inside `WorkspaceProvider` using `loadHrWorkspaceReferenceBundle`, which hardcoded `notifications: []` and `notificationUnreadCount: 0`.
   - `HrLayout.tsx`, `FinanceLayout.tsx`, `AnalyticsPortalLayout.tsx`, and `DrivePortalLayout.tsx` had no notification bell in their headers.
2. **Preferences & Policy Enforcement Gaps:**
   - Backend models and `UserNotificationPreference` upsert actions already existed from Phase 1, but had no UI (`NotificationPreferencesClient`), no `"Reset to Defaults"` action (`resetMyNotificationPreferencesAction`), and no mandatory `SECURITY` in-app opt-out guard.
   - `lib/auth-client.ts` restricted `/dashboard/settings/*` to `settings.view`/`settings.manage`, which would block non-admin employees from `/dashboard/settings/notifications` unless explicitly exempted before the settings guard.

---

## 2. Existing Components & Services Reused

- Phase 1 & 2 Server Actions and Services (`getNotificationFeedAction`, `getUnreadNotificationSummaryAction`, `markNotificationReadAction`, `markNotificationUnreadAction`, `markAllNotificationsReadAction`, `archiveNotificationAction`, `restoreNotificationAction`, `archiveAllReadNotificationsAction`, `getMyNotificationPreferencesAction`, `upsertMyNotificationPreferenceAction`).
- `WorkspaceProvider` notification state and optimistic rollback handlers (`unreadNotificationCount`, `markNotificationRead`, `markAllNotificationsRead`, `openTaskDrawer`).
- Shared UI primitives (`PageHeader`, `EmptyState`, `ConfirmDialog`).
- Centralized notification schema (`Notification`, `UserNotificationPreference`, `NotificationTemplate`) without creating any duplicate tables or cron routes.

---

## 3. New Components & Files Created

- `features/notifications/constants/notification.constants.ts` — Client-safe metadata for all 9 `NotificationCategory` values (`NOTIFICATION_CATEGORY_META`), verified event catalog derived exclusively from `NOTIFICATION_EVENT_TYPES` (`NOTIFICATION_EVENT_CATALOG`), `formatNotificationUnreadBadge` (`99+` overflow cap), `formatNotificationRelativeTime`, and `getSafeNotificationHref`.
- `features/notifications/constants/index.ts` — Constants barrel export.
- `features/notifications/components/NotificationCategoryVisuals.tsx` — Shared `NotificationCategoryIcon` and `getNotificationSeverityBadgeClass` reused by both the Bell dropdown and Notification Centre cards.
- `features/notifications/components/NotificationBellDropdown.tsx` — Reusable, accessible bell popover/dropdown (desktop & mobile responsive, Escape/outside-click handling, `99+` badge cap, refresh button with loading indicator, error retry banner, empty state, mark-read, mark-all-read, safe destination routing, `"View all notifications"` and `"Preferences"` links).
- `features/notifications/components/WorkspaceNotificationBell.tsx` — `WorkspaceProvider`-connected bell adapter used in `Header.tsx` and `HrLayout.tsx`.
- `features/notifications/components/PortalNotificationBell.tsx` — Lightweight standalone bell adapter with deduplicated summary fetch for portals without `WorkspaceProvider` (`FinanceLayout`, `AnalyticsPortalLayout`, `DrivePortalLayout`).
- `features/notifications/components/NotificationPreferencesClient.tsx` — Full personal notification preference UI supporting Global toggles (`Allow Notifications`, `In-App`, `Email`, `WhatsApp`), 9 Module/Category overrides, Event-level overrides grouped/filtered by module, inherited rule indicators, workspace policy indicators, locked Mandatory Security in-app enforcement, and `"Reset to Defaults"` confirmation.
- `app/dashboard/settings/notifications/page.tsx` — App Router route page rendering `<NotificationPreferencesClient />`.
- `features/notifications/__tests__/phase3-notifications.test.ts` — Phase 3 automated tests.
- `docs/audits/global-notification-centre-phase-3-report.md` — This Phase 3 report.

---

## 4. Existing Files Modified

- `features/notifications/utils/notification.utils.ts` — Added mandatory `SECURITY` and urgent `SYSTEM` in-app override inside `resolveEffectiveChannelPreference`.
- `features/notifications/services/notification-dispatcher.service.ts` — Passed `severity: item.severity` into `resolveEffectiveChannelPreference`.
- `features/notifications/repositories/notification-preference.repository.ts` — Added `resetUserNotificationPreferencesRecord`.
- `features/notifications/services/notification-preference.service.ts` — Enforced mandatory `SECURITY` in-app opt-out guard on upserts and added `resetUserNotificationPreferencesService`.
- `features/notifications/actions/notification.actions.ts` — Added `resetMyNotificationPreferencesAction`.
- `features/notifications/components/NotificationsClient.tsx` — Upgraded Notification Centre cards with `NotificationCategoryIcon`, `formatNotificationRelativeTime`, `"Open task details"` / `"Open destination"` action links, Refresh & Preferences header buttons, `ConfirmDialog` confirmation before bulk `Archive Read`, skeleton loader rows, and accessible tabs.
- `features/notifications/components/index.ts` — Exported all new bell and preferences components.
- `components/layout/Header.tsx` — Replaced duplicate inline bell markup with `<WorkspaceNotificationBell />` and added `/dashboard/settings/notifications` to breadcrumbs.
- `components/layout/Sidebar.tsx` — Exposed `Notifications` nav link with `formatNotificationUnreadBadge(unreadCount)` badge across all roles (`ADMIN`, `MANAGER`, `TEAM_LEAD`, `EMPLOYEE`, `VIEWER`, and custom roles).
- `lib/auth-client.ts` — Permitted `/dashboard/settings/notifications` for all authenticated roles while keeping `/dashboard/settings` gated by `settings.view`/`settings.manage`.
- `lib/workspace-loader.ts` — Updated `loadHrWorkspaceReferenceBundle` to hydrate `notifications` and `notificationUnreadCount` in parallel from `loadWorkspaceUserFeeds`.
- `features/hr/components/HrLayout.tsx` — Integrated `<WorkspaceNotificationBell enableTaskDrawer={false} />` in HR top bar.
- `features/finance/components/layout/FinanceLayout.tsx` — Integrated `<PortalNotificationBell />` in Finance top bar (preserving isolation from `WorkspaceProvider`).
- `features/business-analytics/components/AnalyticsPortalLayout.tsx` — Integrated `<PortalNotificationBell />` in Analytics top bar (preserving isolation from `WorkspaceProvider`).
- `features/drive-management/components/DrivePortalLayout.tsx` — Integrated `<PortalNotificationBell />` in Drive Management top bar.
- `features/settings/components/SettingsClient.tsx` — Added `"Personal Notification Preferences"` card linking to `/dashboard/settings/notifications` inside the Notifications settings tab.
- `features/profile/components/ProfileClient.tsx` — Added `"Notification Preferences"` action link in Profile header.
- `features/notifications/__tests__/phase2-notifications.test.ts` — Updated Header consumer assertion to reflect extraction into `WorkspaceNotificationBell.tsx`.

---

## 5. Notification Bell Integration

- Extracted shared `NotificationBellDropdown` UI so bell count formatting (`99+`), Escape/click-outside dismissal, desktop popover (`sm:w-[min(92vw,370px)]`), mobile full-width sheet (`fixed inset-x-3 top-14`), error retry, mark-read, mark-all-read, safe destination links, and `"View all notifications"` / `"Preferences"` navigation work uniformly everywhere.
- `Header.tsx` & `HrLayout.tsx` reuse `WorkspaceProvider` state with zero extra initial fetches; `PortalNotificationBell` deduplicates summary fetches in standalone portals (`Finance`, `Analytics`, `Drive`) and loads the latest 12 notifications on demand when opened.

---

## 6. Notification Centre UI Implementation

- Upgraded `/dashboard/notifications` ([NotificationsClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/NotificationsClient.tsx)) cleanly on top of Phase 2 cursor pagination (`getNotificationFeedAction`).
- Added module/category icons, relative timestamps, direct `"Open task details"` / `"Open destination"` callout, `Refresh` button, `Preferences` link, loading skeleton rows, empty state, error retry banner, and `ConfirmDialog` confirmation before bulk archiving read notifications.

---

## 7. Preference Settings Implementation

- Route: `/dashboard/settings/notifications` ([page.tsx](file:///Users/lalit-m4/arthovista/task-tracker/app/dashboard/settings/notifications/page.tsx) → [NotificationPreferencesClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/NotificationPreferencesClient.tsx)).
- Connected directly to `UserNotificationPreference` PostgreSQL records via `getMyNotificationPreferencesAction`, `upsertMyNotificationPreferenceAction`, and `resetMyNotificationPreferencesAction`.
- Uses only actual implemented event types from `NOTIFICATION_EVENT_TYPES` inside `NOTIFICATION_EVENT_CATALOG`.
- Enforces mandatory in-app `SECURITY` and critical `SYSTEM` (`URGENT`) notification delivery in backend dispatcher & preference service while showing inherited rules and active workspace policy overrides clearly in the UI.

---

## 8. Multi-Portal Integration

| Portal / Area | Layout | Bell Integration | Notes |
|---|---|---|---|
| Main Dashboard (`/dashboard/*`) | `DashboardLayout` + `Header.tsx` | `<WorkspaceNotificationBell />` | Uses `WorkspaceProvider` + `openTaskDrawer` |
| HR Portal (`/hr/*`) | `HrLayout.tsx` | `<WorkspaceNotificationBell enableTaskDrawer={false} />` | Hydrated SSR feed in `loadHrWorkspaceReferenceBundle` |
| Admin Finance Access (`/admin/finance-access`) | `DashboardLayout` | `<WorkspaceNotificationBell />` | Inherits `Header.tsx` + hydrated SSR feed |
| Finance Portal (`/finance/*`) | `FinanceLayout.tsx` | `<PortalNotificationBell />` | Standalone; zero `WorkspaceProvider` coupling |
| Business Analytics Portal (`/analytics/*`) | `AnalyticsPortalLayout.tsx` | `<PortalNotificationBell />` | Standalone; zero `WorkspaceProvider` coupling |
| Drive Portal (`/admin/drive-management/*`) | `DrivePortalLayout.tsx` | `<PortalNotificationBell />` | Standalone; shares `getSafeNotificationHref` |
| Sales CRM | — | Not touched | Strictly out of scope |

---

## 9. RBAC and Security

- Every notification preference action (`getMyNotificationPreferencesAction`, `upsertMyNotificationPreferenceAction`, `resetMyNotificationPreferencesAction`) authenticates with `requireAuth()` and binds strictly to `user.workspaceId` and `user.id` from the server session.
- `isRouteAllowedForUser` allows `/dashboard/notifications` and `/dashboard/settings/notifications` for all authenticated roles (`ADMIN`, `MANAGER`, `TEAM_LEAD`, `EMPLOYEE`, `VIEWER`, and custom roles) while keeping Workspace Admin settings (`/dashboard/settings`) restricted by `settings.view`/`settings.manage`.
- `Sidebar.tsx` now gives every role direct access to `/dashboard/notifications` without granting new RBAC catalog permissions.
- Mandatory Security in-app notifications cannot be disabled either via Server Action or backend dispatcher preference evaluation.

---

## 10. Test Results

### 10.1 Schema, TypeScript & Lint Checks
- `npx prisma validate && npx tsc --noEmit` → **Passed (exit code 0)**
- `npm run lint` (`eslint`) → **Passed (exit code 0, 0 errors, 0 warnings)**

### 10.2 Automated Tests (`phase3`, `phase2`, `phase1` + 10 regression suites)
Executed via:
```bash
npx tsx --test \
  features/notifications/__tests__/phase3-notifications.test.ts \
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
  lib/__tests__/audit-hardening.test.ts \
  features/auth/__tests__/auth-module.test.ts
```
- **Observed Result:** **93/93 tests passed (0 failed, 0 skipped)**.
- **Test Mode Note:** Automated service/preference/pagination/security tests execute against in-memory/mocked repository stores and source/RBAC assertions; UI components and route/build safety were verified through `tsc`, `eslint`, and full Next.js production build.

### 10.3 Production Build
- `npm run build` (`next build`, Next.js 16.4.6 Turbopack) → **Passed (exit code 0)**; compiled cleanly, TypeScript check passed, and built all 96/96 routes including `/dashboard/notifications` and `/dashboard/settings/notifications`.

### 10.4 Strict Safety Verification
- `/api/cron/finance-reminders` and `/api/cron/analytics-reports` remain **PAUSED**.
- `vercel.json` was untouched and contains zero `crons` entries.
- No `prisma db push`, database reset, Git commit/push, or deployment was executed.

---

## 11. Remaining Gaps

- **Live Browser E2E Verification:** Authenticated multi-role visual walkthrough across desktop/mobile viewports and live database preference round-trip (creating, updating, and resetting rows in `UserNotificationPreference` against PostgreSQL) remain to be tested in staging/browser once approved for deployment.
- **No Real-Time Push Yet:** Unread badges update on navigation, SSR hydration, explicit refresh, and local mutations; lightweight polling / SSE belongs to Phase 4/5.

---

## 12. Recommended Phase 4 Scope

1. **Cross-Module Missing Event Triggers & Multi-Channel Email Dispatch:**
   - Wire missing triggers identified in the audit (Task status transitions, Project member updates, HR offboarding lifecycle, internal Finance payment/refund/contract/milestone alerts, Password Vault share alerts).
   - Connect shared transactional email transport to `NotificationDispatcherService` so users with `emailEnabled: true` (when `WorkspaceSettings.emailNotifications: true`) receive actual email notifications.
2. **Real-Time Presence / Visibility-Aware Polling:**
   - Add visibility-aware lightweight unread polling or SSE (`/api/notifications/stream`) across `WorkspaceNotificationBell` and `PortalNotificationBell` without adding external Redis dependencies.
