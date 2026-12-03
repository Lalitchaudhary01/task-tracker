'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Lock, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import {
  addSharedDriveMemberAction,
  getSharedDriveMembersAction,
  removeSharedDriveMemberAction,
  updateSharedDriveMemberRoleAction,
} from '../actions';
import type {
  GoogleDrivePermissionMemberDTO,
  GoogleSharedDriveItemDTO,
} from '../types';

interface SharedDriveMembersModalProps {
  drive: GoogleSharedDriveItemDTO | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

const ASSIGNABLE_ROLES = ['reader', 'commenter', 'writer', 'fileOrganizer'] as const;

export function SharedDriveMembersModal({
  drive,
  onClose,
  onChanged,
}: SharedDriveMembersModalProps) {
  const [members, setMembers] = useState<GoogleDrivePermissionMemberDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [roleInput, setRoleInput] =
    useState<'reader' | 'commenter' | 'writer' | 'fileOrganizer'>('reader');
  const [allowExternal, setAllowExternal] = useState(false);
  const [pendingRemove, setPendingRemove] =
    useState<GoogleDrivePermissionMemberDTO | null>(null);

  const driveId = drive?.googleDriveId;

  const loadMembers = useCallback(async () => {
    if (!driveId) return;
    setLoading(true);
    setError(null);
    const res = await getSharedDriveMembersAction(driveId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      setMembers([]);
      return;
    }
    setMembers(res.data);
  }, [driveId]);

  useEffect(() => {
    if (!driveId) return;
    const t = window.setTimeout(() => {
      void loadMembers();
    }, 0);
    return () => window.clearTimeout(t);
  }, [driveId, loadMembers]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drive?.googleDriveId || !emailInput.trim()) return;
    setError(null);
    const res = await addSharedDriveMemberAction({
      targetId: drive.googleDriveId,
      emailAddress: emailInput.trim(),
      role: roleInput,
      allowExternal,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEmailInput('');
    setAllowExternal(false);
    await loadMembers();
    await onChanged();
  };

  const handleRoleChange = async (
    permissionId: string,
    nextRole: 'reader' | 'commenter' | 'writer' | 'fileOrganizer'
  ) => {
    if (!drive?.googleDriveId) return;
    setError(null);
    const res = await updateSharedDriveMemberRoleAction({
      targetId: drive.googleDriveId,
      permissionId,
      role: nextRole,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await loadMembers();
    await onChanged();
  };

  const handleConfirmRemove = async () => {
    if (!drive?.googleDriveId || !pendingRemove) return;
    const res = await removeSharedDriveMemberAction({
      targetId: drive.googleDriveId,
      permissionId: pendingRemove.permissionId,
      confirmInheritedRemoval: pendingRemove.inherited,
    });
    setPendingRemove(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await loadMembers();
    await onChanged();
  };

  return (
    <>
      <Modal
        open={Boolean(drive)}
        onClose={onClose}
        variant="drawer"
        maxWidth="600px"
        title={drive ? `${drive.name} · Shared Drive Members` : 'Shared Drive Members'}
        subtitle="Manage Google Workspace permissions on this Shared Drive cleanly."
      >
        <div className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Add Member Form */}
          <form
            onSubmit={(e) => void handleAdd(e)}
            className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
          >
            <p className="font-semibold text-slate-900">Add Shared Drive Member</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="employee@company.com"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:col-span-2"
              />
              <select
                value={roleInput}
                onChange={(e) =>
                  setRoleInput(
                    e.target.value as 'reader' | 'commenter' | 'writer' | 'fileOrganizer'
                  )
                }
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs cursor-pointer"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowExternal}
                  onChange={(e) => setAllowExternal(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                />
                Allow external domain member (explicit approval)
              </label>
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Member
              </button>
            </div>
          </form>

          {/* Members List */}
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {members.map((member) => (
                <div
                  key={member.permissionId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {member.displayName || member.emailAddress || member.type}
                      </span>
                      {member.isExternal ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          <Globe className="h-2.5 w-2.5" />
                          External
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          <Lock className="h-2.5 w-2.5" />
                          Internal
                        </span>
                      )}
                      {member.inherited && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                          Inherited
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {member.emailAddress ?? `Permission ID: ${member.permissionId}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {member.role === 'organizer' ? (
                      <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-[#5249C9]">
                        organizer (Manager)
                      </span>
                    ) : (
                      <>
                        <select
                          aria-label={`Role for ${member.emailAddress ?? member.permissionId}`}
                          value={member.role}
                          disabled={member.inherited}
                          onChange={(e) =>
                            void handleRoleChange(
                              member.permissionId,
                              e.target.value as
                                | 'reader'
                                | 'commenter'
                                | 'writer'
                                | 'fileOrganizer'
                            )
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs cursor-pointer disabled:opacity-50"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => setPendingRemove(member)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          title="Remove Google Drive permission"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        onClose={() => setPendingRemove(null)}
        variant="danger"
        title="Remove Google Drive Member"
        description={
          pendingRemove?.inherited
            ? `Warning: ${pendingRemove.emailAddress ?? pendingRemove.permissionId} has INHERITED Shared Drive access. Confirm removing this permission?`
            : `Remove ${pendingRemove?.emailAddress ?? pendingRemove?.permissionId ?? 'member'} from this Shared Drive?`
        }
        confirmLabel="Remove Member"
        onConfirm={() => void handleConfirmRemove()}
      />
    </>
  );
}
