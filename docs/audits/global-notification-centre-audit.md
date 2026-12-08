# Global Notification Centre — Read-Only Codebase Audit

**Audit Date:** December 8, 2026  
**Scope:** Full read-only audit of ArthoVista Task Manager across Prisma schema, server actions, services, repositories, API routes, layouts, components, integrations, background jobs, and tests.  
**Audit Method:** Direct code inspection, call-site tracing (UI → Action → Service → Repository → DB), and test execution (zero source/schema/config files modified).

---

## 1. Executive Summary

ArthoVista Task Manager already has a **working foundational in-app notification pipeline** backed by PostgreSQL (`Notification` model in `prisma/schema.prisma`), hydrated during dashboard SSR (`lib/workspace-loader.ts`), surfaced in the main dashboard header bell dropdown (`components/layout/Header.tsx`) and `/dashboard/notifications` (`features/notifications/components/NotificationsClient.tsx`), with user-scoped `markNotificationReadAction` and `markAllNotificationsReadAction` mutations.

In addition, **two domain modules** contain substantial external messaging and scheduling infrastructure that is **not yet unified into a Global Notification Centre**:
- **Finance Panel** has a full transactional **Email** (`RESEND` / HTTP `WEBHOOK` relay), **WhatsApp Cloud API v21.0** (Meta templates + HMAC-SHA256 webhook status tracking), **Quiet Hours**, **Client Communication Preferences**, and **Bounded Retry Scheduler** (`FinanceReminderRule`, `FinanceReminderJob`, `FinanceReminderDelivery`), though its Vercel Cron route (`/api/cron/finance-reminders`) is currently paused.
- **Business Analytics & MIS** has a **Scheduled Report** engine supporting `IN_APP` (`prisma.notification.createMany`), `EMAIL` (CSV/HTML/PDF attachments), and bounded retries, though its Vercel Cron route (`/api/cron/analytics-reports`) is also paused and `WHATSAPP` is blocked.

However, a **Global Notification Centre** across the whole workspace is **not yet complete**:
- **Workspace notification settings (`emailNotifications`, `deadlineReminders`, `commentMentions`) are UI + DB placeholders** — zero backend services read or enforce them, and there are **no per-user notification preferences**.
- **No centralized notification service or template system** exists for workspace events (modules call `prisma.notification.create` / `createMany` inline with hardcoded strings).
- **Real-time delivery / polling is completely missing** (notifications only load on SSR or manual `refreshWorkspace()`).
- **Server-side pagination & filtering are missing** (`workspace-loader.ts` hard-caps `Notification` queries at `LIMIT 40`; `NotificationsClient.tsx` has no unread/category/search filters).
- **Standalone portals** (`/hr`, `/finance`, `/analytics`, `/admin/drive-management`) do not render the notification bell or link to a notification centre, and `Sidebar.tsx` only shows the `Notifications` link to the `EMPLOYEE` role.

### Overall Audit Summary Metrics

- **Overall Completion Percentage:** **~43%** (weighted across all 15 required scope areas based on verified UI-to-DB implementation depth)
- **Fully Completed Features:** **1** of 15
- **Partially Completed Features:** **13** of 15
- **Missing Features:** **1** of 15

---

## 2. Feature-by-Feature Implementation Matrix

