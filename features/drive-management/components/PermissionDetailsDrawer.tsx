'use client';

import React, { useState } from 'react';
import { Calendar, CheckCircle2, Lock, Shield, Trash2, UserCheck, XCircle } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { formatTimestamp } from '@/lib/utils';
import type {
  DrivePermissionCapabilities,
  MatrixPermissionCapabilityKey,
  PermissionDetailsDTO,
} from '../types';
import {
  CapabilityBadges,
  PermissionSourceBadge,
  PermissionStatusBadge,
} from './PermissionBadges';

interface PermissionDetailsDrawerProps {
  details: PermissionDetailsDTO | null;
  loading: boolean;
  onClose: () => void;
  onSaveCapabilities: (input: {
    clientId: string;
    folderId: string;
    userId: string;
    capabilities: DrivePermissionCapabilities;
    inheritChildren: boolean;
    isOverride: boolean;
    expiresAt: string | null;
  }) => Promise<boolean>;
  onRevoke: (assignmentId: string, userId: string, folderId: string) => Promise<boolean>;
}

const CAPABILITY_ITEMS: Array<{
  key: keyof DrivePermissionCapabilities;
  label: string;
  tag: MatrixPermissionCapabilityKey;
}> = [
  { key: 'canView', label: 'View Folder', tag: 'VIEW' },
  { key: 'canUpload', label: 'Upload Files', tag: 'UPLOAD' },
  { key: 'canEdit', label: 'Edit / Rename', tag: 'EDIT' },
  { key: 'canDownload', label: 'Download Files', tag: 'DOWNLOAD' },
  { key: 'canDelete', label: 'Delete Documents', tag: 'DELETE' },
  { key: 'canShare', label: 'External Share', tag: 'SHARE' },
];

