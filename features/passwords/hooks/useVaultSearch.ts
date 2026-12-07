'use client';

import { useDeferredValue, useMemo } from 'react';
import { getItemSearchableText } from '../utils/format-item';
import type { DecryptedVaultItem, VaultItemType } from '../types';

export type VaultScopeFilter =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'recent' }
  | { kind: 'vault'; vaultId: string };

interface UseVaultSearchOptions {
  items: DecryptedVaultItem[];
  scope: VaultScopeFilter;
  typeFilter: VaultItemType | 'all';
  categoryFilter: string;
  search: string;
  recentlyUsedIds: string[];
}

/**
 * Performs local in-memory search & filtering over decrypted vault items.
 */
export function useVaultSearch({
  items,
  scope,
  typeFilter,
  categoryFilter,
  search,
  recentlyUsedIds,
}: UseVaultSearchOptions): DecryptedVaultItem[] {
  const deferredSearch = useDeferredValue(search);

  return useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const recentOrder = new Map(recentlyUsedIds.map((id, idx) => [id, idx]));

    const filtered = items.filter((item) => {
      if (scope.kind === 'vault' && item.vaultId !== scope.vaultId) return false;
      if (scope.kind === 'favorites' && !item.favorite) return false;
      if (scope.kind === 'recent' && !recentOrder.has(item.id)) return false;
      if (typeFilter !== 'all' && item.payload.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.payload.category !== categoryFilter) return false;
      if (q && !getItemSearchableText(item.payload).includes(q)) return false;
      return true;
    });

    if (scope.kind === 'recent') {
      return [...filtered].sort(
        (a, b) => (recentOrder.get(a.id) ?? 999) - (recentOrder.get(b.id) ?? 999)
      );
    }
    return filtered;
  }, [items, scope, typeFilter, categoryFilter, deferredSearch, recentlyUsedIds]);
}
