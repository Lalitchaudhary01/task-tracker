# Profile Module — Architecture, Security & Performance Audit

- **Files:** `ProfileClient.tsx` (211 LOC), backed by `WorkspaceProvider.updateProfile` -> `updateMyProfileAction`.
- **Consumers:** `app/dashboard/profile/page.tsx`.
- **Key Findings:**
  1. **Bugs:** Sends `'Focus Mode'` availability string rejected by server Zod enum `'In Focus'`; submits `roleTitle` which is stripped/ignored by `updateMyProfileSchema` and `updateMyProfileAction`; state does not sync if `currentMember` refreshes.
  2. **UX:** Server action supports password change (`currentPassword`/`newPassword`), while `ProfileClient` provides no optional password-update form.
