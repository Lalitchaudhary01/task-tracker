# ARTHOVISTA — Global Slow Operations Inventory

This inventory documents every slow or sub-optimal operation identified across the entire codebase, its root cause, exact file path, remediation status, and priority.

---

## P0 — Critical Systemic Bottlenecks (Multi-Route Impact)

| Operation / Pattern | File Path(s) | Root Cause | Status |
|---|---|---|---|
| Direct TCP DB + Cross-Region RTT & Pool Limits | `.env` (`db.prisma.io:5432`) vs Vercel `bom1` | Cold TLS handshake ~1.0 s + ~200–350 ms remote RTT + strict `"prisma_migration"` connection caps causing `P2024` timeouts and queued requests up to 28 s. | **Code side mitigated; Infra config documented** (needs regional PgBouncer `-pooler`) |
| Next.js RSC Prefetch Storms on `<Link>` | `OverviewClient.tsx`, `HelpSupportClient.tsx`, `SettingsClient.tsx`, `ProjectCard.tsx`, `ProjectListRow.tsx`, `ProjectDetailClient.tsx`, `TasksWorkspace.tsx`, `TaskDetailsDrawer.tsx`, `ProjectMilestonesReadOnlyPanel.tsx`, `AnalyticsPortalLayout.tsx` | Missing `prefetch={false}` with `partialPrefetching: true` triggered concurrent `/dashboard/*` and `/analytics/*` SSR layout queries on hover/mount. | **Fixed** (`prefetch={false}` added) |
| Sequential Batch 2 in Workspace Bundle Loader | `lib/workspace-loader.ts` (`loadWorkspaceBundleForUser`) | Executed 4 queries in Batch 1 then waited sequentially before launching 3 queries in Batch 2 (`notifications`, `notes`, `auditLog`). | **Fixed** (consolidated feeds into 1 SQL CTE; 1 parallel 5-query wave) |
| Multi-Query HR Reference Bundle | `lib/workspace-loader.ts` (`loadHrWorkspaceReferenceBundle`) | Fired 6 separate queries (`user`, `departments`, `teams`, `roles`, `permissions`, `workspaceSettings` = `1,032.78 ms`) on every `/hr/*` & `/admin/finance-access` layout. | **Fixed** (reuses `loadWorkspaceCatalogAndMeta` -> 2 queries, `521.18 ms`) |
| Global Auth Cache Wipes (`invalidateAuthCache()`) | `task.service.ts`, `task-assignment.service.ts`, `project.service.ts`, `project-status.service.ts`, `role.service.ts` | Zero-arg `invalidateAuthCache()` cleared the entire process auth cache (`cache.clear()`), forcing unrelated active users to miss cache. | **Fixed** (`invalidateAuthCacheForUsers` / scoped invalidation) |
| Synchronous `recordAuditLog` & `notification.create` on Hot Path | `tasks`, `projects`, `roles`, `team`, `providers`, `reports`, `business-analytics`, `passwords`, `app/api/*` | Awaited audit & notification inserts sequentially before returning HTTP / Server Action responses (+1 RTT on every mutation/read). | **Fixed** (moved to `runAfterResponseSafely` using Next.js `after()`) |

---

## P1 — High-Impact Feature & Page Refresh Bottlenecks

