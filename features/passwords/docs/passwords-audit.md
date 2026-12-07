# Passwords Module — Architecture, Security & Performance Audit

- **Scale:** 9 action files (4,043 LOC), 20 components (`PasswordVaultWorkspace.tsx` 1,717 LOC), 13 lib modules (4,606 LOC), 7 schemas.
- **External Consumers:** `app/dashboard/passwords/page.tsx`, `app/share/[token]/page.tsx`, `features/auth/lib/cookie.service.ts` (`ZK_VAULT_COOKIE_NAME`).
- **Key Findings:**
  1. **Security (Critical):** Mixed `user.workspaceId || 'default'` (`totp.actions.ts`, half of `vault.actions.ts`) vs hardcoded `WORKSPACE_ID = 'default'` (`items`, `sharing`, `members`, `history`, `recovery`, `migration`, `security`) causes session cookie mismatches for non-default workspaces; `getShareableWorkspaceUsersAction` queries `user.findMany` without `workspaceId` or `deletedAt: null`; `updateSharedItemPayloadAction` omits `deletedAt: null`; `completeVaultRecoveryAction` does not revoke `VaultDevice` sessions or clear active ZK cookies.
  2. **Architecture & Performance:** Direct Prisma queries across all 9 action files without `repositories/`; `decryptAndMergeItems` decrypts up to 100 items serially instead of `Promise.all`; `useVaultSearch` lacks `useDeferredValue`; "Load More Items" hardcodes `'all'` scope.
