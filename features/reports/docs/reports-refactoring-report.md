# Reports Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/reports/`

## Summary of Changes
- **Server Export Action (`repositories/reports.repository.ts`, `services/reports.service.ts`, `actions/reports.actions.ts`):** Added `exportTasksReportAction` enforcing `requirePermission(['analytics.view', 'analytics.team_view'])`, workspace/project/task scope filtering (`canAccessProject`, `canAccessTask`), formula-safe CSV generation (`buildSafeCsv`), and `REPORT_EXPORTED` audit logging.
- **UI Optimization & Shared Primitives (`components/ReportsClient.tsx`):** Replaced `O(P * T)` per-project `tasks.filter(...)` computation with `buildProjectTaskStatsMap` and single-pass overdue indexing, wired CSV export to `exportTasksReportAction` + `triggerBrowserCsvDownload`, and upgraded the report table to shared `@/components/common/DataTable` + `@/components/common/PaginationBar` (`PAGE_SIZE = 10`).
