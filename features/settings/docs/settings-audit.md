# Settings Module — Architecture, Security & Performance Audit

- **Files:** `SettingsClient.tsx` (360 LOC), backed by `WorkspaceProvider.updateSettings` -> `updateWorkspaceSettingsAction`.
- **Consumers:** `app/dashboard/settings/page.tsx`.
- **Key Findings:**
  1. **Security / Bug:** `workspaceSettings.upsert` in `workspace.actions.ts:99` hardcodes `create: { id: 'default' }` instead of `user.workspaceId`; UI renders editable controls when `permissions.canViewSettings` is true without disabling inputs if `!permissions.canManageSettings`.
  2. **UX / State:** Form fields do not expose `defaultTaskView`/`dateFormat` present in schema, and local state does not sync if `settings` updates from workspace refresh.