| # | Scope Area | Status | Score | Verified Implementation | Verified Gaps |
|---|---|---|---:|---|---|
| 1 | In-app notifications | **Partially Implemented** | 60% | `Notification` table in `prisma/schema.prisma:439-455`; SSR hydration in `lib/workspace-loader.ts`; bell UI in `Header.tsx`; full page in `NotificationsClient.tsx`. | Hard cap of `40` items (`LIMIT 40`); `loadHrWorkspaceReferenceBundle` returns `[]`; no delete/archive/dismiss; missing in standalone portal headers (`/hr`, `/finance`, `/analytics`, `/admin/drive-management`); no category/severity/metadata fields. |
| 2 | Notification creation and delivery | **Partially Implemented** | 45% | Direct `prisma.notification.create`/`createMany` in Tasks, Projects, HR, Drive, Analytics; inline durable retry via `runAfterResponseSafely` + `runWithDbRetry` (`lib/server-after.ts`) on Tasks & Projects. | No unified global `NotificationService` / dispatcher; HR/Drive/Analytics do not route through a shared dispatcher; no multi-channel fan-out (in-app + email + WhatsApp) for workspace events. |
| 3 | Read/unread status | **Partially Implemented** | 65% | `Notification.read` boolean indexed (`[userId, read]`); unread badge in `Header.tsx` & `Sidebar.tsx` (Employee); unread dot & indigo highlight in dropdown and `/dashboard/notifications`. | No mark-as-unread action; `unreadCount` is derived client-side from only the latest 40 loaded rows (undercounts if older unread items exist); no unread filter tab. |
| 4 | Mark as read / mark all as read | **Fully Implemented** | 100% | End-to-end UI → `WorkspaceProvider` optimistic update → `markNotificationReadAction` / `markAllNotificationsReadAction` → `workspace.service.ts` → `workspace.repository.ts` (`prisma.notification.updateMany` scoped by `userId`). | Minor UX gap: optimistic state in `WorkspaceProvider.tsx:1526-1537` does not roll back if the Server Action fails. |
| 5 | Notification preferences | **Partially Implemented** | 25% | Global toggles (`emailNotifications`, `deadlineReminders`, `commentMentions`) in `WorkspaceSettings` (`prisma/schema.prisma:467-469`) & `SettingsClient.tsx:206-261`; client-only `ClientCommunicationPreference` in Finance (`prisma/schema.prisma:1628-1647`). | Global `WorkspaceSettings` notification booleans are **never read by any backend service** (UI/DB only); **no per-user notification preference model or UI** exists. |
| 6 | Email notifications | **Partially Implemented** | 40% | Production-grade `RESEND` & `WEBHOOK` relay in `features/finance/services/email.service.ts`, used by Finance reminders and Business Analytics scheduled reports (`scheduled-report-delivery.service.ts`). | **Zero** email notifications for Tasks, Projects, HR, Drive, Security/Vault, or daily digest (`WorkspaceSettings.emailNotifications` is unwired). |
| 7 | WhatsApp notifications | **Partially Implemented** | 35% | Meta WhatsApp Cloud API v21.0 template sending + HMAC-verified status webhook (`app/api/webhooks/whatsapp/route.ts`, `features/finance/services/whatsapp.service.ts`) for Finance client payment reminders. | Explicitly disabled for Business Analytics (`whatsAppSupportedForAnalytics: false`); **missing** for internal workspace users, Tasks, Projects, and HR. |
| 8 | Notification templates | **Partially Implemented** | 30% | Finance supports `emailSubjectTemplate` variable substitution (`renderEmailSubject`, `buildPaymentReminderEmailContent`) and Meta WhatsApp approved templates (`FinanceReminderRule`). | **No** `NotificationTemplate` model or template engine for workspace/in-app/HR/Task/Project notifications; all in-app titles/messages are hardcoded strings. |
| 9 | Notification dropdown and notification centre UI | **Partially Implemented** | 60% | `Header.tsx:380-463` bell dropdown; `app/dashboard/notifications/page.tsx` → `NotificationsClient.tsx` with `getSafeNotificationHref` and `PaginationBar`. | `Header.tsx` dropdown has no "View all notifications" link and ignores `n.link` for non-task items (routes to `/dashboard/notifications` instead of `n.link`); `Sidebar.tsx` only shows `Notifications` link to `EMPLOYEE` role; standalone portals lack the bell UI. |
| 10 | Real-time updates or polling | **Missing** | 0% | None. Checked `WorkspaceProvider.tsx`, `Header.tsx`, `NotificationsClient.tsx`, and `app/api/`: zero polling intervals, zero SSE (`EventSource`), zero WebSockets. | Requires manual browser reload or an unrelated `refreshWorkspace()` trigger to see newly created notifications. |
| 11 | Notification pagination and filtering | **Partially Implemented** | 25% | Client-side `PaginationBar` (`PAGE_SIZE = 20`) in `NotificationsClient.tsx:39-44,116-123`. | Server loader caps at `LIMIT 40` (`lib/workspace-loader.ts:450,1090`); no `listNotificationsAction` / API for page 2+ beyond 40 rows; **zero filtering** (read/unread, type/module, search, date range). |
| 12 | User-specific notification isolation | **Partially Implemented** | 80% | Read queries (`WHERE n."userId" = ${userId}`) and mark-read mutations (`where: { id: notificationId, userId }`) strictly isolate per authenticated `user.id`. | `Notification` table has no `workspaceId` column; `notifyWorkspaceAdminsOfAccessRequest` (`features/drive-management/lib/notifications.ts:61-67`) queries all active admins across workspaces without `workspaceId` or `deletedAt: null` filtering. |
| 13 | Role and permission checks | **Partially Implemented** | 60% | `markNotificationReadAction` / `markAllNotificationsReadAction` enforce `requireAuth()`; `updateWorkspaceSettingsAction` enforces `requirePermission('settings.manage')`; `/dashboard/notifications` allowed for all authenticated roles (`lib/auth-client.ts:65`). | No granular `notifications.*` RBAC permissions; `Sidebar.tsx` hides the `Notifications` menu item from `ADMIN`, `MANAGER`, `TEAM_LEAD`, `VIEWER`, and custom roles; Finance/HR/Analytics notification triggers rely on caller-module permissions. |
| 14 | Notification triggers from Tasks, Projects, HR, Finance and other modules | **Partially Implemented** | 40% | Active in-app triggers in **Tasks** (assign, reassign, comment/note, reply, `@mention`), **Projects** (create), **HR** (doc reject/renewal/expiry, onboarding, training assign/certify/manual reminder), **Drive** (access request lifecycle), **Analytics** (`IN_APP` scheduled reports). | Missing triggers: Task status change, task deadlines/overdue; Project member add/update, status/deadline; HR offboarding; Finance internal alerts (payments/refunds/contracts/milestones); Auth/Passwords/Vault sharing/Team/Users. |
| 15 | Background jobs, scheduled notifications and retry handling | **Partially Implemented** | 45% | Robust job queues, worker locks, quiet hours, and bounded retries in Finance (`reminder-scheduler.service.ts`, `reminder-dispatch.service.ts`) & Analytics (`scheduled-reports.service.ts`); leaf DB retry (`runWithDbRetry`) in `lib/server-after.ts`. | **Both cron endpoints (`/api/cron/finance-reminders`, `/api/cron/analytics-reports`) are paused** (bodies commented out for Vercel Hobby); **zero** scheduled/cron jobs exist for task deadlines (`deadlineReminders`), daily email digests (`emailNotifications`), or HR due alerts. |

