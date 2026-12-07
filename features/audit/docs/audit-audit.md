# Audit Module — Architecture, Security & Performance Audit

- **Files:** `AuditLogsClient.tsx` (176 LOC), backed by `getAuditLogsAction` in `features/providers/actions/workspace.actions.ts`.
- **Consumers:** `app/dashboard/audit-logs/page.tsx`.
- **Key Findings:**
  1. **Security (Critical):** `getAuditLogsAction` (and `lib/workspace-loader.ts`) query `prisma.auditLog.findMany` without scoping by actor workspace (`actor: { workspaceId: user.workspaceId }`) because `AuditLog` has no `workspaceId` column; `getAuditLogsAction` silently ignores Zod validation failure instead of returning an error.
  2. **Performance & UI:** Every keystroke in `AuditLogsClient` immediately fires `getAuditLogsAction` (`useEffect` without `useDeferredValue` or debounce); recreates `columns` on every render (`useMemo` missing); renders `<DataTable>` without `<PaginationBar>`.
