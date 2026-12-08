# Global Notification Centre — Phase 1 Implementation Report

**Phase:** Phase 1 — Database Foundation & Core Notification Service  
**Date:** December 8, 2026  
**Scope Rule:** Phase 1 foundation & trigger refactoring only (Phase 2 UI/API rollout not started; all cron jobs remain paused; production database schema push not applied pending approval).

---

## 1. Files Created and Modified

### 1.1 Files Created
- `features/notifications/types/notification.types.ts`
- `features/notifications/types/index.ts`
- `features/notifications/schemas/notification.schemas.ts`
- `features/notifications/schemas/index.ts`
- `features/notifications/utils/notification.utils.ts`
- `features/notifications/utils/index.ts`
- `features/notifications/repositories/notification.repository.ts`
- `features/notifications/repositories/notification-preference.repository.ts`
- `features/notifications/repositories/notification-template.repository.ts`
- `features/notifications/repositories/index.ts`
- `features/notifications/services/notification-dispatcher.service.ts`
- `features/notifications/services/notification-feed.service.ts`
- `features/notifications/services/notification-preference.service.ts`
- `features/notifications/services/notification-template.service.ts`
- `features/notifications/services/index.ts`
- `features/notifications/actions/notification.actions.ts`
- `features/notifications/actions/index.ts`
- `features/notifications/__tests__/phase1-notifications.test.ts`
- `docs/audits/global-notification-centre-phase-1-report.md`

### 1.2 Files Modified
- `prisma/schema.prisma` — Additive extension to `Notification`, `User` relations, new enums (`NotificationCategory`, `NotificationSeverity`, `NotificationChannel`, `NotificationPreferenceScope`), and new models (`UserNotificationPreference`, `NotificationTemplate`).
- `lib/prisma.ts` — Updated `hasCurrentModels` guard for `userNotificationPreference` and `notificationTemplate`.
- `lib/audit.ts` — Added `'NOTIFICATION_TEMPLATE'` to `AuditLogInput['targetType']`.
- `lib/workspace-loader.ts` — Selected additive `Notification` fields (`workspaceId`, `actorId`, `category`, `eventType`, `severity`, `readAt`, `archivedAt`) and added `AND n."workspaceId" = ${workspaceId} AND n."archivedAt" IS NULL` filtering.
- `types/index.ts` — Added `NotificationCategoryKey`, `NotificationSeverityKey`, `NotificationChannelKey`, and optional fields on `NotificationItem`.
- `features/providers/repositories/workspace.repository.ts` — Fixed `upsertWorkspaceSettingsRecord` `create` fallback to persist supplied `emailNotifications`, `deadlineReminders`, `commentMentions`, `timezone`, `dateFormat`, `workingDays`, `defaultTaskView`, and `density`; updated legacy `markUserNotificationRead`/`markAllUserNotificationsRead` helpers to populate `readAt` and accept optional `workspaceId`.
- `features/providers/services/workspace.service.ts` — Routed `markNotificationReadService` and `markAllNotificationsReadService` to `features/notifications/services/notification-feed.service.ts`.
- `features/tasks/services/task.service.ts` — Routed task creation and update assignment notifications through `NotificationDispatcherService.dispatch`.
- `features/tasks/services/task-assignment.service.ts` — Routed task reassignment notifications through `NotificationDispatcherService.dispatch`.
- `features/tasks/services/task-comments.service.ts` — Routed task comment, admin note, and reply notifications through `NotificationDispatcherService.dispatch`.
- `features/tasks/services/task-notes.service.ts` — Routed workspace note mention notifications through `runAfterResponseSafely` + `NotificationDispatcherService.dispatch`.
- `features/projects/services/project.service.ts` — Routed multi-recipient project creation member notifications through `NotificationDispatcherService.dispatch`.
- `features/hr/services/employee-document.service.ts` — Routed document verification rejection/renewal and manual expiry reminder notifications through `NotificationDispatcherService.dispatch`.
- `features/hr/services/onboarding.service.ts` — Migrated `createDeduplicatedNotification` and `createDeduplicatedNotificationsBatch` to delegate to `NotificationDispatcherService` (`UNREAD_OR_SAME_DAY`) and updated onboarding assignment/completion triggers to supply `workspaceId`, `actorId`, `category: 'HR'`, and typed `eventType`.
- `features/hr/services/training.service.ts` — Updated training assignment, certification, and manual onboarding/training reminder triggers to supply `workspaceId`, `actorId`, `category: 'HR'`, and typed `eventType`s.
- `features/drive-management/lib/notifications.ts` — Rewrote Drive notification helpers to delegate to `NotificationDispatcherService.dispatch` and `dispatchToWorkspaceAdmins`.
- `features/drive-management/actions/requests.actions.ts` — Passed `workspaceId: resolveDriveWorkspaceId(user.workspaceId)` and `actorId` to Drive notification helpers.
- `features/business-analytics/services/scheduled-report-delivery.service.ts` — Routed `IN_APP` scheduled report notifications through `NotificationDispatcherService.dispatch`.

