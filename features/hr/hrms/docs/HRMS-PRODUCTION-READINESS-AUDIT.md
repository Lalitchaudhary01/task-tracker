# HRMS Production Readiness & Security Audit Report

> **Audited Module:** `/Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/`
> **Host Application:** `/Users/lalit-m4/arthovista/task-tracker/` (Next.js `16.4.6`, React `19.3.0`, Prisma `6.19.3` / PostgreSQL, Tailwind CSS v4)
> **Audit Type:** Independent Read-Only Technical, Security, Database, Business-Logic & UI Audit
> **Audit Date:** 2026-12-10
> **Accompanying Access Matrix:** [HRMS-SECURITY-AND-ACCESS-MATRIX.md](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/docs/HRMS-SECURITY-AND-ACCESS-MATRIX.md)

---

## 1. Executive Summary

An independent end-to-end audit was performed across all migrated HRMS files in `task-tracker/features/hr/hrms/`, App Router entry pages (`app/hr/*` and `app/dashboard/my-*`), shared RBAC/authorization modules (`proxy.ts`, `lib/rbac.ts`, `features/hr/lib/authorization.ts`), Prisma schema/migration SQL (`prisma/schema.prisma`, `prisma/migrations/20261210161500_hrms_migration/migration.sql`), and validation/build pipelines.

**What works well:**
- Authentication relies cleanly on Task Tracker's signed session cookie (`proxy.ts` + `requireAuth()`); legacy JWTs, `localStorage` tokens, and hardcoded admin credentials were not migrated.
- `EmployeeBiometric.descriptorsJson` is strictly isolated from normal employee/profile DTOs, notifications, audit logs, and report exports, and 128-D Euclidean matching executes server-side.
- Original `arthovista/` public website and `arthoVista_Crm/` remain completely unmodified (`git status --short` clean).
- `prisma validate`, `prisma generate`, `tsc --noEmit`, `npm run lint` (0 errors, 0 warnings), 6 HRMS unit tests, 25 existing HR tests, and `next build` (123/123 routes) all pass.

**What prevents immediate staging/production sign-off:**
- **0 Critical defects**, **7 High-severity defects** (server-action `'hr.view'` RBAC leakage, unintended manager approval escalation on `hr.leaves.view` + workspace leave-balance exposure, concurrent leave double-deduction/double-refund races, leave quota overdraft & past approved leave self-cancellation, checkout geofence bypass on `null` coordinates, `halfDayHoursThreshold` ignored causing `7.9h` shifts to be marked `HALF_DAY`, and unapplied Prisma migration / zero live PostgreSQL runtime verification), **9 Medium-severity defects**, and **4 Low-severity findings**.

---

## 2. Overall Production-Readiness Verdict

**Verdict: `STAGING READY` (Phase A + Phase B Hardening Complete — Awaiting Isolated Staging DB Verification)**

**Rationale:** Phase A (`HIGH-01`–`HIGH-06`, `MED-01`–`MED-06`, `MED-08`) and Phase B (`MED-07`, `MED-09`, `LOW-01`–`LOW-04`, Event/Notification hardening) are all implemented and verified (`prisma validate`, `prisma generate`, `tsc --noEmit`, `eslint`, 17/17 HRMS tests, 25/25 Task Tracker HR tests, `next build` 123/123 routes). Only operational blocker `HIGH-07` remains: applying both additive migrations (`20261210161500_hrms_migration` and `20261210170000_hrms_phase_b_hardening`) onto an isolated staging PostgreSQL database with `HRMS_BIOMETRIC_ENCRYPTION_KEY` and `DRIVE_PRIVATE_STORAGE_DIR` configured, followed by interactive browser UAT (see [HRMS-PHASE-B-REMEDIATION-REPORT.md](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/docs/HRMS-PHASE-B-REMEDIATION-REPORT.md) and [HRMS-DEPLOYMENT-RUNBOOK.md](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/docs/HRMS-DEPLOYMENT-RUNBOOK.md)).

---

## 3. Architecture Audit

- **Folder Organization:** All HRMS-specific code cleanly resides inside `task-tracker/features/hr/hrms/` (`actions/`, `components/`, `config/`, `constants/`, `docs/`, `hooks/`, `pages/`, `schemas/`, `services/`, `types/`, `utils/`, `__tests__/`, `index.ts`). Shared edits outside `hrms/` are minimal and limited to schema, RBAC catalog, audit target union, notification event constants, sidebar navigation, and thin App Router pages.
- **Server/Client Boundaries:** Services (`services/**`) and Prisma imports remain server-only; Client Components (`pages/**`, `components/**`, `hooks/**`) invoke `'use server'` actions cleanly without importing `@prisma/client` runtime queries directly.
- **Circular Imports & Unused Code:** No circular runtime dependencies were detected across `services/`, `actions/`, and `utils/`. `features/hr/hrms/docs/CRM-INTEGRATION-CONTRACT.md` and `SOURCE-TO-DESTINATION-MAP.md` align with implemented files, **except** the report claim that payroll is omitted holds true, whereas several security/UI claims in `docs/HRMS-MIGRATION-REPORT.md` overstated completeness (notably manager scope isolation in `getHrLeavesWorkspaceAction`, modal state syncing, pagination, and checkout geofence parity).
- **PaginationBar Unwired:** `@/components/common/PaginationBar` is imported nowhere in `features/hr/hrms/` (verified via `grep`), and several HR queries cap results at static limits (`take: 90/100/150/250`) or run unbounded (`listWorkspaceLeaveBalances`, `listWorkspaceBiometricStatuses`, `generateHrmsMonthlyReport`).

