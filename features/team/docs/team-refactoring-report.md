# Team Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/team/`

## Summary of Changes
- **Layered Architecture (`repositories/team.repository.ts`, `services/team.service.ts`, `actions/team.actions.ts`):** Extracted all direct Prisma queries out of `team.actions.ts` into `team.repository.ts` and moved business orchestration/authorization logic into `team.service.ts`, leaving `team.actions.ts` as a thin `'use server'` facade.
- **Validation & Security Hardening (`schemas/team.schemas.ts`, `services/team.service.ts`):** Added `deleteTeamMemberOptionsSchema` and `usersDirectoryQuerySchema`; switched all action/service paths to read strictly from `parsed.data.*`; enforced `workspaceId` and `deletedAt: null` checks across admins, departments, supervisors, and `getUserByIdService`; parallelized independent validation queries.
- **UI & Client Performance (`components/TeamClient.tsx`):** Lazy-loaded `UserFormModal` and `UserDetailsDrawer` via `next/dynamic`, added `useDeferredValue` on search input, replaced `O(U * T)` per-member task scans with a single `O(T)` task counts map, and adopted shared `<PaginationBar>`.
- **Regression Coverage (`features/team/__tests__/core-business.test.ts`):** Added dedicated regression tests and updated test assertions cleanly for the new service/repository structure.