---

## 2. Schema Changes

Note: This repository does not use `prisma/migrations/`; `prisma/` contains only `schema.prisma` and `seed.ts` (direct schema sync via `prisma db push` / `prisma generate`). No migrations directory was added and no database push was executed.

### 2.1 Enums Added (`prisma/schema.prisma`)
- `NotificationCategory`: `GENERAL | TASKS | PROJECTS | HR | DRIVE | ANALYTICS | FINANCE | SECURITY | SYSTEM`
- `NotificationSeverity`: `INFO | SUCCESS | WARNING | URGENT`
- `NotificationChannel`: `IN_APP | EMAIL | WHATSAPP`
- `NotificationPreferenceScope`: `GLOBAL | CATEGORY | EVENT`

### 2.2 `Notification` Model Extensions (Non-Destructive / Additive)
- Added `workspaceId String @default("default")`
- Added `actorId String?` + optional relation `actor User? @relation("NotificationActor", fields: [actorId], references: [id], onDelete: SetNull)`
- Added `category NotificationCategory @default(GENERAL)`
- Added `eventType String @default("GENERAL")`
- Added `severity NotificationSeverity @default(INFO)`
- Added `readAt DateTime?`
- Added `archivedAt DateTime?`
- Added `metadataJson String @default("{}")`
- Preserved existing `Notification` fields and indexes, and added:
  - `@@index([workspaceId, userId, read, archivedAt, createdAt])`
  - `@@index([workspaceId, userId, category, archivedAt, createdAt])`
  - `@@index([workspaceId, eventType, createdAt])`
  - `@@index([actorId])`

### 2.3 New Models Added
- **`UserNotificationPreference`**
  - Fields: `id`, `workspaceId`, `userId`, `preferenceScope`, `category`, `eventType`, `enabled`, `inAppEnabled`, `emailEnabled`, `whatsAppEnabled`, `createdAt`, `updatedAt`.
  - Unique constraint: `@@unique([workspaceId, userId, preferenceScope, category, eventType])`.
  - Indexes: `@@index([workspaceId, userId])`, `@@index([userId, enabled])`.
- **`NotificationTemplate`**
  - Fields: `id`, `workspaceId`, `name`, `key`, `category`, `eventType`, `channel`, `subjectTemplate`, `messageTemplate`, `defaultLink`, `isActive`, `createdAt`, `updatedAt`.
  - Unique constraint: `@@unique([workspaceId, key])`.
  - Indexes: `@@index([workspaceId, category, eventType, channel, isActive])`, `@@index([isActive])`.

---

## 3. Architecture Implemented

Implemented strict layered separation under `features/notifications/`:

```
Server Actions (features/notifications/actions/notification.actions.ts)
  ├─ requireAuth / requireAdmin / requirePermission
  ├─ Zod input validation (schemas/notification.schemas.ts)
  └─ Trusted AuthUser context (user.id, user.workspaceId)
        │
        ▼
Services (features/notifications/services/)
  ├─ NotificationDispatcherService (notification-dispatcher.service.ts)
  │   ├─ Batch active workspace user validation (zero N+1)
  │   ├─ WorkspaceSettings policy gates (commentMentions, deadlineReminders, emailNotifications)
  │   ├─ UserNotificationPreference evaluation (EVENT > CATEGORY > GLOBAL)
  │   ├─ Safe NotificationTemplate substitution (single-pass allowlisted placeholders)
  │   ├─ Metadata secret redaction + internal link sanitization
  │   ├─ Deduplication (NONE | UNREAD | UNREAD_OR_SAME_DAY)
  │   └─ Single batch createMany + leaf-only runWithDbRetry (excludes P2024)
  ├─ notification-feed.service.ts (list, unread count, mark read, mark all read, archive)
  ├─ notification-preference.service.ts (per-user CRUD scoped to user.workspaceId + user.id)
  └─ notification-template.service.ts (workspace template management + audit log)
        │
        ▼
Repositories (features/notifications/repositories/)
  ├─ notification.repository.ts
  ├─ notification-preference.repository.ts
  └─ notification-template.repository.ts
        │
        ▼
PostgreSQL (Prisma 6.19.3)
```

