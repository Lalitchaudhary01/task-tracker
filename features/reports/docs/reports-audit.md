# Reports Module — Architecture, Security & Performance Audit

- **Files:** `ReportsClient.tsx` (162 LOC).
- **Consumers:** `app/dashboard/reports/page.tsx`.
- **Key Findings:**
  1. **Security / Compliance:** CSV export runs client-side from `useWorkspace()` without server permission verification (`analytics.reports.export` / `analytics.view`) or audit logging (`recordAuditLog`).
  2. **Performance & UI:** Computes `O(P·T)` nested `tasks.filter` loops per project instead of reusing `buildProjectTaskStatsMap`; renders raw unpaginated `<table>` instead of `<DataTable>` / `<PaginationBar>`.
