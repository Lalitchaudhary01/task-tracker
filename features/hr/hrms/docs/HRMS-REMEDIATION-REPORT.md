# HRMS Phase A Security & Business Logic Remediation Report

> **Target Module:** `/Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/`
> **Audit Reference:** [HRMS-PRODUCTION-READINESS-AUDIT.md](file:///Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/docs/HRMS-PRODUCTION-READINESS-AUDIT.md)
> **Status:** All code-remediable Phase A findings (`HIGH-01` through `HIGH-06`, `MED-01` through `MED-06`, plus `MED-08` RSC/Export Audit hardening) are implemented and verified by regression tests, TypeScript, ESLint, and Next.js build.

---

## 1. Summary of Remediated Findings

| ID | Finding | Before | After |
|---|---|---|---|
| **HIGH-01** | HR Permission Bypass via `'hr.view'` Fallback | `getHrAttendanceDashboardAction`, `getHrLeavesWorkspaceAction`, `getHrmsMonthlyReportAction`, `listHrAnnouncementsWorkspaceAction`, `getHrmsPolicyAction` accepted `'hr.view'`; RSC routes omitted module permission guards. | Removed `'hr.view'` fallback from all workspace Server Actions; added `AccessDenied` RSC guards on `/hr/attendance`, `/hr/attendance/enroll/[employeeId]`, `/hr/leaves`, `/hr/announcements`, and `/hr/reports`. |
| **HIGH-02** | Manager Leave Authorization Escalation & Scope Leak | Read-only `hr.leaves.view` allowed managers to approve reportees via `reviewLeaveAction`; `getHrLeavesWorkspaceAction` returned workspace-wide `balances`/`employees`/`departments` in manager scope. | `reviewLeaveAction` strictly enforces `hr.leaves.approve`; `getHrLeavesWorkspaceAction` strictly serves `hr.leaves.view`/`approve`. Added dedicated direct-manager actions (`getManagerTeamLeavesAction`, `reviewDirectReportLeaveAction`) restricted to `user.managerId === actor.id` across requests, balances, employees, and departments, surfaced in `MyLeavesPage`. |
| **HIGH-03** | Leave Concurrency Double-Deduction & Double-Refund | `reviewLeaveRequest` and `cancelLeaveRequest` checked status outside `$transaction` and updated unconditionally. | Moved status verification inside `prisma.$transaction` using atomic conditional `tx.leaveRequest.updateMany({ where: { id, status: ... } })` and aborting unless `claimed.count === 1`. Added atomic `updateMany` CAS to `reviewAttendanceCorrection` and `checkOutEmployee`/`checkInEmployee` as well. |
| **HIGH-04** | Leave Quota Overdraft & Elapsed Leave Self-Cancellation | `applyForLeave` ignored existing `PENDING` requests; `reviewLeaveRequest` did not re-check quota inside transaction; employees could cancel past `APPROVED` leaves. | `applyForLeave` sums pending leave days per year inside `$transaction`; `reviewLeaveRequest` re-validates balance inside `$transaction`; `cancelLeaveRequest` blocks employee self-cancellation once `fromDateKey <= todayKey` (requires HR override); `LOP` remains exempt. |
| **HIGH-05** | Check-Out Geofence Bypass on Null Coordinates | `checkOutEmployee` skipped geofence check if `latitude`/`longitude` were `null`/omitted. | Shared `validateAndVerifyGeofence()` enforces valid `[-90..90, -180..180]` coordinates on BOTH check-in and check-out when `policy.enforceGeofence` is enabled, rejecting missing/invalid coords (`400`) and out-of-radius coords (`403`). |
| **HIGH-06** | `halfDayHoursThreshold` Ignored (`7.9h` -> `HALF_DAY`) | `computeCheckoutMetrics` ignored `halfDayHoursThreshold` and flagged anything `< requiredDailyHours` (`8h`) as `HALF_DAY`. | Implemented explicit thresholds: `< halfDayHoursThreshold` -> `ABSENT`, `[halfDayHoursThreshold, requiredDailyHours - 0.25)` -> `HALF_DAY`, `>= requiredDailyHours - 0.25` -> `LATE`/`PRESENT`; rejects `checkOutTime <= checkInTime` (`400`). |
| **MED-01** | Announcement Role Targeting Used `loginRole` | `listMyAnnouncementsAction` passed `user.loginRole` (`EMPLOYEE`/`ADMIN`), hiding notices targeted to `MANAGER` or `TEAM_LEAD`. | Switched to `user.roleName`, matching all workspace RBAC roles (`ALL`, `EMPLOYEE`, `TEAM_LEAD`, `MANAGER`, `ADMIN`). |
| **MED-02** | Leave Working-Day, Holiday & Cross-Year Split Bugs | Ignored workspace holidays, charged `1d` for Sunday-only requests, attributed cross-year requests solely to start year. | `calculateLeaveBreakdown()` excludes weekly off-days + non-optional workspace `Holiday` records, returns `0` when no working days apply (rejected cleanly in `applyForLeave`), and splits days accurately by calendar year across balance deductions & refunds. |
| **MED-03** | Webcam Restart & CDN Preference | Inline `onCaptured` restarted `FaceCaptureModal`'s `useEffect` mid-capture; runtime loaded CDN directly. | Stabilized callbacks via `useEffect`-synced refs (`onCapturedRef`, `onCloseRef`), stabilized `MyAttendancePage` handlers with `useCallback`, ensured full stream/timer cleanup, and updated `useFaceApiModels` to prefer local `/face-api/face-api.js` before CDN fallback (with explicit notice below). |
| **MED-04** | Stale Modal State Across Row Switches | `LeaveQuotaModal` & `AdminMarkAttendanceModal` stayed mounted without resetting form state on prop changes. | Wrapped modal forms in keyed inner components (`LeaveQuotaForm`, `AdminMarkAttendanceForm`) AND added conditional mounting + `key` props in `HrAttendanceDashboardPage`, `HrLeaveManagementPage`, and `MyAttendancePage`. |
| **MED-05** | Non-Atomic Lazy Inits, Correction Race & Inverted Times | `getOrInitHrmsPolicy` and `getOrInitLeaveBalance` used `findUnique + create`; `reviewAttendanceCorrection` lacked CAS; inverted timestamps yielded `0h`. | Replaced lazy initializers with atomic `upsert`; added atomic `updateMany` CAS on `submitAttendanceCorrection` and `reviewAttendanceCorrection`; rejected `checkOut <= checkIn` across checkout, corrections, and manual admin marks. |
| **MED-06** | Attendance Overwrites & Hardcoded IST Assumptions | Leave approval `upsert` overwrote punched `AttendanceRecord`s; `parseIstDateTime` hardcoded `+05:30`; local `new Date().getFullYear()` used. | `reviewLeaveRequest` checks `checkInTime`/`checkOutTime` and preserves punched records intact; `parseZonedDateTime()` honors configured IANA timezone (`policy.timezone`) including DST; leave actions use `getCurrentYearInTimezone(policy.timezone)`. |
| **MED-08** *(Partial Bonus)* | Missing RSC Route Gates & Export Audit Log | `/hr/reports` & `/hr/attendance/enroll/[id]` lacked page-level permission check; `exportHrmsReportAction` omitted audit logs. | Added `<AccessDenied />` guards on HR pages and `recordAuditLog('HRMS_REPORT_EXPORTED')` in `exportHrmsReportAction`. |

---

## 2. Files Modified & Created in Phase A

### Modified Files
- `features/hr/hrms/utils/dateTime.ts`
- `features/hr/hrms/services/attendance/policy.service.ts`
- `features/hr/hrms/services/attendance/attendance.service.ts`
- `features/hr/hrms/services/leave/leave.service.ts`
- `features/hr/hrms/services/holidays-events.service.ts`
- `features/hr/hrms/services/announcements.service.ts`
- `features/hr/hrms/services/reports/reports.service.ts`
- `features/hr/hrms/services/shared.service.ts`
- `features/hr/hrms/actions/attendance/attendance.actions.ts`
- `features/hr/hrms/actions/attendance/biometric.actions.ts`
- `features/hr/hrms/actions/attendance/reports.actions.ts`
- `features/hr/hrms/actions/attendance/settings.actions.ts`
- `features/hr/hrms/actions/announcements/announcement.actions.ts`
- `features/hr/hrms/actions/leave/leave.actions.ts`
- `features/hr/hrms/hooks/useFaceApiModels.ts`
- `features/hr/hrms/components/attendance/FaceCaptureModal.tsx`
- `features/hr/hrms/components/attendance/AdminMarkAttendanceModal.tsx`
- `features/hr/hrms/components/leave/LeaveQuotaModal.tsx`
- `features/hr/hrms/pages/dashboard/MyAttendancePage.tsx`
- `features/hr/hrms/pages/dashboard/MyLeavesPage.tsx`
- `features/hr/hrms/pages/attendance/HrAttendanceDashboardPage.tsx`
- `features/hr/hrms/pages/leave/HrLeaveManagementPage.tsx`
- `app/hr/attendance/page.tsx`, `app/hr/attendance/enroll/[employeeId]/page.tsx`, `app/hr/leaves/page.tsx`, `app/hr/announcements/page.tsx`, `app/hr/reports/page.tsx`
- `features/hr/hrms/__tests__/hrms-migration.test.ts`

### New Files Created
- `features/hr/hrms/utils/authorization.ts`
- `features/hr/hrms/docs/HRMS-REMEDIATION-REPORT.md`

---

## 3. Regression Tests & Validation Results

Executed on `/Users/lalit-m4/arthovista/task-tracker` after all Phase A edits:

| Check | Result | Output Summary |
|---|---|---|
| `npx prisma validate` | **PASS** (exit `0`) | Schema valid |
| `npx prisma generate` | **PASS** (exit `0`) | Client v6.19.3 generated |
| `npx tsc --noEmit` | **PASS** (exit `0`) | 0 TypeScript errors |
| `npm run lint` | **PASS** (exit `0`) | 0 errors, 0 warnings |
| `npx tsx --test features/hr/hrms/__tests__/hrms-migration.test.ts` | **PASS** (exit `0`) | **10/10** tests passed (geofence checkout, RBAC isolation, manager scope, half-day/7.9h/overtime/inverted times, timezone DST/IST parsing, leave quota/pending/LOP/elapsed cancel, holiday & cross-year split, punched attendance preservation, role targeting, modal/webcam invariants, biometric matcher, CSV injection) |
| `npx tsx --test features/hr/__tests__/*.test.ts` | **PASS** (exit `0`) | **25/25** existing HR tests passed |
| `npm run build` | **PASS** (exit `0`) | **123/123** routes compiled (`next build`; executed outside macOS sandbox due to Turbopack `SecItemCopyMatching failed -50`) |

---

## 4. Database Migration Readiness (`HIGH-07`)

Inspected `prisma/migrations/20261210161500_hrms_migration/migration.sql` (lines 1–342):
- **DDL Safety:** Pure additive migration (`8` enums, `10` tables, `17` indexes/uniques, `12` foreign keys). Zero `DROP`, `TRUNCATE`, or column removals.
- **Required Staging Configuration Before Live Integration QA:**
  1. Run `npx prisma migrate deploy` on an isolated PostgreSQL staging database (PostgreSQL 15/16) and verify all tables/indexes exist.
  2. Ensure `WorkspaceSettings` default workspace row (`id = 'default'`) and RBAC roles (`Role`, `Permission`, `RolePermission`) are seeded/synced from `PERMISSION_CATALOG` (`prisma/seed.ts` or Roles UI).
  3. Grant granular `hr.*` permissions in **Admin → HR Access** (`/admin/hr-access`) before testing non-Admin HR accounts.
  4. Execute interactive concurrency, leave approval/refund, camera, and GPS integration tests against staging PostgreSQL.

---

## 5. Remaining Open Defects & Biometric Security Limitations

- **Open Medium / Low Items (Non-Blocking for Staging UAT, Recommended Before Production):**
  - `MED-07`: Add `PaginationBar` pagination and `departmentId` pushdown filters inside `reports.service.ts`.
  - `MED-09`: Move biometric `referenceSnapshotUrl` from Postgres `TEXT` into encrypted private storage (`DRIVE_PRIVATE_STORAGE_DIR`) and add formal employee consent + offboarding purge policy.
  - `LOW-01`: Add optional Prisma FK relations for `AttendanceCorrectionRequest.userId` and `HrmsPolicySettings.updatedById` in a future schema pass.
  - `LOW-03` / `LOW-04`: Add `htmlFor` attributes on modal labels and pre-check biometric status feedback before clicking Check In when unenrolled.
- **Biometric & Runtime Limitations:**
  - `@vladmandic/face-api` is NOT currently installed in `task-tracker/node_modules` or `public/face-api/`; `useFaceApiModels.ts` checks `/face-api/face-api.js` first and falls back to jsDelivr CDN (`cdn.jsdelivr.net`). For strict air-gapped networks, install `@vladmandic/face-api` or copy `dist/face-api.js` into `public/face-api/`.
  - Browser webcam landmark checks (`ClientAntiSpoofDetector`) remain client-side operational deterrents and do **not** provide cryptographic or hardware-attested anti-spoofing.

**Updated Status:** Ready for **isolated Staging Deployment & Live PostgreSQL Integration UAT** (`STAGING READY`); NOT yet promoted to Production until `HIGH-07` live staging verification completes cleanly.
