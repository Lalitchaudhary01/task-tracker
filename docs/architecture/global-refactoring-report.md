# ArthoVista Workspace — Global Architecture Refactoring & Optimization Report

Date: December 7, 2026  
Project Root: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Architecture: **Server Actions → Services → Repositories → PostgreSQL** | **Pages → Feature Components → Shared Components → Hooks & Utilities**  
Baseline Completed Modules (Unmodified except for compatibility): `features/projects/`, `features/tasks/`, `features/auth/`

---

## 1. Executive Summary

All **17 remaining feature modules** were audited (saved under `docs/architecture/global-feature-audit.md` and `features/<feature>/docs/<feature>-audit.md`) and refactored across **3 controlled batches**, verified sequentially after each batch and globally after the final edit:

- **Batch 1 — Core Business:** `roles`, `team`, `users`, `hr`, `finance`
- **Batch 2 — Operations:** `calendar`, `notifications`, `profile`, `settings`, `providers`, `passwords`, `drive-management`
- **Batch 3 — Reporting & Analytics:** `analytics`, `business-analytics`, `reports`, `dashboard`, `audit` (plus `lib/workspace-loader.ts` and `app/dashboard/help/page.tsx`)

All `'use server'` modules strictly export `async function` handlers and TypeScript types/interfaces without `export { ... }` re-export blocks, and the codebase remains 100% pure Next.js App Router + PostgreSQL + Prisma (`React.cache()` request memoization; zero Redis, Upstash, or Prisma Accelerate dependencies).

---

## 2. Batch-by-Batch Refactoring & Hardening Summary

### Batch 1 — Core Business (`roles`, `team`, `users`, `hr`, `finance`)
- **Roles (`features/roles/`):** Created `repositories/role.repository.ts` and `services/role.service.ts`; slimmed `actions/roles.actions.ts` to read strictly from `parsed.data.*` and consistently invalidate auth cache on role mutations while keeping `ADMIN` description edits intact; extracted `components/RoleFormModal.tsx` with `useDeferredValue` search and lazy-loaded modals via `next/dynamic` in `RolesClient.tsx`.
- **Team (`features/team/`):** Added `repositories/team.repository.ts` and `services/team.service.ts`; added `deleteTeamMemberOptionsSchema` and `usersDirectoryQuerySchema` in `schemas/team.schemas.ts`; enforced `workspaceId` and `deletedAt: null` checks across admins, departments, supervisors, and `getUserByIdService`; parallelized independent validation queries; optimized `TeamClient.tsx` with `next/dynamic` (`UserFormModal`, `UserDetailsDrawer`), `useDeferredValue`, an `O(T)` task counts map, and `<PaginationBar>`.
- **Users (`features/users/`):** Updated `UserDetailsDrawer.tsx` to build permission groups dynamically from `PERMISSION_CATALOG`; extracted `UserLifecycleModals.tsx` and lazy-loaded it via `next/dynamic` in `UsersClient.tsx` with `useDeferredValue(search)`.
- **HR (`features/hr/`):** Created `repositories/hr.repository.ts` and `index.ts`; added 4 Zod schemas in `schemas/hr.schemas.ts`; removed direct `prisma` queries from `employee-document.actions.ts` via `replaceEmployeeDocumentVersion`; enforced `.safeParse()` output usage in `onboarding.actions.ts` and `training.actions.ts`; parallelized `validateTrainingCourseRefs`, added workspace/active checks on `assignedUserId`, scoped `findHrDepartmentInWorkspace`, and batched project ownership promotion in `employee-lifecycle.service.ts`; reused `@/components/common/ProgressBar` across `HrOnboardingDetailClient.tsx`, `MyOnboardingClient.tsx`, and `MyTrainingClient.tsx`.
- **Finance (`features/finance/`):** Created `repositories/finance.repository.ts` and `index.ts`; hardened `lib/authorization.ts` and `finance-access.actions.ts` against soft-deleted (`deletedAt !== null`) and cross-workspace users; removed direct `prisma` from `finance-settings.actions.ts` via `recordRazorpayConnectionCheck`; added Zod validation and removed redundant `requireAuth()` calls in `getProjectSideMilestonesAction`, `initializeRecommendedRulesAction`, and `loadReminderSettingsAction`; batched installment creation with `createMany` in `payment-schedule.service.ts`; reused `<ProgressBar>` in `FinanceReportsClient.tsx`.