---

## 3. Existing Database Schema

Checked `prisma/` directory: only `prisma/schema.prisma` and `prisma/seed.ts` exist (there is no `prisma/migrations/` directory; schema changes are applied directly via Prisma).

### 3.1 Core In-App Notification & Preferences Models
- **`Notification`** (`prisma/schema.prisma:439-455`)
  - Fields: `id` (`cuid`), `userId` (FK → `User`, `onDelete: Cascade`), `title`, `message`, `timestamp` (`String`), `read` (`Boolean @default(false)`), `link` (`String`), `targetId` (`String?`), `targetType` (`String?`), `createdAt` (`DateTime @default(now())`).
  - Indexes: `@@index([userId, read])`, `@@index([userId, createdAt])`, `@@index([userId, targetId, targetType, read])`.
  - Missing fields for a full Notification Centre: `workspaceId`, `category`/`module`, `eventType`, `severity`/`priority`, `actorId`, `metadataJson`, `readAt`, `archivedAt`/`deletedAt`, `expiresAt`.
- **`WorkspaceSettings`** (`prisma/schema.prisma:457-475`)
  - Fields: `emailNotifications` (`Boolean @default(true)`), `deadlineReminders` (`Boolean @default(true)`), `commentMentions` (`Boolean @default(true)`).
  - Note: No per-user preference table (`UserNotificationPreference`) exists.

### 3.2 External Channel, Template, Preference & Scheduler Models (Domain-Scoped)
- **Finance Reminders & Messaging** (`prisma/schema.prisma:1601-1765`):
  - `FinanceReminderSettings` (`isEnabled`, `timezone`, `quietHoursEnabled`, `quietHoursStart`, `quietHoursEnd`, `defaultChannelsJson`, `maxAttemptsPerJob`, `retryIntervalMinutes`, `defaultWhatsappTemplateName`, `whatsappTemplateApprovalStatus`, `schedulerBatchSize`, `lastSchedulerRunAt`, `lastSchedulerRunStatus`)
  - `ClientCommunicationPreference` (`clientId` unique, `whatsappEnabled`, `emailEnabled`, `preferredChannel`, `contactValidationStatus`, `optedOut`, `optOutReason`, `communicationRestrictionReason`, `lastReminderSentAt`)
  - `FinanceReminderRule` (`triggerType`, `dayOffset`, `repeatIntervalDays`, `maxOccurrences`, `channelsJson`, `whatsappTemplateName`, `whatsappTemplateLanguage`, `whatsappTemplateApproved`, `emailSubjectTemplate`)
  - `FinanceReminderJob` (`jobReference`, `triggerKind`, `occurrenceKey`, `channel`, `status`, `scheduledFor`, `attemptCount`, `maxAttempts`, `nextRetryAt`, `lockedAt`, `workerToken`, unique `[workspaceId, paymentInstallmentId, occurrenceKey, channel]`)
  - `FinanceReminderDelivery` (`reminderJobId`, `attemptNumber`, `channel`, `provider`, `providerMessageId`, `status`, `templateName`, `failureCode`, `failureReason`, `acceptedAt`, `deliveredAt`, `readAt`, `failedAt`)
  - `FinanceCollectionActivity` (tracks `REMINDER_SCHEDULED`, `REMINDER_SENT`, `DELIVERED`, `READ`, `FAILED`, `RETRY_ATTEMPTED`, etc.)