export function PermissionDetailsDrawer({
  details,
  loading,
  onClose,
  onSaveCapabilities,
  onRevoke,
}: PermissionDetailsDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const [caps, setCaps] = useState<DrivePermissionCapabilities>({
    canView: true,
    canUpload: false,
    canEdit: false,
    canDownload: false,
    canDelete: false,
    canShare: false,
  });
  const [inheritChildren, setInheritChildren] = useState(true);
  const [isOverride, setIsOverride] = useState(false);
  const [expiresAtInput, setExpiresAtInput] = useState('');

  const startEditing = () => {
    if (!details) return;
    setCaps({ ...details.entry.effectiveCapabilities, canView: true });
    setInheritChildren(true);
    setIsOverride(details.entry.source === 'EXPLICIT_OVERRIDE');
    setExpiresAtInput(details.entry.expiresAt ? details.entry.expiresAt.slice(0, 10) : '');
    setEditing(true);
  };

  const handleSave = async () => {
    if (!details) return;
    setSaving(true);
    const ok = await onSaveCapabilities({
      clientId: details.entry.clientId,
      folderId: details.entry.folderId,
      userId: details.entry.userId,
      capabilities: { ...caps, canView: true },
      inheritChildren,
      isOverride,
      expiresAt: expiresAtInput ? new Date(`${expiresAtInput}T23:59:59.000Z`).toISOString() : null,
    });
    setSaving(false);
    if (ok) {
      setEditing(false);
    }
  };

  const entry = details?.entry ?? null;
  const directAssignmentId =
    entry && entry.source !== 'INHERITED' ? entry.assignmentId : null;

  return (
    <>
      <Modal
        open={Boolean(details)}
        onClose={() => {
          setEditing(false);
          onClose();
        }}
        variant="drawer"
        maxWidth="540px"
        title={entry ? `${entry.userName} · Folder Access Details` : 'Permission Details'}
        subtitle={entry ? `${entry.clientName} (${entry.clientCode}) · ${entry.folderPath}` : ''}
        footer={
          entry ? (
            <div className="flex w-full items-center justify-between gap-2">
              {directAssignmentId && entry.status === 'ACTIVE' ? (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revoke Grant
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {entry.source === 'INHERITED'
                    ? 'Create explicit override to customize child permissions'
                    : 'No direct active grant'}
                </span>
              )}

              <div className="flex items-center gap-2">
                {editing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={saving}
                      className="inline-flex h-9 items-center rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Saving...' : 'Save Permission'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={startEditing}
                    className="inline-flex h-9 items-center rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] cursor-pointer"
                  >
                    {entry.source === 'INHERITED' ? 'Create Child Override' : 'Edit Permission'}
                  </button>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {loading && !entry ? (
          <div className="space-y-3 py-6">
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : entry ? (
          <div className="space-y-4">
            {/* Clicked capability banner */}
            {details?.clickedCapability && (
              <div
                className={
                  details.capabilityAllowed
                    ? 'flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5'
                    : 'flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5'
                }
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  {details.capabilityAllowed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-slate-400" />
                  )}
                  <span>
                    Selected Capability: <span className="font-mono">{details.clickedCapability}</span>
                  </span>
                </div>
                <span
                  className={
                    details.capabilityAllowed
                      ? 'text-xs font-semibold text-emerald-700'
                      : 'text-xs font-semibold text-slate-600'
                  }
                >
                  {details.capabilityAllowed ? 'Allowed' : 'Denied'}
                </span>
              </div>
            )}

            {/* Status & source */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">{entry.userName}</p>
                  <p className="text-[11px] text-slate-500">
                    {entry.userEmail} · {entry.departmentName} · {entry.userRoleTitle}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <PermissionSourceBadge source={entry.source} />
                  <PermissionStatusBadge status={entry.status} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600">
                <span className="font-medium text-slate-800">{entry.clientName}</span>
                <span>/</span>
                <span className="font-mono text-slate-700">{entry.folderPath}</span>
                {entry.isSensitiveFolder && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                    <Lock className="h-2.5 w-2.5" />
                    Sensitive
                  </span>
                )}
              </div>
            </div>

            {editing ? (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/20 p-3.5">
                <p className="text-xs font-semibold text-slate-900">Edit Capabilities</p>
                <div className="grid grid-cols-2 gap-2">
                  {CAPABILITY_ITEMS.map((item) => {
                    const checked = caps[item.key];
                    const disabled = item.key === 'canView';
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={(e) =>
                            setCaps((prev) => ({ ...prev, [item.key]: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inheritChildren}
                      onChange={(e) => setInheritChildren(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                    />
                    Inherit to subfolders
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isOverride}
                      onChange={(e) => setIsOverride(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                    />
                    Child override rule
                  </label>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-700">
                    Expiration Date (optional)
                  </label>
                  <input
                    type="date"
                    value={expiresAtInput}
                    onChange={(e) => setExpiresAtInput(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-900"
                  />
                </div>
              </div>
            ) : (
              <>
                {/* Effective vs Direct vs Inherited breakdown */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Shield className="h-3.5 w-3.5 text-[#635BDB]" />
                    Effective Capabilities
                  </div>
                  <CapabilityBadges capabilities={entry.effectiveCapabilities} />

                  {entry.directCapabilities && (
                    <div className="border-t border-slate-100 pt-2.5">
                      <p className="mb-1 text-[11px] font-medium text-slate-500">
                        Direct Assignment Capabilities
                      </p>
                      <CapabilityBadges capabilities={entry.directCapabilities} />
                    </div>
                  )}

                  {entry.inheritedCapabilities && (
                    <div className="border-t border-slate-100 pt-2.5">
                      <p className="mb-1 text-[11px] font-medium text-slate-500">
                        Inherited From{' '}
                        <span className="font-mono text-slate-700">
                          {entry.inheritedFromPath ?? 'Ancestor Folder'}
                        </span>
                      </p>
                      <CapabilityBadges capabilities={entry.inheritedCapabilities} />
                    </div>
                  )}
                </div>

                {/* Metadata grid */}
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <div>
                    <p className="flex items-center gap-1 text-[11px] text-slate-400">
                      <UserCheck className="h-3 w-3" /> Assigned By
                    </p>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {entry.assignedByName ?? 'System'}
                    </p>
                  </div>
                  <div>
                    <p className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Calendar className="h-3 w-3" /> Assigned At
                    </p>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {entry.assignedAt ? formatTimestamp(entry.assignedAt) : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Expiration</p>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {entry.expiresAt ? formatTimestamp(entry.expiresAt) : 'No expiration'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Last Accessed</p>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {entry.lastAccessedAt ? formatTimestamp(entry.lastAccessedAt) : 'Not recorded'}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmRevoke}
        onClose={() => setConfirmRevoke(false)}
        variant="danger"
        title="Revoke Folder Assignment"
        description={
          entry
            ? `Revoke ${entry.userName}'s direct permission on ${entry.folderPath}? Inherited parent grants (if any) remain intact.`
            : 'Revoke this folder assignment?'
        }
        confirmLabel="Revoke Permission"
        onConfirm={() => {
          if (directAssignmentId && entry) {
            void onRevoke(directAssignmentId, entry.userId, entry.folderId);
          }
        }}
      />
    </>
  );
}