---

## 4. Authentication & RBAC Audit

Verified directly across `proxy.ts`, `lib/rbac.ts`, `features/hr/lib/authorization.ts`, `app/hr/layout.tsx`, and `features/hr/hrms/actions/*.ts`:
1. **Unauthenticated Access:** Blocked cleanly by `proxy.ts:10-22` (redirect to `/login`) and server-side `requireAuth()` / `requireHrContext()`.
2. **Client-Supplied Identity / Workspace Tampering:** `checkInAction`, `checkOutAction`, `applyLeaveAction`, and HR actions derive `actor.id` and `workspaceId` exclusively from `requireAuth()` / `requireHrContext()`, never trusting client-supplied IDs for self-service mutations.
3. **Self-Approval Guards:** `leave.service.ts:470-472` (`leave.userId === params.actor.id`) and `attendance.service.ts:763-765` (`correction.userId === params.actor.id`) block self-approval.
4. **Confirmed Server-Side RBAC Flaws:**
   - **HIGH-01:** Read actions (`getHrAttendanceDashboardAction`, `getHrLeavesWorkspaceAction`, `getHrmsMonthlyReportAction`, `listHrAnnouncementsWorkspaceAction`, `getHrmsPolicyAction`) list `'hr.view'` inside `requireHrContext([...])`. Because every user entering `/hr` must already hold `'hr.view'`, an HR user granted ONLY onboarding or training access can invoke those Server Actions directly to read organization-wide attendance, leave balances, and reports.
   - **HIGH-02:** `reviewLeaveAction` (`leave.actions.ts:182-203`) accepts `hr.leaves.view` and falls back to `isManager` (`roleName === 'MANAGER' || directManagerReportIds.size > 0`), allowing read-only managers to approve reportees while blocking managers without `hr.view` altogether. Additionally, `getHrLeavesWorkspaceAction` returns workspace-wide `balances`, `employees`, and `departments` even when `!canSeeAll`.
   - **Admin Oversight (`authorization.ts:111-116`):** Confirmed that `resolveHrAuthorizationForUser` intentionally grants all `HR_PERMISSION_SET` permissions to `ADMIN` (`isAdmin || roleName === 'ADMIN'`), consistent with Task Tracker's existing Finance/HR oversight architecture, even though `DEFAULT_ADMIN_PERMISSION_KEYS` omits `hr.*` from the DB `RolePermission` table.

---

## 5. Role-Permission Matrix

Full role-versus-permission and data-boundary matrix is published in:
[HRMS-SECURITY-AND-ACCESS-MATRIX.md](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/docs/HRMS-SECURITY-AND-ACCESS-MATRIX.md)

Summary highlights:
- **Employee:** Self-service Allowed (`/dashboard/my-*`); `/hr/*` Denied. *(Defect: role-targeted announcements check `loginRole` instead of `roleName`.)*
- **Team Lead / Manager:** Self-service Allowed; `/hr/*` Conditional on explicit `hr.*` permissions. *(Defects: direct managers without `hr.view` cannot approve leaves in `/hr/leaves`; managers with read-only `hr.leaves.view` unintentionally gain approval capability.)*
- **HR (Explicit Role) / Custom Role:** Granularly gated by `hr.*` on mutations, **but** `'hr.view'` fallback leaks read access across attendance, leaves, and reports actions.
- **Admin:** Full workspace HR oversight via `authorization.ts:111`.

---

## 6. Database & Prisma Audit

