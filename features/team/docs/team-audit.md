# Team Module — Architecture, Security & Performance Audit

- **Files:** `team.actions.ts` (674 LOC), `team.schemas.ts` (99 LOC), `TeamClient.tsx` (237 LOC), `EmployeeModal.tsx` (25 LOC), `EmployeeProfileDrawer.tsx` (21 LOC).
- **Consumers:** `app/dashboard/team/page.tsx`, `WorkspaceProvider.tsx`, `features/users/components/*`.
- **Key Findings:**
  1. **Architecture:** No `services/` or `repositories/` layers; 14 direct Prisma queries and multi-step validation inside `team.actions.ts`.
  2. **Security (High):** `createTeamMemberAction` and `updateTeamMemberAction` parse inputs with Zod then read raw `input.*` / `updates.*` fields instead of `parsed.data.*`; `activeAdminsCount`, `department`, `managerId`/`teamLeadId`, and `getUserByIdAction` omit `workspaceId` / `deletedAt: null` checks; `deleteTeamMemberAction` & `listUsersDirectoryAction` options lack Zod validation in `team.actions.ts`.
  3. **Performance & UI:** Sequential 4–5 validation queries in `createTeamMemberAction` and `updateTeamMemberAction`; `TeamClient.tsx` statically imports `UserFormModal` & `UserDetailsDrawer`, lacks `PaginationBar` and `useDeferredValue`.