---

## 4. Existing Triggers Migrated

All non-Finance in-app notification producers now route through `NotificationDispatcherService`:
- **Tasks:**
  - `createTaskService` (`TASK_ASSIGNED`)
  - `updateTaskService` (`TASK_REASSIGNED`)
  - `reassignTaskService` (`TASK_REASSIGNED`)
  - `addTaskCommentService` (`TASK_COMMENT_ADDED`)
  - `addTaskCommentReplyService` (`TASK_COMMENT_REPLY`)
  - `notifyMentionedUser` in `task-notes.service.ts` (`WORKSPACE_NOTE_MENTION`, wrapped in `runAfterResponseSafely`)
- **Projects:**
  - `createProjectService` (`PROJECT_MEMBER_ADDED`, batched multi-recipient insert)
- **HR:**
  - `verifyEmployeeDocument` (`HR_DOCUMENT_ACTION_REQUIRED`)
  - `sendDocumentExpiryReminderNotification` (`HR_DOCUMENT_EXPIRY_REMINDER`)
  - `onboarding.service.ts` (`HR_ONBOARDING_ASSIGNED`, `HR_ONBOARDING_MANAGER_ASSIGNED`, `HR_ONBOARDING_COMPLETED`)
  - `training.service.ts` (`HR_TRAINING_ASSIGNED`, `HR_TRAINING_COMPLETED`, `HR_ONBOARDING_REMINDER`, `HR_TRAINING_REMINDER`)
- **Drive Management:**
  - `notifyWorkspaceAdminsOfAccessRequest` (`DRIVE_ACCESS_REQUEST_SUBMITTED` via `dispatchToWorkspaceAdmins`)
  - `notifyEmployeeOfRequestDecision` (`DRIVE_ACCESS_REQUEST_DECISION` via `sendDeduplicatedDriveNotifications`)
- **Business Analytics:**
  - `dispatchScheduledReport` (`ANALYTICS_SCHEDULED_REPORT_READY` for `IN_APP` delivery)
- **Providers / Existing Read Flows:**
  - `markNotificationReadService` & `markAllNotificationsReadService` in `workspace.service.ts` delegate cleanly to `features/notifications/services/notification-feed.service.ts`.
- **Finance Reminder Architecture:** Preserved untouched per Phase 1 scope.

Zero direct `prisma.notification.create` / `createMany` / `db.notification` calls remain outside `features/notifications/`.

---

## 5. Security Improvements

1. **Drive Admin Broadcast Workspace Isolation Fix:** `findActiveWorkspaceAdminIds(workspaceId)` filters strictly by `workspaceId`, `status: 'ACTIVE'`, `deletedAt: null`, and `role: { isAdmin: true }`, preventing cross-workspace leakage or notifications to soft-deleted users.
2. **Untrusted Recipient Prevention in Dispatcher:** Unless a caller explicitly passes `skipRecipientUserValidation: true` after pre-validating within its own workspace query, `NotificationDispatcherService` verifies active non-deleted in-workspace membership for all recipients in a single batched query.
3. **Authorization & Non-Forging Thin Server Actions:**
   - All user notification feed/preference actions enforce `requireAuth()` and bind strictly to `user.id` and `user.workspaceId` from `AuthUser` (never client-supplied IDs/roles).
   - `listNotificationTemplatesAction` requires `settings.view` or `settings.manage`; `upsertNotificationTemplateAction` and `toggleNotificationTemplateAction` require `settings.manage`.
   - `dispatchSystemNotificationAction` requires `requireAdmin()` (`ADMIN` authority), preventing unauthorized notification creation by non-admin users.
4. **Input & Output Sanitization:**
   - All actions validate inputs with strict Zod schemas (`features/notifications/schemas/notification.schemas.ts`).
   - Template variable interpolation strips control/bidi characters, disables nested `{{...}}` template evaluation, and escapes only allowlisted `{{key}}` tokens.
   - `sanitizeNotificationLink` restricts links to safe internal relative paths (`/dashboard/...`).
   - `sanitizeNotificationMetadata` redacts secret/token/password keys via shared `sanitizeSharedAuditMetadata`.