- **Business Analytics Scheduled Delivery** (`prisma/schema.prisma:2594-2699`):
  - `AnalyticsScheduledReport` (`frequency`, `timezone`, `runTime`, `deliveryChannel` `EMAIL | IN_APP | WHATSAPP`, `exportFormat`, `status`, `nextRunAt`, `lastRunAt`, `lockedAt`, `lockToken`, `consecutiveFailures`, `maxRetries`)
  - `AnalyticsScheduledReportRecipient` (`recipientType` `WORKSPACE_USER | EXTERNAL_EMAIL`, `userId`, `email`, `isActive`)
  - `AnalyticsReportExecution` (`executionKey`, `triggerType` `CRON | MANUAL | RETRY`, `status`, `deliveredCount`, `failedCount`, `skippedCount`, `retryCount`, `nextRetryAt`, `deliveryDetailsJson`)

---

## 4. Existing UI Components

- **Main Dashboard Header Bell & Dropdown:** `components/layout/Header.tsx:63-65, 164, 380-463`
  - Reads `notifications`, `markNotificationRead`, `markAllNotificationsRead`, `openTaskDrawer` from `useWorkspace()`.
  - Displays bell button with unread badge (`unreadCount > 0`), dropdown header (`Notifications (N unread)`), `Mark all read` button, and scrollable list (`max-h-80`).
  - Click handler (`Header.tsx:424-432`): marks read, closes dropdown, opens `openTaskDrawer(n.targetId)` if `n.targetType === 'task' && n.targetId`, else navigates to `/dashboard/notifications` (ignoring `n.link`).
- **Sidebar Navigation Badge:** `components/layout/Sidebar.tsx:72, 90, 209-213`
  - Computes `unreadCount`, renders `{ label: 'Notifications', href: '/dashboard/notifications', icon: Bell, badge: unreadCount }` **only inside `if (role === 'EMPLOYEE')`**.
- **Dedicated Notification Centre Page:**
  - Route: `app/dashboard/notifications/page.tsx:1-6` (renders `<NotificationsClient />` inside `DashboardLayout` via `app/dashboard/layout.tsx`).
  - Client component: `features/notifications/components/NotificationsClient.tsx:1-130` (re-exported via `features/notifications/components/index.ts` and `features/notifications/index.ts`).
  - Features: `PageHeader` with unread count badge + `Mark All Read` button, `EmptyState`, list of notifications with read/unread dot & tint, `getSafeNotificationHref` (prevents open-redirect / `//` / backslash / newline injection), and client `PaginationBar` (`PAGE_SIZE = 20`).
- **Toast Feedback System (Ephemeral Client Alerts):** `components/common/ToastContainer.tsx` and `WorkspaceProvider.tsx` (`pushToast`) — client-only action feedback, not persistent notifications.
- **Workspace Notification Policy Settings UI:** `features/settings/components/SettingsClient.tsx:18, 26, 206-262`
  - "Notifications" tab rendering 3 checkboxes bound to `WorkspaceSettings` (`emailNotifications`, `deadlineReminders`, `commentMentions`), disabled unless `permissions.canEditSettings`.
- **Standalone Portal Layouts (No Global Notification Bell/Centre UI):**
  - `features/hr/components/HrLayout.tsx` (uses `loadHrWorkspaceReferenceBundle` which returns `notifications: []`)
  - `features/finance/components/layout/FinanceLayout.tsx` (custom Finance top header, no notification bell)
  - `features/business-analytics/components/AnalyticsPortalLayout.tsx` (custom Analytics portal header, no notification bell)
  - `features/drive-management/components/DrivePortalLayout.tsx` (custom Drive portal layout, no notification bell)
- **Module-Specific Notification / Reminder UIs:**
  - HR manual reminder triggers: `features/hr/components/HrDocumentDetailsDrawer.tsx:183-185, 255` (document expiry reminder button), `features/hr/components/HrOnboardingDashboardClient.tsx:274` & `features/hr/components/HrTrainingDashboardClient.tsx:238` (manual "Generate Reminders" trigger).
  - Analytics scheduled report channel UI: `features/business-analytics/components/scheduled-reports/CreateScheduleWizardModal.tsx:686-690` and `ScheduledReportsClient.tsx:293-294` (`In-App Notifications: Ready`).

---

## 5. Existing Server Actions, Services and Repositories

### 5.1 Workspace Notification Actions, Services & Repositories
- **SSR Loaders:** `lib/workspace-loader.ts`
  - `loadWorkspaceUserFeeds` (`lines 424-512`) and `loadWorkspaceBundleSingleQuery` (`lines 1074-1160`): load `Notification` rows with `WHERE n."userId" = ${userId} ORDER BY n."createdAt" DESC LIMIT 40`.
  - `loadHrWorkspaceReferenceBundle` (`lines 1456`): hardcodes `notifications: []`.
- **Client State Context:** `features/providers/components/WorkspaceProvider.tsx:242, 531, 1526-1537`
  - Stores `notifications` in React state from `initialBundle` (or `getWorkspaceDataAction()`), exposes `markNotificationRead(id)` and `markAllNotificationsRead()`.
