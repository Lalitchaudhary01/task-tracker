# Source-to-Destination HRMS Migration Mapping

> **Source Project:** `/Users/lalit-m4/arthovista/arthovista` (React + Vite + Express + Mongoose)
> **Destination Module:** `/Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/` (Next.js App Router + TypeScript + Tailwind CSS v4 + Prisma/PostgreSQL)

## 1. Models & Data Layer Mapping

| Source Mongoose Model (`arthovista/server/models/`) | Destination Prisma Model (`task-tracker/prisma/schema.prisma`) | Migration Notes |
|---|---|---|
| `User.js` (with `employeeId`, `shiftStart`, `biometricEnrolled`, `faceDescriptors`) | Reuse `User` + new isolated `EmployeeBiometric` | `User` already has `employeeCode`, `departmentId`, `managerId`, `teamId`, `employmentType`, `workspaceId`. Biometric 128-D descriptors & face photos are isolated into `EmployeeBiometric` (`userId` unique) and never returned in ordinary profile/employee APIs. |
| `Department.js` (`name`, `description`) | Reuse `Department` | Already exists in `task-tracker` with `workspaceId`, `name`, `headId`, `isActive`. Zero duplication. |
| `Attendance.js` (checkIn, checkOut, status, workHours, overtimeHours, geoVerified, faceMatched, faceDistance, correctionRequest) | `AttendanceRecord` + `AttendanceCorrectionRequest` | Split nested correction request subdocument into dedicated relational `AttendanceCorrectionRequest` with `AttendanceCorrectionStatus` enum and `workspaceId` scoping; preserve all IST work-hours/overtime/late rules and geofence telemetry. |
| `LeaveRequest.js` (`employee`, `leaveType`, `fromDate`, `toDate`, `totalDays`, `reason`, `status`, `reviewedBy`) | `LeaveRequest` + `LeaveBalance` | Preserve `LeaveType` (`CL`, `SL`, `EL`, `LOP`, `COMP_OFF`) and `LeaveStatus` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`). Replace embedded `User.leaveBalance` fields with explicit per-user, per-year `LeaveBalance` table scoped by `workspaceId`. |
| `Holiday.js` | `Holiday` | Added `workspaceId` + `HolidayType` enum + `Holiday.createdById` relation; unique on `[workspaceId, date, name]`. |
| `Event.js` | `CompanyEvent` | Mapped with `workspaceId`, `eventType` (`MEETING`, `WORKSHOP`, `CELEBRATION`, `TRAINING`, `TOWN_HALL`, `OTHER`), `isAllDay`, `location`, `createdById`. |
| `Announcement.js` | `HrAnnouncement` + `HrAnnouncementRead` | Mapped with `workspaceId`, `priority`, `targetRole`, `targetDepartmentId`, `isActive`, `isArchived`, `expiresAt`, and relational `HrAnnouncementRead` read-receipt tracking (instead of unbounded array). |
| `AdminUser.js` + `auth.js` | Not Migrated (Replaced) | Replaced entirely by Task Tracker's cookie-based session & RBAC (`lib/rbac.ts`, `features/hr/lib/authorization.ts`). No hardcoded admin credentials, no fallback JWT secrets, no `localStorage` tokens. |
| `Notification.js` | Reuse `Notification` + `NotificationDispatcherService` | Reuses Task Tracker's central notification dispatcher (`HR` category). |
| `AuditLog.js` | Reuse `AuditLog` (`lib/audit.ts`) | Reuses Task Tracker's central audit logger. |
| Office Geofence & Shift Config (hardcoded in `haversine.js` & `User.js`) | `HrmsPolicySettings` | Configurable per `workspaceId` (office lat/lng, radius meters, shift start/end, grace minutes, required full-day hours, working days bitmap, default leave quotas). |
| Public Website Models (`Blog`, `Career`, `Contact`, `Feedback`, `Newsletter`, `Scheme`, `EligibilitySubmission`, `Analytics`, `Settings`, `SiteContent`, `PageView`, `Lead`) | Kept in `arthovista` | Out of scope; `arthovista` public website and APIs remain untouched. |

## 2. Backend Routes & Business Logic Mapping

| Source Express Route (`arthovista/server/routes/`) | Destination Server Actions & Services (`features/hr/hrms/`) | Notes |
|---|---|---|
| `attendance.js` (`/checkin`, `/checkout`, `/today`, `/history`, `/all`, `/correction`, `/correction/review`, `/summary`, `/config`, `/export`) | `services/attendance/attendance.service.ts`, `actions/attendance/attendance.actions.ts`, `actions/attendance/settings.actions.ts`, `utils/haversine.ts`, `utils/dateTime.ts`, `utils/csvExport.ts` | Server computes IST boundaries, geofence distance against `HrmsPolicySettings`, 128-D face Euclidean match if enrolled, workHours/overtime, correction workflow, and server-side RBAC. |
| `attendance.js` (`POST /face/enroll`, `GET /face/status`, `DELETE /face/enroll/:id`) + `faceMatcher.js` + `antiSpoofing.js` | `services/biometric/biometric.service.ts`, `actions/attendance/biometric.actions.ts`, `utils/faceMatcher.ts`, `utils/antiSpoofing.ts` | Descriptors stored isolated in `EmployeeBiometric`. Client telemetry validated cleanly without trusting raw `livenessVerified` booleans as cryptographic proof. |
| `leaves.js` (`/`, `/my`, `/apply`, `/approve/:id`, `/reject/:id`, `/cancel/:id`, `/balance`, `/calendar`) | `services/leave/leave.service.ts`, `actions/leave/leave.actions.ts` | Automatic leave quota initialization per year, balance deduction/refund on approve/reject/cancel, strict separation-of-duties blocking self-approval, manager/department scoping. |
| `holidays.js` | `services/holidays-events.service.ts`, `actions/holidays/holiday.actions.ts` | Workspace-scoped holiday CRUD + announcement notifications. |
| `events.js` | `services/holidays-events.service.ts`, `actions/events/event.actions.ts` | Workspace-scoped company event CRUD + event notifications. |
| `announcements.js` | `services/announcements.service.ts`, `actions/announcements/announcement.actions.ts` | Workspace-scoped announcement creation, archiving, department/role targeting, read tracking, and notification dispatch. |
| `dashboard.js` + CSV reports in `Reports.jsx` | `services/reports/reports.service.ts`, `actions/attendance/reports.actions.ts`, `utils/csvExport.ts` | Attendance summary, monthly calendar/matrix, short-attendance flags (`<75%`), leave summary, holiday reports, CSV UTF-8 BOM export + Excel-ready `.xls`/CSV export. |
| `employees.js`, `departments.js`, `auth.js` | Preserved in `features/hr/` (`hr-employee.actions.ts`, `hr-department.actions.ts`) | Not duplicated; HRMS directly reads `User` & `Department` via Task Tracker HR patterns. |

## 3. UI Pages & Navigation Mapping

| Source Page (`arthovista/src/pages/attendance/`) | Destination Page Component (`features/hr/hrms/pages/`) | Next.js App Router Entry |
|---|---|---|
| `AdminDashboard.jsx` & `AttendancePortal.jsx` (Admin/HR management view) | `pages/attendance/HrAttendanceDashboardPage.tsx` | `app/hr/attendance/page.tsx` (`hr.attendance.view`) |
| `EmployeeDashboard.jsx` & `AttendancePortal.jsx` (Self check-in/out & history) | `pages/dashboard/MyAttendancePage.tsx` | `app/dashboard/my-attendance/page.tsx` (Authenticated employee self-service) |
| `FaceEnrollment.jsx` | `pages/attendance/FaceEnrollmentPage.tsx` | `app/hr/attendance/enroll/[employeeId]/page.tsx` (`hr.attendance.enroll` + self check-in face capture modal) |
| `LeaveRequests.jsx` (HR/Manager approval view) | `pages/leave/HrLeaveManagementPage.tsx` | `app/hr/leaves/page.tsx` (`hr.leaves.view`) |
| `LeaveRequests.jsx` (Employee apply/history/calendar view) | `pages/dashboard/MyLeavesPage.tsx` | `app/dashboard/my-leaves/page.tsx` (Authenticated employee self-service) |
| `HolidaysEvents.jsx` (HR Admin view) | `pages/holidays/HrHolidaysPage.tsx` & `pages/events/HrEventsPage.tsx` | `app/hr/holidays/page.tsx`, `app/hr/events/page.tsx` (`hr.view` / `hr.holidays.manage`) |
| `HolidaysEvents.jsx` (Employee calendar view) | `pages/dashboard/MyHolidaysPage.tsx` | `app/dashboard/my-holidays/page.tsx` (Authenticated employee self-service) |
| `Announcements.jsx` (HR Admin & Employee feed) | `pages/announcements/HrAnnouncementsPage.tsx` & `pages/dashboard/MyAnnouncementsPage.tsx` | `app/hr/announcements/page.tsx`, `app/dashboard/my-announcements/page.tsx` |
| `Reports.jsx` | `pages/reports/HrReportsPage.tsx` | `app/hr/reports/page.tsx` (`hr.reports.view`) |
| `Payroll` / `CTC` | **Not Present in Source** | Explicitly omitted; documented as out of scope in migration report. |
