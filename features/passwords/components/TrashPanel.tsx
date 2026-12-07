'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  listDeletedVaultItemsAction,
  permanentlyDeleteItemAction,
  restoreDeletedItemAction,
} from '../actions/history.actions';
import { decryptVaultItemEnvelope } from '../lib/crypto';
import { getItemPrimarySubtitle, ITEM_TYPE_META } from '../lib/item-meta';
import type {
  DecryptedVaultItem,
  VaultItemDTO,
  VaultSummaryDTO,
} from '../types';
import { ItemTypeIcon, VaultIcon } from './VaultIcon';

interface TrashPanelProps {
  vaultMap: Map<string, VaultSummaryDTO>;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  onRestored: (item: DecryptedVaultItem, rawDto: VaultItemDTO) => void;
  onNotify: (title: string, variant?: 'default' | 'success' | 'danger') => void;
  onVaultLocked: () => void;
}

export function TrashPanel({
  vaultMap,
  getVaultKey,
  onRestored,
  onNotify,
  onVaultLocked,
}: TrashPanelProps) {
  const [loading, setLoading] = useState(true);
  const [deletedItems, setDeletedItems] = useState<
    Array<{ item: DecryptedVaultItem; deletedAt: string }>
  >([]);
  const [confirmPermanent, setConfirmPermanent] = useState<DecryptedVaultItem | null>(null);

  const fetchTrash = useCallback(async () => {
    const res = await listDeletedVaultItemsAction();
    setLoading(false);
    if (!res.ok) {
      if (res.error.toLowerCase().includes('locked')) onVaultLocked();
      else onNotify(res.error, 'danger');
      return;
    }

    const decryptedMaybe = await Promise.all(
      res.data.items.map(async (dto) => {
        const key = getVaultKey(dto.vaultId);
        if (!key) return null;
        try {
          const payload = await decryptVaultItemEnvelope(dto, key);
          return {
            deletedAt: dto.deletedAt,
            item: {
              id: dto.id,
              vaultId: dto.vaultId,
              favorite: dto.favorite,
              createdAt: dto.createdAt,
              updatedAt: dto.updatedAt,
              payload,
            },
          };
        } catch {
          return null;
        }
      })
    );
    setDeletedItems(
      decryptedMaybe.filter(
        (entry): entry is { item: DecryptedVaultItem; deletedAt: string } =>
          entry !== null
      )
    );
  }, [getVaultKey, onNotify, onVaultLocked]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchTrash();
    });
    return () => {
      active = false;
    };
  }, [fetchTrash]);

  const handleRestore = async (target: DecryptedVaultItem) => {
    const res = await restoreDeletedItemAction({
      vaultId: target.vaultId,
      itemId: target.id,
    });
    if (!res.ok) {
      onNotify(res.error, 'danger');
      return;
    }
    setDeletedItems((prev) => prev.filter((x) => x.item.id !== target.id));
    onRestored(
      {
        id: res.data.item.id,
        vaultId: res.data.item.vaultId,
        favorite: res.data.item.favorite,
        createdAt: res.data.item.createdAt,
        updatedAt: res.data.item.updatedAt,
        payload: target.payload,
      },
      res.data.item
    );
    onNotify(`Restored "${target.payload.title}"`, 'success');
  };

  const handlePermanentDelete = async () => {
    if (!confirmPermanent) return;
    const target = confirmPermanent;
    setConfirmPermanent(null);
    const res = await permanentlyDeleteItemAction({
      vaultId: target.vaultId,
      itemId: target.id,
    });
    if (!res.ok) {
      onNotify(res.error, 'danger');
      return;
    }
    setDeletedItems((prev) => prev.filter((x) => x.item.id !== target.id));
    onNotify(`Permanently deleted "${target.payload.title}"`, 'default');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2.5">
          <Trash2 className="h-4 w-4 text-rose-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recently Deleted</h2>
            <p className="text-xs text-slate-500">
              Restore deleted encrypted items or permanently purge them from PostgreSQL.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void fetchTrash();
          }}
          aria-label="Refresh trash"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Loading recently deleted items...
        </div>
      ) : deletedItems.length === 0 ? (
        <EmptyState
          icon={<Trash2 className="h-5 w-5" />}
          title="Trash is empty"
          description="Deleted items appear here so you can recover or permanently erase them."
        />
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {deletedItems.map(({ item, deletedAt }) => {
            const vault = vaultMap.get(item.vaultId);
            const meta = ITEM_TYPE_META[item.payload.type];
            const canDelete = vault ? vault.canDeleteItems && vault.role !== 'VIEWER' : true;
            const canRestore = vault ? vault.role !== 'VIEWER' : true;

            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                    <ItemTypeIcon type={item.payload.type} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 truncate">
                        {item.payload.title}
                      </span>
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px]', meta.badgeClass)}>
                        {meta.label}
                      </span>
                      {vault && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-500">
                          <VaultIcon icon={vault.icon} className="h-2.5 w-2.5" />
                          {vault.name}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {getItemPrimarySubtitle(item.payload)} · Deleted {formatTimestamp(deletedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canRestore && (
                    <button
                      type="button"
                      onClick={() => void handleRestore(item)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmPermanent(item)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Forever
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmPermanent)}
        onClose={() => setConfirmPermanent(null)}
        onConfirm={() => void handlePermanentDelete()}
        title={
          confirmPermanent
            ? `Permanently delete "${confirmPermanent.payload.title}"?`
            : 'Permanently delete item?'
        }
        description="This permanently erases the encrypted item and all version history. It cannot be undone."
        confirmLabel="Delete Forever"
        variant="danger"
      />
    </div>
  );
}