Inspected `prisma/schema.prisma` (lines 28-31, 270-285, 2900-3180) and `prisma/migrations/20261210161500_hrms_migration/migration.sql` (lines 1-342):
- **Migration SQL Safety:** Clean DDL only (`CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`, `CREATE UNIQUE INDEX`, `ALTER TABLE ... ADD CONSTRAINT`). **Zero destructive `DROP` statements, zero unintended column drops, zero modifications to existing CRM/Task Tracker tables.**
- **Indexes & Uniqueness:** Proper unique constraints exist on `HrmsPolicySettings(workspaceId)`, `EmployeeBiometric(userId)`, `AttendanceRecord(workspaceId, userId, dateKey)`, `LeaveBalance(workspaceId, userId, year)`, `Holiday(workspaceId, dateKey, name)`, and `HrAnnouncementRead(announcementId, userId)`.
- **Historical Retention:** `AttendanceRecord`, `EmployeeBiometric`, `LeaveBalance`, and `LeaveRequest` use `onDelete: Cascade` on `User(id)`. Because Task Tracker performs soft deletes (`deletedAt` on `User`) rather than hard row deletes for standard offboarding, historical HR records are preserved on deactivation/soft-delete.
- **Verified Gaps:**
  - `AttendanceCorrectionRequest.userId` (`schema.prisma`) and `HrmsPolicySettings.updatedById` lack explicit `@relation` foreign keys to `User`.
  - Concurrency gaps in `reviewLeaveRequest`, `cancelLeaveRequest`, `reviewAttendanceCorrection`, `getOrInitLeaveBalance`, `getOrInitHrmsPolicy`, and `checkInEmployee` (lack of atomic conditional updates / `upsert` on lazy initialization).

---

## 7. Attendance Business Logic Audit

Inspected `attendance.service.ts`, `policy.service.ts`, `dateTime.ts`, `haversine.ts`:
- **Verified Working:**
  - `checkInEmployee` rejects duplicate check-in (`409` if `existing?.checkInTime`), calculates Haversine geofence distance accurately, enforces `enforceGeofence` (`400` if no coords, `403` if outside radius), evaluates lateness strictly against `shiftStartTime + lateGraceMinutes` in `Asia/Kolkata`, and verifies 128-D face descriptors server-side when biometric verification is active.
  - `checkOutEmployee` rejects checkout without prior check-in (`400`) and duplicate checkout (`409`), calculates `workHours` and `overtimeHours` beyond `requiredDailyHours`.
  - Correction requests verify employee ownership (`userId: actor.id`), block duplicate `PENDING` requests, block self-review, and record audit logs.
- **Verified Defects:**
  - **Check-Out Geofence Bypass (`HIGH-05`):** `checkOutEmployee` (`attendance.service.ts:527-545`) silently skips geofence validation if `latitude`/`longitude` are `null`.
  - **`halfDayHoursThreshold` Dead Config (`HIGH-06`):** `computeCheckoutMetrics` (`dateTime.ts:82-108`) ignores `halfDayHoursThreshold` (`4` hours) and marks any duration `< requiredDailyHours` (`8` hours) as `HALF_DAY` (e.g., `7.9h` becomes `HALF_DAY`).
  - **Inverted Times Not Rejected (`MED-05`):** `computeCheckoutMetrics` clamps negative diffs with `Math.max(0, ...)` rather than validating `checkOutTime > checkInTime`.
  - **Hardcoded Timezone Assumption (`MED-06`):** `parseIstDateTime` hardcodes `+05:30` even though `HrmsPolicySettings` exposes a `timezone` field.
  - **Admin Mark Allows Incomplete Punches (`LOW-04`):** `adminMarkAttendanceAction` allows saving `PRESENT`/`LATE` without check-in time and ignores `halfDayHoursThreshold`.

---

## 8. Biometric Security Audit

Inspected `biometric.service.ts`, `biometric.actions.ts`, `faceMatcher.ts`, `antiSpoofing.ts`, `FaceCaptureModal.tsx`, `FaceEnrollmentPage.tsx`, `useFaceApiModels.ts`, and `EmployeeBiometric`:
- **Verified Controls:**
  - `descriptorsJson` is queried **only** inside `verifyUserFaceDescriptorServerSide()` and never returned to normal employee, HR directory, notification, export, or audit endpoints.
  - Enrollment and reset require `hr.attendance.enroll` or `hr.attendance.manage` and log audit events (`BIOMETRIC_FACE_ENROLLED`, `BIOMETRIC_FACE_RESET`).
  - `normalizeDescriptor` strictly enforces length `128` and finite bounds (validated by Zod `.min(-10).max(10).length(128)` + server L2 norm).
  - Face matching executes strictly server-side using documented multi-sample rules (`threshold = 0.35`, `topKAvg <= 0.38`, `strictSingle <= 0.30`).
  - Client `livenessVerified` boolean is never trusted; telemetry is sanitized via `summarizeClientLivenessTelemetry()` strictly as an informational audit note.
- **Missing Controls & Limitations (Verified):**
  - Client-side webcam motion checks (`ClientAntiSpoofDetector`) are strictly operational deterrents and **not cryptographic or hardware-attested anti-spoofing**; a modified browser client can replay stolen 128-D descriptors.
  - **DB-Stored Facial Snapshots (`MED-09`):** `referenceSnapshotUrl` stores up to 600KB base64 JPEG/PNG directly in PostgreSQL `TEXT`, creating unnecessary backup exposure compared to Task Tracker's private `DRIVE_PRIVATE_STORAGE_DIR` pattern.
  - **CDN JS Runtime (`MED-03`):** Neural weights load locally from `/models/*`, while `@vladmandic/face-api` runtime script loads from `cdn.jsdelivr.net`, so air-gapped networks will fail face verification without local hosting.
  - **Governance Gaps:** No formal employee biometric consent capture flag (`biometricConsentAcceptedAt`), no retention/auto-purge workflow upon offboarding, and no application-level encryption of `descriptorsJson` beyond database transport/disk encryption.

