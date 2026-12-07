# Roles Module — Architecture, Security & Performance Audit

- **Files:** `roles.actions.ts` (333 LOC), `roles.schemas.ts` (20 LOC), `RolesClient.tsx` (562 LOC).
- **Consumers:** `app/dashboard/roles/page.tsx`, `WorkspaceProvider.tsx`.
- **Key Findings:**
  1. **Architecture:** No `services/` or `repositories/` layers; 11 direct Prisma queries inside `roles.actions.ts`.
  2. **Security:** `createRoleAction`, `updateRolePermissionsAction`, and `deleteRoleAction` read raw unparsed inputs after `safeParse()`; `createRoleAction` and `deleteRoleAction` omit `invalidateAuthCache()`.
  3. **Component:** `RolesClient.tsx` (`562` LOC) statically embeds `RoleFormModal` (`~215` LOC) and `ConfirmDialog`, with no `next/dynamic` or permission catalog filter.
