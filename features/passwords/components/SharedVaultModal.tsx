'use client';

import React, { useEffect, useState } from 'react';
import { Trash2, UserPlus, Users } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import {
  addVaultMemberAction,
  createSharedVaultAction,
  getShareableWorkspaceUsersAction,
  listVaultMembersAction,
  removeVaultMemberAction,
  updateVaultMemberPermissionsAction,
} from '../actions/members.actions';
import {
  generateVaultKey,
  wrapAesKeyWithPublicKey,
} from '../lib/crypto';
import type {
  SharedVaultMemberDTO,
  VaultIconName,
  VaultRole,
  VaultSummaryDTO,
  WorkspaceMemberKeyDTO,
} from '../types';
import { VaultIcon } from './VaultIcon';

const ICONS: VaultIconName[] = ['briefcase', 'code', 'landmark', 'globe', 'server', 'folder'];

interface SharedVaultModalProps {
  open: boolean;
  userId: string;
  managingVault: VaultSummaryDTO | null;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  onClose: () => void;
  onSharedVaultCreated: (vault: VaultSummaryDTO, vaultKey: CryptoKey) => void;
  onVaultLocked: () => void;
}

function SharedVaultBody({
  userId,
  managingVault,
  getVaultKey,
  onClose,
  onSharedVaultCreated,
  onVaultLocked,
}: Omit<SharedVaultModalProps, 'open'>) {
  const [name, setName] = useState(managingVault?.name ?? '');
  const [icon, setIcon] = useState<VaultIconName>(managingVault?.icon ?? 'briefcase');
  const [workspaceUsers, setWorkspaceUsers] = useState<WorkspaceMemberKeyDTO[]>([]);
  const [members, setMembers] = useState<SharedVaultMemberDTO[]>([]);
  const [selectedNewMembers, setSelectedNewMembers] = useState<
    Map<string, { role: VaultRole; canCopySecrets: boolean; canDeleteItems: boolean }>
  >(new Map());
  const [inviteUserId, setInviteUserId] = useState('');
  const [inviteRole, setInviteRole] = useState<VaultRole>('EDITOR');
  const [inviteCanCopy, setInviteCanCopy] = useState(true);
  const [inviteCanDelete, setInviteCanDelete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getShareableWorkspaceUsersAction(),
      managingVault ? listVaultMembersAction(managingVault.id) : Promise.resolve(null),
    ]).then(([usersRes, membersRes]) => {
      if (!active) return;
      setLoading(false);
      if (!usersRes.ok) {
        if (usersRes.error.toLowerCase().includes('locked')) onVaultLocked();
        else setError(usersRes.error);
        return;
      }
      setWorkspaceUsers(usersRes.data);
      if (membersRes) {
        if (membersRes.ok) {
          setMembers(membersRes.data);
        } else {
          setError(membersRes.error);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [managingVault, onVaultLocked]);

  const handleCreateSharedVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Shared vault name must be at least 2 characters.');
      return;
    }

    const me = workspaceUsers.find((u) => u.userId === userId);
    if (!me?.publicKey) {
      setError('Your public key is not registered yet. Re-unlock your vault and retry.');
      return;
    }

    setSaving(true);
    try {
      const vaultKey = await generateVaultKey();
      const creatorWrappedKey = await wrapAesKeyWithPublicKey(vaultKey, me.publicKey);

      const memberEnvelopes: Array<{
        userId: string;
        role: VaultRole;
        canCopySecrets: boolean;
        canDeleteItems: boolean;
        wrappedKey: string;
      }> = [];

      for (const [targetId, perm] of selectedNewMembers.entries()) {
        const target = workspaceUsers.find((u) => u.userId === targetId);
        if (!target?.publicKey) continue;
        const wrappedKey = await wrapAesKeyWithPublicKey(vaultKey, target.publicKey);
        memberEnvelopes.push({
          userId: targetId,
          role: perm.role,
          canCopySecrets: perm.canCopySecrets,
          canDeleteItems: perm.canDeleteItems,
          wrappedKey,
        });
      }

      const res = await createSharedVaultAction({
        name: name.trim(),
        icon,
        creatorWrappedKey,
        wrappingAlg: 'RSA-OAEP-256',
        members: memberEnvelopes,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onSharedVaultCreated(res.data.vault, vaultKey);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shared vault.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async () => {
    if (!managingVault || !inviteUserId) return;
    setError('');
    const target = workspaceUsers.find((u) => u.userId === inviteUserId);
    if (!target?.publicKey) {
      setError('Selected user must initialize their vault before receiving wrapped keys.');
      return;
    }
    const vaultKey = getVaultKey(managingVault.id);
    if (!vaultKey) {
      onVaultLocked();
      return;
    }

    setSaving(true);
    try {
      const wrappedKey = await wrapAesKeyWithPublicKey(vaultKey, target.publicKey);
      const res = await addVaultMemberAction({
        vaultId: managingVault.id,
        targetUserId: target.userId,
        role: inviteRole,
        canCopySecrets: inviteRole === 'VIEWER' ? inviteCanCopy : true,
        canDeleteItems:
          inviteRole === 'MANAGER' ? true : inviteRole === 'EDITOR' ? inviteCanDelete : false,
        wrappedKey,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMembers((prev) => [...prev, res.data.member]);
      setInviteUserId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to wrap vault key for member.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (member: SharedVaultMemberDTO, nextRole: VaultRole) => {
    setError('');
    const res = await updateVaultMemberPermissionsAction({
      vaultId: member.vaultId,
      targetUserId: member.userId,
      role: nextRole,
      canCopySecrets: nextRole === 'VIEWER' ? member.canCopySecrets : true,
      canDeleteItems: nextRole === 'MANAGER' ? true : nextRole === 'EDITOR' ? member.canDeleteItems : false,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMembers((prev) =>
      prev.map((m) =>
        m.id === member.id
          ? {
              ...m,
              role: nextRole,
              canCopySecrets: nextRole === 'VIEWER' ? m.canCopySecrets : true,
              canDeleteItems:
                nextRole === 'MANAGER' ? true : nextRole === 'EDITOR' ? m.canDeleteItems : false,
            }
          : m
      )
    );
  };

  const handleRemoveMember = async (member: SharedVaultMemberDTO) => {
    setError('');
    const res = await removeVaultMemberAction({
      vaultId: member.vaultId,
      targetUserId: member.userId,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMembers((prev) => prev.filter((m) => m.id !== member.id));
  };

  const memberIdsSet = new Set(members.map((m) => m.userId));
  const eligibleInvitees = workspaceUsers.filter(
    (u) => u.userId !== userId && !memberIdsSet.has(u.userId)
  );

  if (loading) {
    return (
      <div className="py-10 text-center text-xs text-slate-500">
        Loading workspace public keys...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {!managingVault ? (
        <form id="shared-vault-create-form" onSubmit={handleCreateSharedVault} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Shared Vault Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Company Infrastructure"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Icon</label>
            <div className="flex flex-wrap gap-2">
              {ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg border',
                    icon === ic
                      ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                      : 'border-slate-200 bg-white text-slate-500'
                  )}
                >
                  <VaultIcon icon={ic} className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Users className="h-3.5 w-3.5 text-[#635BDB]" />
              Assign Initial Members (RSA-OAEP Public-Key Wrapped)
            </div>
            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {workspaceUsers
                .filter((u) => u.userId !== userId)
                .map((u) => {
                  const sel = selectedNewMembers.get(u.userId);
                  return (
                    <div key={u.userId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!u.hasVaultInitialized}
                          checked={Boolean(sel)}
                          onChange={(e) => {
                            setSelectedNewMembers((prev) => {
                              const next = new Map(prev);
                              if (e.target.checked) {
                                next.set(u.userId, {
                                  role: 'EDITOR',
                                  canCopySecrets: true,
                                  canDeleteItems: false,
                                });
                              } else {
                                next.delete(u.userId);
                              }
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
                      </label>

                      {sel && (
                        <select
                          value={sel.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as VaultRole;
                            setSelectedNewMembers((prev) => {
                              const next = new Map(prev);
                              next.set(u.userId, {
                                role: nextRole,
                                canCopySecrets: true,
                                canDeleteItems: nextRole === 'MANAGER',
                              });
                              return next;
                            });
                          }}
                          className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px]"
                        >
                          <option value="VIEWER">Viewer</option>
                          <option value="EDITOR">Editor</option>
                          <option value="MANAGER">Manager</option>
                        </select>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          <input type="hidden" value={saving ? '1' : '0'} />
        </form>
      ) : (
        <div className="space-y-4">
          {/* Invite Member */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <UserPlus className="h-3.5 w-3.5 text-[#635BDB]" />
              Add Member to {managingVault.name}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                value={inviteUserId}
                onChange={(e) => setInviteUserId(e.target.value)}
                className="sm:col-span-6 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
              >
                <option value="">Select workspace member...</option>
                {eligibleInvitees.map((u) => (
                  <option key={u.userId} value={u.userId} disabled={!u.hasVaultInitialized}>
                    {u.name} ({u.email})
                    {!u.hasVaultInitialized ? ' — Vault not initialized' : ''}
                  </option>
                ))}
              </select>

              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as VaultRole)}
                className="sm:col-span-3 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
              >
                <option value="VIEWER">Viewer</option>
                <option value="EDITOR">Editor</option>
                <option value="MANAGER">Manager</option>
              </select>

              <button
                type="button"
                disabled={saving || !inviteUserId}
                onClick={() => void handleAddMember()}
                className="sm:col-span-3 h-8 rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                Wrap & Add
              </button>
            </div>

            {inviteRole === 'VIEWER' && (
              <label className="flex items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={inviteCanCopy}
                  onChange={(e) => setInviteCanCopy(e.target.checked)}
                />
                Allow copying secrets
              </label>
            )}
            {inviteRole === 'EDITOR' && (
              <label className="flex items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={inviteCanDelete}
                  onChange={(e) => setInviteCanDelete(e.target.checked)}
                />
                Allow deleting items
              </label>
            )}
          </div>

          {/* Current Members */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">
              Members ({members.length})
            </div>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-800">{m.name}</div>
                    <div className="truncate text-[10px] text-slate-400">
                      {m.email} · {m.roleTitle}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={m.role}
                      onChange={(e) => void handleRoleChange(m, e.target.value as VaultRole)}
                      className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px]"
                    >
                      <option value="VIEWER">Viewer</option>
                      <option value="EDITOR">Editor</option>
                      <option value="MANAGER">Manager</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleRemoveMember(m)}
                      aria-label={`Remove ${m.name}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SharedVaultModal(props: SharedVaultModalProps) {
  const { open, managingVault, onClose } = props;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={managingVault ? `Team Access — ${managingVault.name}` : 'Create Shared Vault'}
      subtitle="Zero-knowledge key wrapping using recipients' RSA-OAEP-256 public keys."
      maxWidth="600px"
      footer={
        managingVault ? (
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            Done
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="shared-vault-create-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              Create Shared Vault
            </button>
          </>
        )
      }
    >
      {open && (
        <SharedVaultBody
          key={managingVault?.id ?? 'new-shared-vault'}
          userId={props.userId}
          managingVault={managingVault}
          getVaultKey={props.getVaultKey}
          onClose={onClose}
          onSharedVaultCreated={props.onSharedVaultCreated}
          onVaultLocked={props.onVaultLocked}
        />
      )}
    </Modal>
  );
}