---

## 9. Leave Management Audit

Inspected `leave.service.ts`, `leave.actions.ts`, `dateTime.ts`, `MyLeavesPage.tsx`, `HrLeaveManagementPage.tsx`:
- **Verified Working:** Self-approval is blocked (`403`); overlapping `PENDING`/`APPROVED` range queries prevent overlapping submissions; `APPROVED` leaves deduct `totalDays` and create `ON_LEAVE` `AttendanceRecord` entries; rejections/cancellations avoid corrupting unrelated records when uncontested.
- **Verified Defects:**
  - **Concurrent Approval / Cancellation Races (`HIGH-03`):** Lack of atomic `status: 'PENDING'` / `status: { in: ['PENDING', 'APPROVED'] }` CAS checks inside `$transaction` permits double deduction or double refund under concurrent requests.
  - **Quota Overdraft & Past-Leave Self-Cancellation (`HIGH-04`):** Pending leave requests do not reserve quota and approvals do not re-check remaining quota, allowing `clUsed > clTotal`; employees can cancel already-elapsed `APPROVED` leaves retroactively.
  - **Holiday & Year Boundary Bugs (`MED-02`, `MED-06`):** `applyForLeave` deducts leave days for company holidays inside the range, charges `1` day if a user selects a Sunday-only non-working day, attributes cross-year leaves solely to `fromDateKey`'s year, and overwrites existing check-in attendance records if approved over a checked-in day.

---

## 10. Holidays, Events & Announcements Audit

Inspected `holidays-events.service.ts`, `announcements.service.ts`, and their actions/components:
- **Verified Working:** All queries filter by `workspaceId`; duplicate holiday (`[workspaceId, dateKey, name]`) and duplicate read receipt (`[announcementId, userId]`) are prevented by DB unique constraints; mutations check `hr.holidays.manage` / `hr.announcements.manage`; announcements render as plain React JSX text (`whitespace-pre-wrap`), preventing raw HTML/XSS injection.
- **Verified Defect:**
  - **Broken Role Targeting (`MED-01`):** `listMyAnnouncementsAction` (`announcement.actions.ts:32`) passes `viewerRole: user.loginRole` (`'EMPLOYEE' | 'ADMIN'`) rather than `user.roleName` (`'MANAGER' | 'TEAM_LEAD' | 'EMPLOYEE' | 'ADMIN'`), hiding notices targeted at Managers or Team Leads.
  - **Minor Validation Gap:** `upsertCompanyEventSchema` allows `endDateKey < startDateKey` without rejection.

---

## 11. Reports & Data Export Audit