- **Server Actions:** `features/providers/actions/workspace.actions.ts:80-110`
  - `markNotificationReadAction(notificationId)` → `requireAuth()` + `notificationIdSchema` (`features/providers/schemas/workspace.schemas.ts:3-7`) → `markNotificationReadService`.
  - `markAllNotificationsReadAction()` → `requireAuth()` → `markAllNotificationsReadService`.
  - `updateWorkspaceSettingsAction(updates)` (`lines 56-78`) → `requirePermission('settings.manage')` + `updateWorkspaceSettingsSchema` (`workspace.schemas.ts:9-21`) → `updateWorkspaceSettingsService`.
- **Services:** `features/providers/services/workspace.service.ts:21-82`
  - `markNotificationReadService(user, notificationId)` (wrapped in `measurePerf('notifications:markRead')`)
  - `markAllNotificationsReadService(user)` (wrapped in `measurePerf('notifications:markAllRead')`)
  - `updateWorkspaceSettingsService(user, safeUpdates)`
- **Repositories:** `features/providers/repositories/workspace.repository.ts:35-96`
  - `markUserNotificationRead(userId, notificationId)` → `prisma.notification.updateMany({ where: { id: notificationId, userId }, data: { read: true } })`
  - `markAllUserNotificationsRead(userId)` → `prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } })`
  - `upsertWorkspaceSettingsRecord(workspaceId, safeUpdates)`

### 5.2 API Routes
- `app/api/webhooks/whatsapp/route.ts` — `GET` Meta webhook verification (`WHATSAPP_WEBHOOK_VERIFY_TOKEN`) and `POST` status webhook (`x-hub-signature-256` verified via `processWhatsAppWebhookRequest` in `features/finance/services/whatsapp.service.ts`).
- `app/api/cron/finance-reminders/route.ts` — `GET`/`POST` bearer-authenticated (`CRON_SECRET`, `timingSafeEqual`) cron handler, **currently paused** (`status: 'PAUSED'`).
- `app/api/cron/analytics-reports/route.ts` — `GET`/`POST` bearer-authenticated (`CRON_SECRET`, `timingSafeEqual`) cron handler, **currently paused** (`status: 'PAUSED'`).
- **Missing API routes:** No REST/SSE/polling endpoints under `/api/notifications/*` exist.

### 5.3 Domain Messaging & Delivery Services
- `features/finance/services/email.service.ts` — `inspectEmailConfig`, `sendTransactionalPaymentEmail` (Resend API + generic Webhook relay), `renderEmailSubject`, `buildPaymentReminderEmailContent`, `redactEmailError`.
- `features/finance/services/whatsapp.service.ts` — `inspectWhatsAppConfig`, `normalizePhoneToE164`, `buildWhatsAppTemplateParameters`, `sendWhatsAppTemplateMessage` (Graph API v21.0), `processWhatsAppWebhookRequest`, `redactWhatsAppError`.
- `features/finance/services/reminder-dispatch.service.ts` & `reminder-scheduler.service.ts` — eligibility checks, quiet hours (`isWithinQuietHours`), worker locking (`lockedAt`, `workerToken`), `FinanceReminderDelivery` tracking, automatic retry scheduling (`nextRetryAt`, `maxAttempts`).
- `features/business-analytics/services/scheduled-report-delivery.service.ts` & `scheduled-reports.service.ts` — `dispatchScheduledReport` (`IN_APP` via `prisma.notification.createMany`, `EMAIL` via `email.service.ts` config, `WHATSAPP` rejected), RBAC revalidation at execution time (`revalidateWorkspaceRecipientAccess`), bounded retries (`maxRetries`, `nextRetryAt`, `computeRetryDelayMinutes`).
- `features/drive-management/lib/notifications.ts` — `sendDeduplicatedDriveNotifications`, `notifyWorkspaceAdminsOfAccessRequest`, `notifyEmployeeOfRequestDecision`.
- `features/hr/services/onboarding.service.ts:88-193` — `createDeduplicatedNotification` and `createDeduplicatedNotificationsBatch` (shared by `onboarding.service.ts` and `training.service.ts`).

---

## 6. Integrations with Other Modules