5. **Workspace Policy & User Preference Enforcement:** `WorkspaceSettings` policy toggles (`commentMentions`, `deadlineReminders`, `emailNotifications`) and per-user preferences (`UserNotificationPreference`) are now enforced inside `NotificationDispatcherService`.
6. **WorkspaceSettings Create Fallback Fix:** `upsertWorkspaceSettingsRecord` now persists supplied `emailNotifications`, `deadlineReminders`, `commentMentions`, and layout/locale defaults on initial row creation instead of silently falling back to defaults.

---

## 6. Tests and Exact Results

### 6.1 Validation, TypeScript & Lint
- `npx prisma validate && npx tsc --noEmit` → **Passed (exit code 0, 0 errors)**
- `npm run lint` (`eslint`) → **Passed (exit code 0, 0 errors/warnings)**

### 6.2 Unit, Security & Regression Tests
Executed via:
```bash
npx tsx --test \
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
- **Observed Result:** **78/78 tests passed (0 failed, 0 skipped, 0 cancelled)**.
- Covers: notification creation, workspace isolation, user preference precedence + workspace policy enforcement, template rendering + sanitization, deduplication, multi-recipient batching (no N+1), existing mark-as-read compatibility, Drive admin workspace isolation, `WorkspaceSettings` create fallback, authorization failures, Zod bounds, and paused cron assertions.

### 6.3 Production Build
- `npm run build` (`next build` with Next.js 16.4.6 Turbopack) → **Passed (exit code 0)**; compiled cleanly, TypeScript check passed, and generated 95/95 pages cleanly.

---

## 7. Remaining Phase 1 Gaps / Items Deferred to Phase 2+

- **Live PostgreSQL Integration Tests:** Automated tests in this sandbox verify dispatcher/policy/template/dedup/batching logic via dependency-injected repositories and structural/source assertions because no database schema push was executed yet. Live DB round-trip testing requires pushing `prisma/schema.prisma` to the target PostgreSQL instance first.
- **Per-User Multi-Channel Fan-Out (Email/WhatsApp for Workspace Events):** Schema and preference rules support `EMAIL` and `WHATSAPP` preferences per user/category/event, while external workspace event email/WhatsApp dispatchers and `NotificationTemplate` seeding UI belong to Phases 2–4 (only Finance client reminders and Analytics scheduled reports currently transmit external emails/WhatsApp).
- **UI & Server-Backed Notification Feed Rollout (Phase 2/3):** `Header.tsx`, `Sidebar.tsx`, and `NotificationsClient.tsx` remain preserved on Phase 1 data; `listNotificationsAction` and `getUnreadNotificationCountAction` are ready for Phase 2 UI wiring.

---

## 8. Confirmation That All Cron Jobs Remain Paused

Verified directly against repository state:
- `app/api/cron/finance-reminders/route.ts` remains **PAUSED** (scheduler execution commented out; returns `{ ok: true, paused: true, status: 'PAUSED' }`).
- `app/api/cron/analytics-reports/route.ts` remains **PAUSED** (scheduler execution commented out; returns `{ ok: true, paused: true, status: 'PAUSED' }`).
- `vercel.json` has **no `crons` configuration** and was not modified.
- Zero new cron routes, background schedules, or automatic deadline reminder schedules were added.

---

## 9. Database Synchronization & Deployment Steps Requiring Approval

Before deploying application code that queries the new columns (`Notification.workspaceId`, `category`, `eventType`, `severity`, `actorId`, `metadataJson`, `readAt`, `archivedAt`) and new tables (`UserNotificationPreference`, `NotificationTemplate`), explicit approval is required to synchronize the target PostgreSQL schema:

1. **Apply additive schema sync to target PostgreSQL database:**
   - Because the repository synchronizes `prisma/schema.prisma` directly without `prisma/migrations/`, run non-destructive push against the approved database target:
     ```bash
     npx prisma db push
     ```
   - *(Note: All schema changes in `prisma/schema.prisma` are additive with defaults/nullables, so existing `Notification`, `WorkspaceSettings`, and `User` rows are preserved without data loss. Do **not** use `--force-reset` or `--accept-data-loss`.)*
2. **Optional baseline template seeding (when ready):** Seed default `NotificationTemplate` rows if customized workspace wording beyond code defaults is desired.
3. **Git commit / Vercel deployment:** Not executed — awaiting user review and approval.
