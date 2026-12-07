# Users Module — Architecture, Security & Performance Audit

- **Files:** `UsersClient.tsx` (800 LOC), `UserFormModal.tsx` (646 LOC), `UserDetailsDrawer.tsx` (345 LOC).
- **Consumers:** `app/dashboard/users/page.tsx`, `features/team/components/*`.
- **Key Findings:**
  1. **Permission Catalog Drift:** `UserDetailsDrawer.tsx` hardcodes `PERMISSION_GROUPS`, omitting the 18 Business Analytics permissions present in `lib/permissions-catalog.ts`.
  2. **Performance & UI:** `UsersClient.tsx` lacks `useDeferredValue` on directory search, fetches without setting `loading = true` inside effect reloads, and statically bundles 2 large lifecycle modals (Deactivate & Soft-Delete/Handover) instead of lazy-loading via `next/dynamic`.
