# Notifications Module — Architecture, Security & Performance Audit

- **Files:** `NotificationsClient.tsx` (95 LOC), backed by `features/providers/actions/workspace.actions.ts` (`markNotificationReadAction`, `markAllNotificationsReadAction`) and `lib/workspace-loader.ts`.
- **Consumers:** `app/dashboard/notifications/page.tsx`.
- **Key Findings:**
  1. **Security:** Notification clicks pass `n.link` directly to `router.push(n.link)` without relative-path sanitization.
  2. **Performance / UX:** Loaded notifications capped at 40 in `workspace-loader.ts` without filter or `PaginationBar` for larger notification lists.
