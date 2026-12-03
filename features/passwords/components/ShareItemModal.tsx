'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, Lock, Share2, Users } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import { getShareableWorkspaceUsersAction } from '../actions/members.actions';
import {
  createExternalShareAction,
  createInternalShareAction,
} from '../actions/sharing.actions';
import {
  createExternalShareSnapshot,
  wrapItemKeyForRecipients,
} from '../lib/crypto';
import type {
  DecryptedVaultItem,
  SharePermission,
  VaultItemDTO,
  WorkspaceMemberKeyDTO,
} from '../types';

interface ShareItemModalProps {
  open: boolean;
  userId: string;
  item: DecryptedVaultItem | null;
  rawItemDto: VaultItemDTO | null;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  onClose: () => void;
  onShared: (message: string) => void;
  onVaultLocked: () => void;
}

function ShareItemBody({
  userId,
  item,
  rawItemDto,
  getVaultKey,
  onClose,
  onShared,
  onVaultLocked,
}: Omit<ShareItemModalProps, 'open'> & {
  item: DecryptedVaultItem;
  rawItemDto: VaultItemDTO;
}) {
  const [tab, setTab] = useState<'internal' | 'external'>('internal');
  const [users, setUsers] = useState<WorkspaceMemberKeyDTO[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [permission, setPermission] = useState<SharePermission>('COPY');
  const [internalExpHours, setInternalExpHours] = useState<number>(168);

  const [extExpHours, setExtExpHours] = useState<1 | 24 | 168 | 720>(24);
  const [extEmail, setExtEmail] = useState('');
  const [oneTimeAccess, setOneTimeAccess] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getShareableWorkspaceUsersAction().then((res) => {
      if (!active) return;
      if (res.ok) setUsers(res.data.filter((u) => u.userId !== userId));
      else if (res.error.toLowerCase().includes('locked')) onVaultLocked();
    });
    return () => {
      active = false;
    };
  }, [userId, onVaultLocked]);

  const selectTeam = (teamId: string) => {
    const teamMembers = users.filter((u) => u.teamId === teamId && u.hasVaultInitialized);
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      for (const m of teamMembers) next.add(m.userId);
      return next;
    });
  };

  const teams = Array.from(
    new Map(
      users
        .filter((u) => u.teamId && u.teamName)
        .map((u) => [u.teamId!, u.teamName!])
    ).entries()
  );

  const handleInternalShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (selectedUserIds.size === 0) {
      setError('Select at least one employee or team.');
      return;
    }
    const vaultKey = getVaultKey(item.vaultId);
    if (!vaultKey) {
      onVaultLocked();
      return;
    }

    const recipients = users
      .filter((u) => selectedUserIds.has(u.userId) && u.publicKey)
      .map((u) => ({ userId: u.userId, publicKey: u.publicKey, teamId: u.teamId }));

    if (recipients.length === 0) {
      setError('Selected recipients must initialize their vaults first.');
      return;
    }

    setSubmitting(true);
    try {
      const wrapped = await wrapItemKeyForRecipients(rawItemDto, vaultKey, recipients);
      const res = await createInternalShareAction({
        vaultId: item.vaultId,
        itemId: item.id,
        permission,
        expiresInHours: internalExpHours > 0 ? internalExpHours : null,
        recipients: wrapped.map((w) => ({
          userId: w.userId,
          teamId: recipients.find((r) => r.userId === w.userId)?.teamId ?? null,
          wrappedKey: w.wrappedKey,
        })),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onShared(`Shared "${item.payload.title}" with ${wrapped.length} teammate(s).`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to share item.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const snap = await createExternalShareSnapshot(item.payload);
      const res = await createExternalShareAction({
        vaultId: item.vaultId,
        itemId: item.id,
        shareTokenHash: snap.shareTokenHash,
        encryptedSnapshot: snap.encryptedSnapshot,
        snapshotIv: snap.snapshotIv,
        snapshotTag: snap.snapshotTag,
        recipientEmailRestriction: extEmail.trim() || null,
        expiresInHours: extExpHours,
        oneTimeAccess,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const link = `${window.location.origin}/share/${snap.shareToken}#${snap.shareSecretB64Url}`;
      setGeneratedLink(link);
      onShared(`Created encrypted external share link for "${item.payload.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create external link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
        <button
          type="button"
          onClick={() => setTab('internal')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium',
            tab === 'internal'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <Users className="h-3.5 w-3.5" />
          Internal Team Share
        </button>
        <button
          type="button"
          onClick={() => setTab('external')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium',
            tab === 'external'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <Link2 className="h-3.5 w-3.5" />
          External E2EE Link
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {tab === 'internal' ? (
        <form onSubmit={handleInternalShare} className="space-y-3.5">
          {teams.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-500">Quick Add Team</div>
              <div className="flex flex-wrap gap-1.5">
                {teams.map(([tid, tname]) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => selectTeam(tid)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-[#5249C9]"
                  >
                    + {tname}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {users.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400">
                No other workspace employees found.
              </p>
            ) : (
              users.map((u) => (
                <label
                  key={u.userId}
                  className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      disabled={!u.hasVaultInitialized}
                      checked={selectedUserIds.has(u.userId)}
                      onChange={(e) => {
                        setSelectedUserIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(u.userId);
                          else next.delete(u.userId);
                          return next;
                        });
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">{u.name}</div>
                      <div className="truncate text-[10px] text-slate-400">
                        {u.email}
                        {!u.hasVaultInitialized && ' · Vault not initialized'}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400">{u.department}</span>
                </label>
              ))
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Permission
              </label>
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value as SharePermission)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="VIEW">View Only</option>
                <option value="COPY">View & Copy</option>
                <option value="EDIT">Can Edit</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Expiration
              </label>
              <select
                value={internalExpHours}
                onChange={(e) => setInternalExpHours(Number(e.target.value))}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value={24}>24 Hours</option>
                <option value={168}>7 Days</option>
                <option value={720}>30 Days</option>
                <option value={0}>No Expiration</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <Share2 className="h-3.5 w-3.5" />
            {submitting ? 'Wrapping Item Key...' : 'Share Encrypted Item'}
          </button>
        </form>
      ) : generatedLink ? (
        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <Lock className="h-3.5 w-3.5" />
            Zero-Knowledge Share Link Ready
          </div>
          <p className="text-[11px] text-emerald-800 leading-relaxed">
            The decryption secret is placed strictly in the URL <code className="font-mono">#fragment</code>{' '}
            and is never sent to or stored on ArthoVista servers.
          </p>
          <div className="rounded-lg border border-emerald-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 break-all select-all">
            {generatedLink}
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(generatedLink);
              setCopiedLink(true);
              window.setTimeout(() => setCopiedLink(false), 1800);
            }}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedLink ? 'Copied Secure Link' : 'Copy Share Link'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleCreateExternalLink} className="space-y-3.5">
          <p className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-[11px] text-slate-600">
            Encrypts a read-only copy with a fresh 256-bit key embedded only in the URL{' '}
            <code className="font-mono">#fragment</code>. Original vault keys are never exposed.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Expiration
              </label>
              <select
                value={extExpHours}
                onChange={(e) =>
                  setExtExpHours(Number(e.target.value) as 1 | 24 | 168 | 720)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value={1}>1 Hour</option>
                <option value={24}>24 Hours</option>
                <option value={168}>7 Days</option>
                <option value={720}>30 Days</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Restrict to Email (Optional)
              </label>
              <input
                type="email"
                value={extEmail}
                onChange={(e) => setExtEmail(e.target.value)}
                placeholder="recipient@company.com"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={oneTimeAccess}
              onChange={(e) => setOneTimeAccess(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
            />
            One-time access (auto-expires immediately after first view)
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <Link2 className="h-3.5 w-3.5" />
            {submitting ? 'Encrypting Snapshot...' : 'Generate Expiring E2EE Link'}
          </button>
        </form>
      )}
    </div>
  );
}

export function ShareItemModal(props: ShareItemModalProps) {
  const { open, item, rawItemDto, onClose } = props;
  return (
    <Modal
      open={open && Boolean(item && rawItemDto)}
      onClose={onClose}
      title={item ? `Share "${item.payload.title}"` : 'Share Item'}
      subtitle="Zero-knowledge internal sharing or E2EE expiring external link."
      maxWidth="540px"
    >
      {open && item && rawItemDto && (
        <ShareItemBody
          key={item.id}
          userId={props.userId}
          item={item}
          rawItemDto={rawItemDto}
          getVaultKey={props.getVaultKey}
          onClose={onClose}
          onShared={props.onShared}
          onVaultLocked={props.onVaultLocked}
        />
      )}
    </Modal>
  );
}