| Operation / Pattern | File Path(s) | Root Cause | Status |
|---|---|---|---|
| Unnecessary `refreshWorkspace()` Full-Bundle Reloads | `TaskDetailsDrawer.tsx:161`, `MyDayPlannerClient.tsx:233`, `UsersClient.tsx:274`, `WorkspaceProvider.tsx` (`createTask`, `updateUser`, `updateRole`) | Reloaded entire workspace (`5–7` DB queries) after mutations whose responses already returned updated DTOs. | **Fixed** (`upsertTasksInState`, single-project fetch fallback, in-place profile/role updates) |
| Redundant `getDriveOverviewAction()` on Every Filter/Page Change | `usePermissionMatrix.ts`, `useTeamAccess.ts`, `DriveClientsClient.tsx`, `DriveAccessManagementClient.tsx`, `AccessRequestsClient.tsx`, `ActivityLogsClient.tsx` | Re-executed 11 overview queries + Google token decryption on every search/filter/sort/pagination change just to read static integration status. | **Fixed** (moved overview status check to mount-only `useEffect`) |
| Redundant `checkUserFinancePortalAccess` & Duplicate `WorkspaceSettings` Reads | `revenue-collections-dataset.service.ts`, 5 `business-analytics/actions/*.actions.ts` | `checkUserFinancePortalAccess` lacked `React.cache` (ran up to 3x per request) and queried DB for Admins; 5 BA action helpers queried `WorkspaceSettings` twice in `Promise.all`. | **Fixed** (`React.cache` + Admin short-circuit + reused `resolveAnalyticsWorkspaceDefaults`) |
| Duplicate `enrichDataSourcesWithSafeWorkspaceCounts` | `features/business-analytics/actions/executive-dashboard.actions.ts:313-318` | Ran 6 counts inside `loadAnalyticsOverviewFoundation` and then 6 more counts immediately afterward (12 counts total). | **Fixed** (6 duplicate counts removed) |
| Missing `React.cache` in HR & Finance Auth/Profile Helpers | `features/hr/lib/authorization.ts`, `features/finance/lib/authorization.ts`, `features/finance/services/finance-profile.service.ts` | `requireHrContext`, `requireFinanceContext`, and `getOrInitializeFinanceProfile` re-queried DB repeatedly per request without request memoization. | **Fixed** (`React.cache` wrappers applied) |
| Sequential DB Loops (`for ... await prisma...`) | `hr/services/onboarding.service.ts`, `drive-management/services/security-center.service.ts`, `business-analytics/services/goals.service.ts`, `scheduled-reports.service.ts`, `passwords/actions/members.actions.ts`, `recovery.actions.ts` | Executed serial round-trips inside loops instead of `Promise.all` / `createMany`. | **Fixed** (converted to `Promise.all` & `createMany`) |
| Double Query in `getTaskByIdService` | `features/tasks/services/task.service.ts` & `task.repository.ts` | Executed `authorizeTaskAccess` (`findTaskAccessById`) followed sequentially by `findTaskDtoById` for the same task row. | **Fixed** (combined into single `findTaskDtoWithAccessById`) |
| Eager Mount Fetches & Redundant Redirects | `LoginClient.tsx`, `MyDayPlannerClient.tsx`, `UserDetailsDrawer.tsx`, `app/dashboard/my-tasks/page.tsx` | Duplicate `router.replace` on login; MyDay fetched history summary on initial render & every quick task action; `UserDetailsDrawer` re-fetched already-loaded users; `/dashboard/my-tasks` was `'use client'`. | **Fixed** |
| Sequential Client WebCrypto Loops | `VaultUnlockCard.tsx`, `SharingCenterPanel.tsx`, `TrashPanel.tsx`, `VaultItemDetailsDrawer.tsx`, `BackupRecoveryPanel.tsx` | Decrypted/unwrapped vault keys and items sequentially in `for` loops instead of concurrent `Promise.all`. | **Fixed** (`Promise.all` parallel WebCrypto) |
| Duplicate Login Redirect + Audit Table Render Serialization | `LoginClient.tsx`, `AuditLogsClient.tsx` | Duplicate `router.replace`; `AuditLogsClient` called `JSON.stringify(row.metadata)` inline per cell render. | **Fixed** (`didRedirectRef` + memoized `metadataTextById`) |
| Unnecessary Over-Selects & All-Version Loads | `role.repository.ts`, `team.repository.ts`, `workspace.repository.ts`, `app/api/finance/contracts/[id]/document/route.ts` | Loaded full `permission` rows instead of `{ key }`; contract PDF route loaded all versions instead of `take: 1`. | **Fixed** |

---

## P2 — Remaining / Deferred Structural Items (Requires Architectural Refactors Beyond Scope or Infra Changes)

1. **Monolithic `WorkspaceProvider` Context Splitting (`features/providers/components/WorkspaceProvider.tsx`):**
   - Currently passes all 12 domain slices and UI modal states in one context value (~55 dependencies). Splitting into separate `AuthContext`, `TasksContext`, `ProjectsContext`, and `UiModalContext` providers reduces broad consumer re-renders across large workspaces without changing backend behavior.
2. **Database-Level Pagination & Aggregations for High-Growth Finance, Drive, Analytics & BA Tables:**
   - Currently small workspace datasets (`4` users, `6` tasks) keep in-memory filtering sub-second after removing connection storms, but high-scale workspaces (10,000+ rows) will benefit from migrating unbounded `findMany` + JS `.slice()` to SQL `where`/`groupBy`/`skip`/`take` in `features/finance/services/` (`installment`, `collection`, `payment-schedule`, `contract`, `milestone`, `gateway-transaction`, `reconciliation`), `features/business-analytics/services/` (`executive-dashboard`, `revenue-collections-dataset`, `custom-report-query`), and `features/drive-management/services/` (`matrix`, `team-access`, `requests.service`, `activity-logs`).
3. **Fire-and-Forget Optimistic Promises in `WorkspaceProvider.tsx` & Finance Client Reloads:**
   - `WorkspaceProvider` methods (`createTask`, `updateTaskStatus`, etc.) still resolve optimistically before Server Action errors return; several Finance clients (`ContractsClient`, `InstallmentsClient`, `MilestonesClient`, `PaymentLinksClient`, `RefundsClient`) and `HrEmployeesClient`/`UsersClient` re-fetch list views after mutations. Converting them cleanly to awaited mutation results with targeted list patching requires dedicated component refactoring.
4. **Heavy Synchronous `scrypt` / File Buffering Paths:**
   - `verifyPasswordConstantTime` (`features/auth/lib/password.service.ts`) intentionally executes `scrypt` for security; binary document downloads buffer in memory on Serverless functions (`app/api/drive/documents/[id]`, `app/api/hr/documents/[id]`, `app/api/tasks/[id]/attachments/[attachmentId]`).
5. **Production Cron Jobs (Currently Paused):**
   - `/api/cron/finance-reminders` and `/api/cron/analytics-reports` remain paused for Hobby plan compatibility (`docs/cron-jobs-guide.md`); when re-enabled, `reminder-scheduler.service.ts` (`dispatchReminderJobWithLock`) and `scheduled-reports.service.ts` (`runDueScheduledReportsCron`) should process independent jobs in bounded concurrent batches rather than serial loops.
