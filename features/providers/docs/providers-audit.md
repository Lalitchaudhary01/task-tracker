# Providers Module — Architecture, Security & Performance Audit

- **Files:** `WorkspaceProvider.tsx` (1,702 LOC), `workspace.actions.ts` (519 LOC), `workspace.schemas.ts` (43 LOC).
- **Consumers:** Mounted in `app/dashboard/layout.tsx`, `app/hr/layout.tsx`, `app/admin/finance-access/layout.tsx`, `app/login/page.tsx`; ~30+ UI consumers via `useWorkspace()`.
- **Key Findings:**
  1. **Security:** `workspaceSettings.upsert` (`workspace.actions.ts:99`) hardcodes `create: { id: 'default' }`; `getAnalyticsAction` queries `user.findMany` without `workspaceId`/`deletedAt`; `getAuditLogsAction` & `lib/workspace-loader.ts` lack workspace isolation by actor (`actor: { workspaceId }`); `getAuditLogsAction` silently ignores Zod parse errors.
  2. **Bug / Consistency:** `updateMyProfileSchema` ignores `roleTitle` and uses `'In Focus'` while `ProfileClient` sends `'Focus Mode'`.
  3. **Architecture & Performance:** `WorkspaceProvider` combines UI/modal/drawer flags + 35+ callbacks + 16 arrays into a single context value; `workspace.actions.ts` directly queries Prisma for analytics, audit logs, settings, profile, and notifications.
