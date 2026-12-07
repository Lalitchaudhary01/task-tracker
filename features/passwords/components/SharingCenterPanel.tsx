'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  RefreshCw,
  Share2,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  listOutgoingSharesAction,
  listSharedWithMeAction,
  revokeShareAction,
  updateSharedItemPayloadAction,
} from '../actions/sharing.actions';
import {
  decryptInternallySharedItem,
  reencryptInternallySharedItem,
} from '../lib/crypto';
import { getItemPrimarySubtitle, ITEM_TYPE_META } from '../lib/item-meta';
import type {
  DecryptedSharedItem,
  DecryptedVaultPayload,
  VaultShareDTO,
} from '../types';
import { ItemTypeIcon } from './VaultIcon';

interface SharingCenterPanelProps {
  getPrivateKey: () => CryptoKey | null;
  copiedKey: string | null;
  onCopySecret: (key: string, value: string, label: string) => void;
  onNotify: (title: string, variant?: 'default' | 'success' | 'danger') => void;
  onVaultLocked: () => void;
}

export function SharingCenterPanel({
  getPrivateKey,
  copiedKey,
  onCopySecret,
  onNotify,
  onVaultLocked,
}: SharingCenterPanelProps) {
  const [tab, setTab] = useState<'received' | 'outgoing'>('received');
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sharedWithMe, setSharedWithMe] = useState<DecryptedSharedItem[]>([]);
  const [outgoing, setOutgoing] = useState<VaultShareDTO[]>([]);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [editingShare, setEditingShare] = useState<DecryptedSharedItem | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchAllShares = useCallback(async () => {
    const [inRes, outRes] = await Promise.all([
      listSharedWithMeAction(),
      listOutgoingSharesAction(),
    ]);
    setNowMs(Date.now());
    setLoading(false);

    if (!inRes.ok) {
      if (inRes.error.toLowerCase().includes('locked')) onVaultLocked();
      else onNotify(inRes.error, 'danger');
      return;
    }
    if (!outRes.ok) {
      onNotify(outRes.error, 'danger');
    } else {
      setOutgoing(outRes.data);
    }

    const privKey = getPrivateKey();
    if (!privKey) return;

    const decryptedMaybe = await Promise.all(
      inRes.data.items.map(async (entry): Promise<DecryptedSharedItem | null> => {
        try {
          const payload = await decryptInternallySharedItem(
            entry.item,
            entry.wrappedItemKey,
            privKey
          );
          return {
            shareId: entry.shareId,
            permission: entry.permission,
            expiresAt: entry.expiresAt,
            sharedByName: entry.sharedByName,
            sharedByEmail: entry.sharedByEmail,
            wrappedItemKey: entry.wrappedItemKey,
            rawDto: entry.item,
            item: {
              id: entry.item.id,
              vaultId: entry.item.vaultId,
              favorite: entry.item.favorite,
              createdAt: entry.item.createdAt,
              updatedAt: entry.item.updatedAt,
              payload,
            },
          };
        } catch {
          return null;
        }
      })
    );
    setSharedWithMe(
      decryptedMaybe.filter((item): item is DecryptedSharedItem => item !== null)
    );
  }, [getPrivateKey, onNotify, onVaultLocked]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchAllShares();
    });
    return () => {
      active = false;
    };
  }, [fetchAllShares]);

  const handleRevoke = async (shareId: string) => {
    const res = await revokeShareAction({ shareId });
    if (!res.ok) {
      onNotify(res.error, 'danger');
      return;
    }
    setOutgoing((prev) =>
      prev.map((s) =>
        s.id === shareId ? { ...s, revokedAt: new Date().toISOString() } : s
      )
    );
    onNotify('Share access revoked', 'default');
  };

  const handleSaveSharedEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShare) return;
    const privKey = getPrivateKey();
    if (!privKey) {
      onVaultLocked();
      return;
    }

    setSavingEdit(true);
    try {
      const updatedPayload: DecryptedVaultPayload = {
        ...editingShare.item.payload,
        ...(editingShare.item.payload.type === 'login' ||
        editingShare.item.payload.type === 'database' ||
        editingShare.item.payload.type === 'wifi'
          ? { password: editPassword }
          : {}),
        notes: editNotes,
      };
      const enc = await reencryptInternallySharedItem(
        updatedPayload,
        editingShare.rawDto,
        editingShare.wrappedItemKey,
        privKey
      );
      const res = await updateSharedItemPayloadAction({
        shareId: editingShare.shareId,
        itemId: editingShare.item.id,
        vaultId: editingShare.item.vaultId,
        ...enc,
      });
      if (!res.ok) {
        onNotify(res.error, 'danger');
        return;
      }
      setSharedWithMe((prev) =>
        prev.map((s) =>
          s.shareId === editingShare.shareId
            ? {
                ...s,
                item: { ...s.item, updatedAt: res.data.updatedAt, payload: updatedPayload },
              }
            : s
        )
      );
      setEditingShare(null);
      onNotify('Shared item updated securely', 'success');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2.5">
          <Share2 className="h-4 w-4 text-[#635BDB]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Secure Item Sharing
            </h2>
            <p className="text-xs text-slate-500">
              End-to-end encrypted internal shares and zero-knowledge expiring links.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setTab('received')}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium',
                tab === 'received'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              )}
            >
              Shared With Me ({sharedWithMe.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('outgoing')}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium',
                tab === 'outgoing'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              )}
            >
              Outgoing Shares ({outgoing.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void fetchAllShares();
            }}
            aria-label="Refresh shares"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Decrypting shared items...
        </div>
      ) : tab === 'received' ? (
        sharedWithMe.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No items shared with you"
            description="When a teammate shares an item with you or your team, it appears here wrapped for your private key."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {sharedWithMe.map((entry) => {
              const p = entry.item.payload;
              const meta = ITEM_TYPE_META[p.type];
              const isRevealed = revealedIds.has(entry.shareId);
              const canCopy = entry.permission === 'COPY' || entry.permission === 'EDIT';
              const secretVal = p.password || p.apiSecret || p.content || '';
              const copyKey = `sh-${entry.shareId}`;

              return (
                <div
                  key={entry.shareId}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
                        <ItemTypeIcon type={p.type} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="truncate text-sm font-semibold text-slate-900">
                            {p.title}
                          </h3>
                          <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', meta.badgeClass)}>
                            {entry.permission}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {getItemPrimarySubtitle(p)}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          From {entry.sharedByName} ({entry.sharedByEmail})
                        </p>
                      </div>
                    </div>

                    {entry.permission === 'EDIT' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingShare(entry);
                          setEditPassword(p.password ?? '');
                          setEditNotes(p.notes ?? '');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                    )}
                  </div>

                  {secretVal && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                      <span className="truncate font-mono text-xs text-slate-800">
                        {isRevealed ? secretVal : '••••••••••••'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(entry.shareId)) next.delete(entry.shareId);
                              else next.add(entry.shareId);
                              return next;
                            })
                          }
                          aria-label="Toggle secret"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500"
                        >
                          {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        {canCopy && (
                          <button
                            type="button"
                            onClick={() => onCopySecret(copyKey, secretVal, 'Shared secret')}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                          >
                            {copiedKey === copyKey ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === copyKey ? 'Copied' : 'Copy'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : outgoing.length === 0 ? (
        <EmptyState
          icon={<Link2 className="h-5 w-5" />}
          title="No outgoing shares yet"
          description="Open any item details drawer and click Share to share internally or generate an expiring external link."
        />
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {outgoing.map((s) => {
            const isRevoked = Boolean(s.revokedAt);
            const isExpired = Boolean(
              s.expiresAt && new Date(s.expiresAt).getTime() <= nowMs
            );
            return (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {s.kind}
                    </span>
                    <span className="font-medium text-slate-800">
                      {s.kind === 'INTERNAL'
                        ? `Shared with ${s.recipients.map((r) => r.name).join(', ')} (${s.permission})`
                        : `External link${s.oneTimeAccess ? ' · One-time' : ''}${
                            s.recipientEmailRestriction ? ` · ${s.recipientEmailRestriction}` : ''
                          }`}
                    </span>
                    {isRevoked && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                        Revoked
                      </span>
                    )}
                    {!isRevoked && isExpired && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                        Expired
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Created {formatTimestamp(s.createdAt)} · Views: {s.accessCount}
                    {s.expiresAt && ` · Expires ${formatTimestamp(s.expiresAt)}`}
                  </div>
                </div>

                {!isRevoked && !isExpired && (
                  <button
                    type="button"
                    onClick={() => void handleRevoke(s.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Ban className="h-3 w-3" />
                    Revoke
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editingShare)}
        onClose={() => setEditingShare(null)}
        title={editingShare ? `Edit Shared "${editingShare.item.payload.title}"` : 'Edit Shared Item'}
        subtitle="Re-encrypts changes using the shared item key."
        maxWidth="460px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingShare(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="shared-item-edit-form"
              disabled={savingEdit}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              {savingEdit ? 'Encrypting...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="shared-item-edit-form" onSubmit={handleSaveSharedEdit} className="space-y-3">
          {editingShare &&
            (editingShare.item.payload.type === 'login' ||
              editingShare.item.payload.type === 'database' ||
              editingShare.item.payload.type === 'wifi') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Password
                </label>
                <input
                  type="text"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs"
                />
              </div>
            )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