### Batch 2 — Operations (`calendar`, `notifications`, `profile`, `settings`, `providers`, `passwords`, `drive-management`)
- **Providers (`features/providers/`):** Extracted `repositories/workspace.repository.ts` and `services/workspace.service.ts` out of `workspace.actions.ts`; fixed `upsertWorkspaceSettingsRecord` to create rows with `id: workspaceId` instead of hardcoded `'default'`; updated `updateMyProfileSchema` and `updateMyProfileService` to persist `roleTitle` and accept both `'Focus Mode'` and `'In Focus'`.
- **Calendar (`features/calendar/`):** Replaced hardcoded `'2026-12-01'` date checks in `CalendarClient.tsx` with `todayYmdLocal()`, and typed `CalendarEvent.status` as `TaskStatus | ProjectStatus` to remove an unsafe type cast.
- **Notifications (`features/notifications/`):** Added `getSafeNotificationHref` in `NotificationsClient.tsx` restricting navigation targets to validated relative `/` paths, plus `<PaginationBar>` pagination (`PAGE_SIZE = 20`).
- **Profile & Settings (`features/profile/`, `features/settings/`):** Updated `ProfileClient.tsx` and `SettingsClient.tsx` with React-19 lint-compliant draft overlay state synced to live context values, double-submit prevention (`isSaving`), and clear read-only feedback/guards when `!permissions.canEditSettings`.
- **Passwords (`features/passwords/`):** Created `repositories/vault.repository.ts` (`resolveVaultWorkspaceId`, unified `refreshZkVaultSession`, `findShareableWorkspaceUsers`, `findValidInitializedWorkspaceUsers`, `revokeUserVaultDevicesInTx`, `findActiveVaultItemInTx`); replaced hardcoded `WORKSPACE_ID = 'default'` across `items`, `sharing`, `members`, `history`, `recovery`, `migration`, `security`, and remaining `vault` actions; enforced `deletedAt: null` on shared edits and `account.workspaceId` verification in `fetchRecoveryBundleAction`; revoked active `VaultDevice` sessions and cleared ZK/TOTP cookies in `completeVaultRecoveryAction`; parallelized item envelope decryption in `PasswordVaultWorkspace.tsx` (`Promise.all`), passed active `vaultId` on pagination load, and added `useDeferredValue` in `useVaultSearch.ts`.
- **Drive Management (`features/drive-management/`, `app/api/drive/google/callback/route.ts`):** Created `repositories/drive.repository.ts`; replaced hardcoded `'default'` workspace IDs in `lib/authorization.ts`, Google OAuth callback, and refactored actions (`overview`, `activity`, `documents`, `clients`, `access`, `bulk-permissions`, `requests`, `shared-drives`); aligned `getEffectiveFolderPermissions` in `authorization.service.ts` with `evaluateEffectiveFolderPermission` (`ADMIN`-only ACL bypass); added remote Google Drive file deletion in `bulkDocumentOperationAction` (`DELETE`); added `driveEntityIdSchema` and `restoreDocumentVersionSchema` across 6 previously unvalidated actions; added `useDeferredValue` on search state in `DriveAccessManagementClient.tsx`, `DriveClientsClient.tsx`, and `DriveFoldersDocumentsClient.tsx`.