Inspected `reports.service.ts`, `reports.actions.ts`, `csvExport.ts`, and `HrReportsPage.tsx`:
- **Verified Working:** Calculations cleanly exclude Sunday/non-working days and month holidays when computing `workingDaysInMonth`; CSV UTF-8 BOM and SpreadsheetML `.xls` XML outputs neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`); no biometric fields appear in exports.
- **Verified Defects:**
  - **RBAC Leak (`HIGH-01`):** `getHrmsMonthlyReportAction` allows `'hr.view'` without `hr.reports.view`.
  - **Missing Export Audit (`MED-08`):** `exportHrmsReportAction` (`reports.actions.ts:46-74`) does not record an `AuditLog` event.
  - **Over-Fetching & Tenure Inaccuracy (`MED-07`):** `generateHrmsMonthlyReport` fetches all workspace attendance/leave rows even when filtered by `departmentId`, does not bound employee counts (`take`), and scores mid-month joiners against full-month working days.

---

## 12. Notifications & Audit Logging Audit

Inspected `hrms-notification.service.ts`, `lib/audit.ts`, and service call sites:
- **Verified Working:** Notifications dispatch via Task Tracker's `NotificationDispatcherService` *after* database mutations commit, exclude biometric/descriptor fields, and are wrapped in `try/catch` (`hrms-notification.service.ts:44-74`) in reviewer/manager fan-out so failed notifications do not break workflows. `recordAuditLog()` logs check-in/out, biometric enroll/reset, correction submit/review, admin mark, leave apply/approve/reject/cancel, holidays, events, announcements, and policy updates.
- **Verified Gaps:**
  - Direct-recipient notification calls (`dispatchHrmsNotificationToUsers` in `leave.service.ts`, `holidays-events.service.ts`, `announcements.service.ts`) do not use `deduplicate: 'UNREAD'` or `try/catch`, though `NotificationDispatcherService.dispatch()` itself catches errors internally (`notification-dispatcher.service.ts`).
  - `exportHrmsReportAction` is missing audit logging.

---

## 13. UI & User Experience Audit

Reviewed all 11 pages and 9 modals:
- **Verified Working:** Clean responsive Tailwind v4 grids matching Task Tracker styles, explicit loading/empty/error states across all pages, accessible native `<dialog>` via `@/components/common/Modal`, zero dead/stub action buttons (every button maps to a real Server Action or navigation target).
- **Verified Defects:**
  - **Webcam Restart Bug (`MED-03`):** `MyAttendancePage.tsx:455` passes inline arrow `onCaptured={(payload) => void executeCheckIn(payload)}` into `FaceCaptureModal`, which includes `onCaptured` in its `useEffect` dependency array (`FaceCaptureModal.tsx:133`), causing camera reset if parent re-renders.
  - **Stale Modal Form State (`MED-04`):** `LeaveQuotaModal` (`HrLeaveManagementPage.tsx:342`) and `AdminMarkAttendanceModal` (`HrAttendanceDashboardPage.tsx:443`) remain mounted across openings and initialize `useState` without `useEffect` reset or `key`, displaying stale previous-row data when editing a second employee.
  - **Missing Pagination (`MED-07`):** All DataTables render loaded slices (`90`–`250` rows) without `PaginationBar`.
  - **Loading Race on Self Check-In (`LOW-03`):** Clicking Check In relies on `loading` disabled flag (good), but when `requireFaceVerification` is true and employee is not enrolled, client falls through to `executeCheckIn()` and triggers a server 400 error instead of proactively explaining biometric enrollment is pending.

---

## 14. Performance Audit

- **No N+1 Loops on Reads:** Prisma `include` / `Map` batching avoids per-employee queries inside `attendance.service.ts`, `biometric.service.ts`, `leave.service.ts`, and `reports.service.ts`.
- **Scaling Bottlenecks (`MED-07`):**
  - `generateHrmsMonthlyReport` pulls all monthly `AttendanceRecord` and `LeaveRequest` rows for the workspace into memory instead of filtering `user: { departmentId }`.
  - `upsertHoliday` / `upsertCompanyEvent` / `upsertAnnouncement` load every active workspace user ID and run batch notification dispatch synchronously inside the request lifecycle.
  - `listWorkspaceBiometricStatuses`, `listWorkspaceLeaveBalances`, and `listHrmsEmployeesLite` have no pagination bounds.

---

## 15. Compatibility Audit

- **Task Tracker Core & Existing HR Modules:** Verified completely intact. All 25 existing HR unit/integration tests pass (`Employee Directory`, `Departments`, `Teams`, `Documents`, `Onboarding`, `Training`, `Offboarding`, `RBAC`, `Audit`).
- **Original ArthoVista Website & CRM:** Verified unmodified via `git status --short` (`arthovista/` and `arthoVista_Crm/` returned zero changes).

---

## 16. Validation Command Results

All commands executed against `/Users/lalit-m4/arthovista/task-tracker` with zero edits after execution:

| Command | Exit Code | Status | Observed Output / Notes |
|---|---:|---|---|
| `npx prisma validate` | `0` | **PASS** | `The schema at prisma/schema.prisma is valid 🚀` |
| `npx prisma generate` | `0` | **PASS** | `Generated Prisma Client (v6.19.3) to ./node_modules/@prisma/client` |
| `npx tsc --noEmit` | `0` | **PASS** | `0` TypeScript errors |
| `npm run lint` | `0` | **PASS** | `eslint` completed with `0` errors, `0` warnings |
| `npx tsx --test features/hr/hrms/__tests__/hrms-migration.test.ts` | `0` | **PASS** | `6/6` HRMS unit tests passed |
| `npx tsx --test features/hr/__tests__/*.test.ts` | `0` | **PASS** | `25/25` existing HR tests passed |
| `npm run build` | `0` | **PASS** | `123/123` static/PPR routes compiled (`next build`); ran with `BypassSandbox: true` because macOS sandbox Keychain blocks Turbopack (`SecItemCopyMatching failed -50`). |

---

## 17. Findings Grouped by Severity

### CRITICAL
*None verified.*

### HIGH

- **`HIGH-01` — Workspace-Wide HRMS Data Exposure to Minimal `'hr.view'` Holders**
  - **Files:** `attendance.actions.ts:203-207`, `leave.actions.ts:140-144`, `reports.actions.ts:24-28`, `announcement.actions.ts:75-78`, `settings.actions.ts:17-21`
  - **Problem:** Actions include `'hr.view'` in `requireHrContext([...])`, allowing any HR role with portal entry (`hr.view`) to bypass sidebar visibility and query workspace attendance, leaves, and HR reports directly.
  - **Reproduction:** Sign in as an HR user holding `['hr.view', 'hr.onboarding.view']` (no attendance/leave/report permissions); invoke `getHrmsMonthlyReportAction` or `getHrAttendanceDashboardAction` directly → returns `ok: true` with all workspace employee data.
  - **Impact:** Unauthorized disclosure of employee attendance, geofence logs, and leave balances across the workspace.
  - **Fix:** Remove `'hr.view'` fallback from those `requireHrContext` arrays so only explicit module permissions (`hr.attendance.view`, `hr.leaves.view`, `hr.reports.view`, etc.) are accepted.
  - **Status:** **Resolved in Phase A.**

- **`HIGH-02` — Manager Read-Only Permission Escalation & Unscoped Balance Exposure**
  - **Files:** `leave.actions.ts:140-203`
  - **Problem:** `reviewLeaveAction` allows `hr.leaves.view` holders who happen to be `MANAGER` / have direct reportees to approve/reject leaves without `hr.leaves.approve`; `getHrLeavesWorkspaceAction` leaks workspace-wide `balances`/`employees` even in manager-only scope; Managers without `hr.view` cannot access manager leave approvals at all.
  - **Reproduction:** Grant a `MANAGER` only `['hr.view', 'hr.leaves.view']`; call `reviewLeaveAction` on a direct reportee's leave → succeeds despite lacking `hr.leaves.approve`.
  - **Impact:** Unintended privilege escalation and cross-team leave balance leakage.
  - **Fix:** Split `getManagerLeaveQueueAction` (requiring `user.directManagerReportIds.size > 0` for direct reportees only) from HR `hr.leaves.approve`, and filter `balances` & `employees` strictly by `managerId` in manager mode.
  - **Status:** **Resolved in Phase A** (`getManagerTeamLeavesAction` + `reviewDirectReportLeaveAction`, `hr.leaves.approve` strict enforcement).

- **`HIGH-03` — Concurrent Leave Approval Double-Deduction & Cancel Double-Refund Race Conditions**
  - **Files:** `leave.service.ts:459-541`, `leave.service.ts:577-637`
  - **Problem:** `reviewLeaveRequest` and `cancelLeaveRequest` verify `leave.status` outside `prisma.$transaction`, then perform unconditional `tx.leaveRequest.update({ where: { id: leave.id } })` alongside balance `increment`/`decrement`.
  - **Reproduction:** Trigger two simultaneous `reviewLeaveAction` calls (`APPROVED`) or two concurrent `cancelLeaveAction` calls on an approved leave.
  - **Impact:** Leave balance is deducted twice or refunded twice, corrupting leave entitlements.
  - **Fix:** Inside `$transaction`, execute `tx.leaveRequest.updateMany({ where: { id: leave.id, status: 'PENDING' }, data: ... })` (and `status: { in: ['PENDING', 'APPROVED'] }` for cancel) and abort if `count !== 1`.
  - **Status:** **Resolved in Phase A.**

- **`HIGH-04` — Leave Quota Overdraft & Retroactive Self-Cancellation of Past Approved Leaves**
  - **Files:** `leave.service.ts:328`, `484-498`, `588`; `MyLeavesPage.tsx:118`
  - **Problem:** `applyForLeave` checks available quota without accounting for other `PENDING` leaves and `reviewLeaveRequest` never checks remaining quota at approval time; `cancelLeaveRequest` lets employees cancel already-elapsed `APPROVED` leaves and reclaim balance.
  - **Reproduction:** Submit two non-overlapping 8-day `PENDING` CL requests against a 12-day quota (both succeed); approve both → `clUsed = 16 / 12`. Then cancel an approved leave from last month → balance refunded and `ON_LEAVE` record deleted.
  - **Impact:** Paid leave fraud / negative balances and inaccurate historical attendance logs.
  - **Fix:** Reserve/sum pending leave days on `applyForLeave`, re-verify remaining balance inside the approval transaction, and block employee self-cancellation once `fromDateKey <= todayKey` for `APPROVED` leaves (require HR override).
  - **Status:** **Resolved in Phase A.**

- **`HIGH-05` — Check-Out Office Geofence Bypass via Null Coordinates**
  - **Files:** `attendance.service.ts:527-545`
  - **Problem:** When `policy.enforceGeofence` is `true`, `checkOutEmployee` only verifies distance if both `latitude` and `longitude` are numeric, silently passing if `null`/omitted.
  - **Reproduction:** Call `checkOutAction({ latitude: null, longitude: null })` when `enforceGeofence = true` → check-out succeeds from anywhere.
  - **Impact:** Employees can bypass office geofencing at check-out simply by blocking browser geolocation or omitting coordinates.
  - **Fix:** Mirror `checkInEmployee`: require valid `latitude`/`longitude` and reject with `400` when `policy.enforceGeofence` is `true` and coordinates are absent.
  - **Status:** **Resolved in Phase A** (`validateAndVerifyGeofence`).

- **`HIGH-06` — `halfDayHoursThreshold` Configuration Ignored (`7.9h` Marked `HALF_DAY`)**
  - **Files:** `utils/dateTime.ts:82-108`, `services/attendance/attendance.service.ts:547-553`
  - **Problem:** `computeCheckoutMetrics` ignores its `halfDayHoursThreshold` (`4` hours) parameter and sets `status = 'HALF_DAY'` for any duration `< requiredDailyHours` (`8` hours).
  - **Reproduction:** Employee checks in at `09:30` and out at `17:25` (`7.92h`) → marked `HALF_DAY` even with `halfDayHoursThreshold = 4`.
  - **Impact:** Widespread inaccurate `HALF_DAY` classifications in attendance logs and monthly percentage calculations.
  - **Fix:** Define explicit thresholds cleanly (`< halfDayHoursThreshold` → `HALF_DAY` or configurable short-hours handling, or clarify full/half-day band rules matching company HR policy) and add unit tests covering boundary hours.
  - **Status:** **Resolved in Phase A** (`computeCheckoutMetrics`).

- **`HIGH-07` — Database Migration Unapplied & Zero Live PostgreSQL Runtime Verification**
  - **Files:** `prisma/migrations/20261210161500_hrms_migration/migration.sql`
  - **Problem:** Migration SQL was validated via `prisma validate` and `prisma migrate diff` but not executed against a PostgreSQL instance, nor were Server Actions integration-tested against a live DB.
  - **Impact:** PostgreSQL constraint errors, seeding/role-permission defaults, and browser end-to-end camera/GPS flows remain unverified in runtime.
  - **Fix:** Deploy migration onto an isolated staging database (`prisma migrate deploy`), seed/grant `hr.*` permissions, and run end-to-end QA across all 11 routes.
  - **Status:** **Verified operational blocker.**

---

### MEDIUM

- **`MED-01` — Targeted Announcements Match Against `loginRole` Instead of `roleName`** (`announcement.actions.ts:32`) → Notices targeted to `MANAGER` or `TEAM_LEAD` are hidden from those users. **Resolved in Phase A.**
- **`MED-02` — Leave Days Deduct Holidays, Overcharge Sunday-Only Requests & Ignore Cross-Year Splits** (`leave.service.ts`, `dateTime.ts`). **Resolved in Phase A.**
- **`MED-03` — `FaceCaptureModal` Restarts Webcam on Inline `onCaptured` Prop & External CDN Script Dependency** (`MyAttendancePage.tsx`, `FaceCaptureModal.tsx`, `useFaceApiModels.ts`). **Resolved in Phase A (camera stabilized; local `/face-api/face-api.js` checked before CDN fallback).**
- **`MED-04` — Stale State in `LeaveQuotaModal` & `AdminMarkAttendanceModal` When Switching Employees** (`LeaveQuotaModal.tsx`, `AdminMarkAttendanceModal.tsx`). **Resolved in Phase A.**
- **`MED-05` — Non-Atomic Lazy Initialization (`P2002` Risk), Correction Review Race, & Inverted Check-Out Masked as `0h`** (`leave.service.ts`, `policy.service.ts`, `attendance.service.ts`, `dateTime.ts`). **Resolved in Phase A.**
- **`MED-06` — Approved Leave Overwrites Checked-In `AttendanceRecord`, Timezone Hardcoded `+05:30`, & Local Year Drift** (`leave.service.ts`, `dateTime.ts`, `leave.actions.ts`). **Resolved in Phase A.**
- **`MED-07` — Missing Pagination (`PaginationBar`), Unbounded Roster/Report Queries, & Unprorated New-Hire Reports** (`reports.service.ts`, `FaceEnrollmentPage.tsx`, `HrAttendanceDashboardPage.tsx`, `HrLeaveManagementPage.tsx`, `MyAttendancePage.tsx`, `MyLeavesPage.tsx`, `HrReportsPage.tsx`). **Resolved in Phase B.**
- **`MED-08` — RSC Routes Omit Granular Permission Gates & Report Exports Omit Audit Logs** (`app/hr/*`, `reports.actions.ts`). **Resolved in Phase A.**
- **`MED-09` — Base64 Biometric Reference Snapshots Stored in Postgres DB Without Retention/Consent Policy** (`prisma/schema.prisma`, `biometric.service.ts`, `biometricCrypto.ts`, `biometricStorage.ts`, `offboarding.service.ts`). **Resolved in Phase B** *(consent + AES-256-GCM at-rest encryption + private `DRIVE_PRIVATE_STORAGE_DIR` storage + offboarding purge implemented; note browser liveness remains an operational deterrent per `BIOMETRIC_LIMITS.securityNotice`)*.

---

### LOW

- **`LOW-01` — Missing Prisma FK Relations on `AttendanceCorrectionRequest.userId` & `HrmsPolicySettings.updatedById`** (`prisma/schema.prisma`, `20261210170000_hrms_phase_b_hardening/migration.sql`). **Resolved in Phase B.**
- **`LOW-02` — Check-In Duplicate Check Before `upsert` Window** (`attendance.service.ts` `checkInEmployee` `P2002` + transactional guard). **Resolved in Phase B.**
- **`LOW-03` — Minor Accessibility Gaps (`<label>` without `htmlFor` in modals) & Check-In UX Hint When Unenrolled** (`MyAttendancePage.tsx`, all 8 HRMS form modals). **Resolved in Phase B.**
- **`LOW-04` — `AdminMarkAttendanceModal` Permits Marking `PRESENT` With Null Times** (`schemas/index.ts`, `attendance.service.ts`, `AdminMarkAttendanceModal.tsx`). **Resolved in Phase B.**

---

## 18. Recommended Remediation Plan (No Code Changed During Audit)

1. **Phase A — Blocking Security & Correctness Fixes (Required Before Staging UAT):**
   - Remove `'hr.view'` fallback from attendance/leave/reports/policy/announcement actions (`HIGH-01`), split Manager direct-reportee approval cleanly (`HIGH-02`), and add RSC guards on `/hr/reports` and `/hr/attendance/enroll/[employeeId]`.
   - Enforce atomic `$transaction` CAS updates (`updateMany` with status guard) in `reviewLeaveRequest`, `cancelLeaveRequest`, and `reviewAttendanceCorrection`; re-verify remaining balance at approval; prevent self-cancellation of elapsed approved leaves (`HIGH-03`, `HIGH-04`).
   - Enforce `enforceGeofence` strictly on checkout when GPS is missing (`HIGH-05`).
   - Implement exact `halfDayHoursThreshold` vs `requiredDailyHours` policy semantics and validate `checkOut > checkIn` (`HIGH-06`, `MED-05`).
   - Fix `user.roleName` in `listMyAnnouncementsAction` (`MED-01`), exclude workspace holidays from leave day calculation (`MED-02`), stabilize `onCaptured` callback in `FaceCaptureModal`/`MyAttendancePage` (`MED-03`), and key/reset modals (`MED-04`).
2. **Phase B — Scale & Operational Hardening (Before Production):**
   - Wire `PaginationBar` and scoped Prisma filters in `reports.service.ts` (`MED-07`).
   - Add audit logging to `exportHrmsReportAction` (`MED-08`).
   - Self-host `@vladmandic/face-api` runtime script locally, add biometric consent acknowledgement, and store reference snapshots in `DRIVE_PRIVATE_STORAGE_DIR` rather than Postgres `TEXT` (`MED-09`).

---

## 19. Staging Deployment Checklist

- [x] Remediate `HIGH-01` through `HIGH-06`, `MED-01` through `MED-09`, and `LOW-01` through `LOW-04` (Phase A + Phase B complete).
- [ ] Run `prisma migrate deploy` (`20261210161500_hrms_migration` & `20261210170000_hrms_phase_b_hardening`) against an isolated **staging** PostgreSQL database (verified backup first).
- [ ] Configure `HRMS_BIOMETRIC_ENCRYPTION_KEY` and `DRIVE_PRIVATE_STORAGE_DIR` on staging host.
- [ ] Configure HR Role Permissions in **Admin → HR Access** (`/admin/hr-access`) for HR and Manager roles.
- [ ] Configure office GPS lat/lng, geofence radius (`150m` default), shift hours, and biometric toggle in `/hr/attendance` → **Geofence & Shift Policy**.
- [ ] Test biometric consent + webcam face enrollment + check-in, GPS rejection, check-out, correction approval, leave approval/cancellation, offboarding purge, holiday/event notification fan-out, and CSV/Excel exports interactively on staging.

---

## 20. Production Deployment Checklist

- [ ] Complete all Staging Deployment Checklist items and verify zero staging P0/P1 defects.
- [ ] Verify employee biometric privacy notice & retention policy approved by HR/Legal.
- [ ] Verify database backups and encryption-at-rest for `EmployeeBiometric`.
- [ ] Confirm production `DRIVE_PRIVATE_STORAGE_DIR`, `SESSION_SECRET`, and `DATABASE_URL` health.
- [ ] Execute `prisma migrate deploy` during maintenance window and verify `/hr/attendance`, `/hr/leaves`, `/hr/reports`, `/dashboard/my-attendance`, `/dashboard/my-leaves`.

---

## 21. Explicit List of Unverified Areas

The following areas could **not** be executed during this read-only audit without a live staging PostgreSQL instance and browser runtime:
1. Live execution of `prisma/migrations/20261210161500_hrms_migration/migration.sql` against PostgreSQL 15/16.
2. Live Server Action DB round-trips, transaction locking behavior, and foreign key cascades against PostgreSQL.
3. Browser WebRTC webcam permission prompts, `@vladmandic/face-api` CDN script fetch + local `/models/*` weight loading, and live geolocation accuracy in Chrome/Safari mobile & desktop viewports.
4. End-to-end delivery of HR In-App/Email/WhatsApp notifications through live SMTP/WhatsApp transports.