| Module | Triggered Events (In-App `Notification`) | Other Channels / Mechanism | Missing Triggers |
|---|---|---|---|
| **Tasks** | 1. Task created & assigned to another user (`task.service.ts:168-182`)<br>2. Task updated & reassigned to another user (`task.service.ts:483-497`)<br>3. Task reassigned via `reassignTaskService` (`task-assignment.service.ts:105-120`)<br>4. Comment or `admin_note` added (`task-comments.service.ts:69-86`)<br>5. Comment reply added (`task-comments.service.ts:146-160`)<br>6. Workspace note mentioning a user (`task-notes.service.ts:38-57`) | Inline durable write (`runAfterResponseSafely` + `runWithDbRetry`) on items 1–5; direct `await prisma.notification.create` on item 6. | Task status changes (Completed, Blocked, In Review); task attachments uploaded; approaching/overdue deadlines (no scheduler). |
| **Projects** | 1. Project created (`project.service.ts:104-118`) notifies added members (`notifyTargets` excluding actor). | Inline durable write (`runAfterResponseSafely` + `runWithDbRetry`). | Adding new members in `updateProjectService` (`project.service.ts:170-281` does not notify new members); owner change; project status/deadline updates. |
| **HR** | 1. Employee document marked `REJECTED` or `RENEWAL_REQUIRED` (`employee-document.service.ts:788-810`)<br>2. Manual document expiry reminder (`employee-document.service.ts:897-913`)<br>3. Onboarding assigned to employee & manager (`onboarding.service.ts:872-890`)<br>4. Onboarding finalized `COMPLETED` (`onboarding.service.ts:1672-1681`)<br>5. Training course assigned (`training.service.ts:660-672`)<br>6. Training certified/completed (`training.service.ts:1088-1095`)<br>7. Manual onboarding & training deadline reminder batch (`training.service.ts:1120-1242`) | Deduplicated same-day/unread check via `createDeduplicatedNotification` / `createDeduplicatedNotificationsBatch`. | Offboarding lifecycle events (`offboarding.service.ts` has 0 `prisma.notification` calls); automatic scheduled HR expiry/due reminders; leave/review alerts. |
| **Drive Management** | 1. Employee submits folder access request → notifies active admins (`requests.actions.ts:138-143`)<br>2. Admin approves, rejects, or employee cancels request → notifies requester (`requests.actions.ts:198, 410, 485`) | Unread deduplication via `sendDeduplicatedDriveNotifications`. | Direct folder permission grant/revocation (`access.actions.ts`, `bulk-permissions.actions.ts`); shared drive membership changes; security findings. |
| **Business Analytics** | 1. Scheduled report with `deliveryChannel === 'IN_APP'` notifies validated workspace recipients (`scheduled-report-delivery.service.ts:492-580`). | `EMAIL` channel sends report artifact (CSV/HTML/PDF); `WHATSAPP` fails explicitly. | Automatic cron execution is paused (`app/api/cron/analytics-reports/route.ts`). |
| **Finance** | **None** (0 `prisma.notification` calls in `features/finance/`). | Client-facing Email & WhatsApp payment reminders + payment links (`reminder-dispatch.service.ts`, `payment-link.service.ts`). | Internal in-app notifications for payment received, webhook failure, refund requested/approved, milestone released, contract submitted/approved/rejected. |
| **Passwords / Auth / Team / Users** | **None** (0 `prisma.notification` calls). | Toast feedback only. | Shared vault invitation, item share, external share accessed, new device/TOTP recovery code alerts, role/team changes. |

---

## 7. Missing Functionality

1. **Unified Global Notification Service & Dispatcher:** No central service that accepts typed domain events, enforces preferences, applies templates, deduplicates, persists in-app `Notification` rows, and dispatches Email/WhatsApp/Webhook channels.
2. **Real-Time Delivery / Polling:** No SSE endpoint, WebSocket pub/sub, or background polling interval to update unread counts or inject new notifications without reloading.
3. **Server-Side Notification APIs (Pagination, Filtering, Search, Lifecycle):**
   - No `listNotificationsAction` / `/api/notifications` endpoint supporting cursor/offset pagination beyond the 40-item SSR cap.
   - No filtering by Read/Unread, module/category (`TASKS`, `PROJECTS`, `HR`, `DRIVE`, `FINANCE`, `ANALYTICS`), or search query.
   - No mark-as-unread, dismiss/delete, delete-all-read, or archive actions.
4. **Per-User Notification Preferences:** No `UserNotificationPreference` schema, action, or UI in `/dashboard/profile` or `/dashboard/notifications` (per-channel and per-event-category opt-in/out).
5. **Working Global Notification Policy Enforcement:** `WorkspaceSettings` flags (`emailNotifications`, `deadlineReminders`, `commentMentions`) have zero backend consumers.
6. **Scheduled Task / HR / Digest Cron Jobs:** No scheduled job generates task deadline alerts (`deadlineReminders`), daily email digests (`emailNotifications`), or automated HR document/training/onboarding reminders; existing Finance and Analytics crons are paused for Vercel Hobby.
7. **Global Notification Templates:** No workspace/system template model or renderer for in-app or internal employee email/WhatsApp notifications.
8. **Cross-Portal Notification Presence:** Notification bell/centre is absent from HR, Finance, Analytics, and Drive portals, and the Sidebar link is absent for non-Employee roles in `/dashboard`.
9. **Multi-Channel User Email/WhatsApp Dispatch:** No user-targeted transactional email or WhatsApp dispatch outside Finance client reminders and Analytics scheduled reports.

---

## 8. Bugs, Security Issues and Architectural Gaps

