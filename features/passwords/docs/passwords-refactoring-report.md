# Passwords (Zero-Knowledge Vault) Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/passwords/`

## Summary of Changes
- **Repository Layer (`features/passwords/repositories/vault.repository.ts`, `index.ts`):** Added `resolveVaultWorkspaceId`, unified `refreshZkVaultSession` (replacing 7 duplicated `refreshSessionOrFail` helpers across action files), `findShareableWorkspaceUsers`, `findValidInitializedWorkspaceUsers` (filtering `{ workspaceId, status: 'ACTIVE', deletedAt: null }`), `revokeUserVaultDevicesInTx`, and `findActiveVaultItemInTx`.
- **Workspace Isolation Across Actions:** Replaced hardcoded `WORKSPACE_ID = 'default'` with `resolveVaultWorkspaceId(user.workspaceId)` across `items.actions.ts`, `sharing.actions.ts`, `members.actions.ts`, `history.actions.ts`, `recovery.actions.ts`, `migration.actions.ts`, `security.actions.ts`, and the remaining actions in `vault.actions.ts`, eliminating session cookie mismatches in non-default workspaces.
- **Security Hardening:**
  - Enforced `deletedAt: null` check via `findActiveVaultItemInTx` inside `updateSharedItemPayloadAction`.
  - Enforced `account.workspaceId === workspaceId` in `fetchRecoveryBundleAction`.
  - Updated `completeVaultRecoveryAction` to revoke all active `VaultDevice` sessions inside the recovery transaction and clear active ZK session cookies & TOTP challenges.
- **Client Decryption & Search Performance (`PasswordVaultWorkspace.tsx`, `hooks/useVaultSearch.ts`):** Parallelized client-side envelope decryption with `Promise.all` (while preserving per-item failure reporting), fixed `Load More Items` pagination to pass the active `vaultId` instead of hardcoded `'all'`, and added `useDeferredValue` inside `useVaultSearch.ts`.