### Batch 3 — Reporting & Analytics (`analytics`, `business-analytics`, `reports`, `dashboard`, `audit`, `lib/workspace-loader.ts`)
- **Analytics (`features/analytics/`):** Extracted `repositories/analytics.repository.ts` and `services/analytics.service.ts` from `workspace.actions.ts`, enforcing `{ workspaceId, status: 'ACTIVE', deletedAt: null }` on user queries and replacing multiple filter passes with single-pass `O(T)` aggregation; adopted shared `<ProgressBar>`, `<DataTable>`, and `<PaginationBar>` in `AnalyticsClient.tsx`.
- **Audit (`features/audit/`, `lib/workspace-loader.ts`):** Created `repositories/audit.repository.ts` and `services/audit.service.ts` with `buildAuditLogWorkspaceWhere(workspaceId)` isolating audit queries by actor workspace (with explicit `select` projections) across both `audit.service.ts` and `lib/workspace-loader.ts`; enforced `400` Zod errors in `getAuditLogsAction`, memoized `columns`, added `useDeferredValue`, and paginated `AuditLogsClient.tsx`.
- **Reports (`features/reports/`):** Created `repositories/reports.repository.ts`, `services/reports.service.ts`, and `actions/reports.actions.ts` (`exportTasksReportAction` with RBAC checks, `buildSafeCsv`, and `REPORT_EXPORTED` audit logging); upgraded `ReportsClient.tsx` to `O(T)` task stats aggregation via `buildProjectTaskStatsMap`, server-audited CSV download, `<DataTable>`, and `<PaginationBar>`.
- **Dashboard (`features/dashboard/`, `app/dashboard/help/page.tsx`):** Consolidated 3 task `.filter(...)` scans in `OverviewClient.tsx` into one `O(T)` loop; extracted `HelpSupportClient.tsx` so `app/dashboard/help/page.tsx` stays a Server Component entry point.
- **Business Analytics (`features/business-analytics/`):** Created `repositories/analytics.repository.ts` (`resolveAnalyticsWorkspaceName` via React-cached `resolveAnalyticsWorkspaceDefaults`, `createEmptyPhase3FinanceDataset`); enforced `parsed.data` usage in `analytics.actions.ts` and Zod validation on `getGoalDetailAction`, `getMisReportCatalogAction`, `getCustomReportBuilderContextAction`, and `retryScheduledExecutionAction`; skipped unauthorized 5-table Finance queries in `sales-analytics.service.ts`; parallelized workspace defaults and Finance access resolution in `service-delivery.service.ts`; added `AbortSignal.timeout(15000)` to webhook/Resend `fetch` calls in `scheduled-report-delivery.service.ts`; lazy-loaded heavy drawers/modals/charts (`GoalCreateDialog`, `GoalDetailDrawer`, `CreateScheduleWizardModal`, `ScheduleDetailDrawer`, `EmployeeDetailDrawer`, `RevenueTrendChart`, `PaymentAndRefundAnalysisPanel`) via `next/dynamic` and added `useDeferredValue` in `GoalsDashboardClient.tsx`.

---

## 3. Global Verification Results (Post-Final Edit)

| Verification Step | Command | Result |
| --- | --- | --- |
| **Prisma Schema** | `npx prisma validate` | Valid (`prisma/schema.prisma`) |
| **Prisma Client** | `npx prisma generate` | Generated v6.19.3 |
| **TypeScript** | `npx tsc --noEmit` | Passed (`0` errors) |
| **ESLint** | `npm run lint` | Passed (`0` errors, `0` warnings) |
| **Full Test Suite** | `npx tsx --test lib/__tests__/*.test.ts features/*/__tests__/*.test.ts` | **259 / 259** tests passed across **12** top-level suites (**42** `.test.ts` files), `0` failed, `0` skipped |
| **Production Build** | `npm run build` | Compiled in `3.0s`, TypeScript in `8.3s`, generated `94/94` static/PPR routes cleanly (exit `0`) |

---

## 4. Per-Feature Documentation Index

- `features/finance/docs/finance-refactoring-report.md`
- `features/hr/docs/hr-refactoring-report.md`
- `features/users/docs/users-refactoring-report.md`
- `features/team/docs/team-refactoring-report.md`
- `features/roles/docs/roles-refactoring-report.md`
- `features/drive-management/docs/drive-refactoring-report.md`
- `features/passwords/docs/passwords-refactoring-report.md`
- `features/calendar/docs/calendar-refactoring-report.md`
- `features/notifications/docs/notifications-refactoring-report.md`
- `features/profile/docs/profile-refactoring-report.md`
- `features/settings/docs/settings-refactoring-report.md`
- `features/providers/docs/providers-refactoring-report.md`
- `features/analytics/docs/analytics-refactoring-report.md`
- `features/business-analytics/docs/business-analytics-refactoring-report.md`
- `features/reports/docs/reports-refactoring-report.md`
- `features/dashboard/docs/dashboard-refactoring-report.md`
- `features/audit/docs/audit-refactoring-report.md`
