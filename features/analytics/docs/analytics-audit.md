# Analytics Module — Architecture, Security & Performance Audit

- **Files:** `AnalyticsClient.tsx` (291 LOC), backed by `getAnalyticsAction` in `features/providers/actions/workspace.actions.ts`.
- **Consumers:** `app/dashboard/analytics/page.tsx`.
- **Key Findings:**
  1. **Security:** `getAnalyticsAction` queries `prisma.user.findMany` with zero `where` filter (`workspaceId` and `deletedAt: null` omitted).
  2. **Architecture & Performance:** Lives in `workspace.actions.ts` rather than `features/analytics/{actions,services,repositories}`; runs `O(P·T)` / `O(U·T)` + 9 status/priority `.filter` passes instead of single-pass `buildProjectTaskStatsMap` & `O(T)` aggregation.
  3. **UI:** Duplicates inline progress bar instead of shared `<ProgressBar>`, and renders raw unbounded `<table>` without `<DataTable>` / `<PaginationBar>`.