1. **Bug — `WorkspaceSettings` Notification Toggles Are Dead Controls:**
   - `SettingsClient.tsx:218-259` lets admins toggle *Daily Email Digest* (`emailNotifications`), *Upcoming Deadline Reminders* (`deadlineReminders`), and *Comments & Thread Updates* (`commentMentions`) and saves them via `updateWorkspaceSettingsAction`, but **not a single service in the codebase reads these flags** (e.g., `task-comments.service.ts` notifies even if `commentMentions === false`).
2. **Bug — `Header.tsx` Bell Dropdown Ignores `n.link` for Non-Task Notifications & Has No Footer Link:**
   - `Header.tsx:427-431` only opens `openTaskDrawer(n.targetId)` when `n.targetType === 'task'`; for all other types (`project`, `employee_document`, `drive_access_request`, `EMPLOYEE_ONBOARDING`, `TRAINING_ASSIGNMENT`, `BUSINESS_ANALYTICS`), clicking the notification always navigates to `/dashboard/notifications` instead of `n.link` (unlike `NotificationsClient.tsx:88`, which uses `getSafeNotificationHref(n.link)`).
   - There is also no "View all notifications" link at the bottom of the dropdown for `ADMIN`, `MANAGER`, `TEAM_LEAD`, `VIEWER`, or custom roles (who also lack the `Notifications` link in `Sidebar.tsx`!).
3. **Bug — `Sidebar.tsx` Only Shows `Notifications` Link to `EMPLOYEE` Role:**
   - `components/layout/Sidebar.tsx:208-213` places `{ label: 'Notifications', href: '/dashboard/notifications' }` exclusively inside `if (role === 'EMPLOYEE')`, hiding it from `ADMIN`, `MANAGER`, `TEAM_LEAD`, `VIEWER`, and custom roles despite `lib/auth-client.ts:65` allowing `/dashboard/notifications` for everyone.
4. **Bug — Hard 40-Row Cap & Undercounted Unread Badge:**
   - `lib/workspace-loader.ts:450, 1090` loads `LIMIT 40` notifications into `WorkspaceProvider`, and `Header.tsx:164` / `Sidebar.tsx:90` / `NotificationsClient.tsx:37` compute `unreadCount` from that 40-item slice. Any notification older than the newest 40 is unreachable in the UI and omitted from `unreadCount`.
5. **Bug — No Optimistic Rollback on Mark-Read Failure:**
   - `WorkspaceProvider.tsx:1526-1537` optimistically marks notifications read and unconditionally shows `"All notifications marked as read"` without checking `res.ok` from `markNotificationReadAction` / `markAllNotificationsReadAction`.
6. **Bug — `task-notes.service.ts` Mentions Lack `runAfterResponseSafely` / `runWithDbRetry` & Use Legacy Links:**
   - Unlike `task.service.ts` and `task-comments.service.ts`, `notifyMentionedUser` (`features/tasks/services/task-notes.service.ts:38`) calls `await prisma.notification.create(...)` directly without `runWithDbRetry`, and passes `link: '/dashboard/tasks'` for employee tasks (where employees use `/dashboard/my-tasks`). Similarly, `task.service.ts` / `task-comments.service.ts` hardcode `link: '/dashboard/tasks'` (mitigated only because `targetType: 'task'` opens the drawer).
7. **Security / Multi-Tenant Isolation Gap — Drive Admin Notification Broadcast:**
   - `notifyWorkspaceAdminsOfAccessRequest` (`features/drive-management/lib/notifications.ts:61-67`) queries `prisma.user.findMany({ where: { status: 'ACTIVE', role: { isAdmin: true } } })` **without filtering by `workspaceId` or `deletedAt: null`**. In a multi-workspace deployment, an access request in Workspace A would notify Admins in Workspace B (and soft-deleted active records if any).
8. **Security / Schema Gap — `Notification` Model Lacks `workspaceId`:**
   - `prisma/schema.prisma:439-455` has no `workspaceId` column on `Notification`. While `userId` isolates access per user, multi-workspace users or workspace-scoped admin audits/cleanup cannot filter notifications by workspace.
9. **Architectural Gap — `upsertWorkspaceSettingsRecord` Partial Create Fallback:**
   - `features/providers/repositories/workspace.repository.ts:72-77` creates `WorkspaceSettings` with only `workspaceName`, `workspaceSlug`, `workspacePlan` if the row does not exist, ignoring `emailNotifications`, `deadlineReminders`, and `commentMentions` in the `create` branch (relying on DB defaults instead of the user's first toggle value).
10. **Operational Gap — Paused Cron Endpoints:**
    - `app/api/cron/finance-reminders/route.ts` and `app/api/cron/analytics-reports/route.ts` return `{ ok: true, paused: true, status: 'PAUSED' }` with their scheduler calls commented out, meaning scheduled Finance reminders and scheduled Analytics notifications (`IN_APP` & `EMAIL`) only run when manually triggered in the UI.

---

## 9. Existing Tests and Verification Results

Read-only verification run executed on December 8, 2026 via:
```bash
npx tsx --test \
  features/providers/__tests__/operations-batch2.test.ts \
  features/drive-management/__tests__/phase6-requests-activity.test.ts \
  features/hr/__tests__/phase4-onboarding-training.test.ts \
  features/finance/__tests__/phase5-collections-reminders.test.ts \
  features/business-analytics/__tests__/phase9-scheduled-reports.test.ts
```

**Observed Results: 32/32 tests passed (0 failed, 0 skipped):**
- `features/providers/__tests__/operations-batch2.test.ts`: Verified `workspace.actions.ts` delegation, `updateWorkspaceSettingsSchema`, and `NotificationsClient.tsx` `getSafeNotificationHref` sanitization (`//` rejection).
- `features/drive-management/__tests__/phase6-requests-activity.test.ts`: Verified Drive access request notification wiring (`notifyWorkspaceAdminsOfAccessRequest`, `notifyEmployeeOfRequestDecision`).
- `features/hr/__tests__/phase4-onboarding-training.test.ts`: Verified HR onboarding/training notification deduplication invariants (`createDeduplicatedNotification`).
- `features/finance/__tests__/phase5-collections-reminders.test.ts`: Verified Finance reminder rules, pre-dispatch safeguards, timezone quiet hours, WhatsApp Cloud API dispatch & HMAC webhook verification, Email (`RESEND`/`WEBHOOK`) rendering, worker locking, and `CRON_SECRET` checks.
- `features/business-analytics/__tests__/phase9-scheduled-reports.test.ts`: Verified scheduled report `IN_APP` & `EMAIL` validation, recipient RBAC revalidation, and `/api/cron/analytics-reports` `CRON_SECRET` auth checks (`503`/`401`).

*(Also verified in `lib/__tests__/audit-hardening.test.ts` and `lib/__tests__/performance-optimization.test.ts` during code inspection: `notificationIdSchema` validation and `runAfterResponseSafely` + `runWithDbRetry` behavior are covered there.)*

---

## 10. Recommended Implementation Sequence

1. **Phase 1 — Database Schema & Core Notification Service (Foundation):**
   - Extend `Notification` (`workspaceId`, `category`, `eventType`, `severity`, `actorId`, `metadataJson`, `readAt`, `archivedAt`) and add `UserNotificationPreference` + `NotificationTemplate` models in `prisma/schema.prisma`.
   - Fix `upsertWorkspaceSettingsRecord` `create` branch (`workspace.repository.ts:72-77`) and `notifyWorkspaceAdminsOfAccessRequest` (`workspaceId` + `deletedAt: null` filter).
   - Build centralized `NotificationDispatcherService` supporting workspace/user preference enforcement (`emailNotifications`, `deadlineReminders`, `commentMentions`), template rendering, deduplication, and durable writes (`runWithDbRetry`).
2. **Phase 2 — Notification Centre APIs, Pagination, Filtering & Unread Count Accuracy:**
   - Add `listNotificationsAction` (cursor/page pagination, `unreadOnly`, `category`, `search`), `getUnreadNotificationCountAction`, `toggleNotificationReadAction`, and `dismissNotificationAction` (with `res.ok` rollback in `WorkspaceProvider.tsx`).
   - Upgrade `NotificationsClient.tsx` with All/Unread tabs, category filter, search, and server-backed pagination beyond 40 items.
3. **Phase 3 — Global UI Consistency & Navigation Fixes:**
   - Add `Notifications` link in `Sidebar.tsx` for all roles (not only `EMPLOYEE`).
   - Update `Header.tsx` dropdown to deep-link via `getSafeNotificationHref(n.link)` for non-task notifications and add a `"View all notifications"` footer link.
   - Extract a shared `<NotificationBell />` component and mount it in `HrLayout`, `FinanceLayout`, `AnalyticsPortalLayout`, and `DrivePortalLayout`.
4. **Phase 4 — Cross-Module Triggers & Multi-Channel Delivery:**
   - Wire missing triggers: Task status/deadlines, Project member additions/updates, HR offboarding, Finance internal events (payments, refunds, contracts, milestones), and Password Manager vault shares.
   - Generalize `features/finance/services/email.service.ts` into a shared `lib/email.ts` transport used by the Global Notification Dispatcher for workspace digest/event emails (respecting `WorkspaceSettings.emailNotifications` and per-user preferences).
5. **Phase 5 — Real-Time Updates & Scheduled Jobs:**
   - Add lightweight visibility-aware polling (or SSE endpoint `/api/notifications/stream`) for unread count & feed refresh.
   - Implement scheduled cron/job handlers for Task deadline reminders (`deadlineReminders`), daily email digests (`emailNotifications`), and HR expiry/training reminders, and restore `/api/cron/finance-reminders` and `/api/cron/analytics-reports` when deployment plan permits.
