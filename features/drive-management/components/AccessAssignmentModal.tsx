'use client';

import React, { useMemo, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import { assignFolderPermissionAction } from '../actions/access.actions';
import { DRIVE_PERMISSION_CAPABILITIES } from '../constants';
import type {
  DriveAccessAssignmentDTO,
  DriveAccessEmployeeDTO,
  DriveClientDTO,
  DriveFolderDTO,
  DrivePermissionCapabilities,
} from '../types';

interface AccessAssignmentModalProps {
  open: boolean;
  editingAssignment: DriveAccessAssignmentDTO | null;
  employees: DriveAccessEmployeeDTO[];
  clients: Array<Pick<DriveClientDTO, 'id' | 'name' | 'code' | 'status' | 'rootFolderId'>>;
  folders: DriveFolderDTO[];
  onClose: () => void;
  onAssigned: (count: number) => void;
  onError: (msg: string) => void;
}

const CAP_KEYS: Array<{
  field: keyof DrivePermissionCapabilities;
  label: string;
  desc: string;
}> = [
  { field: 'canView', label: 'VIEW', desc: DRIVE_PERMISSION_CAPABILITIES[0].description },
  { field: 'canUpload', label: 'UPLOAD', desc: DRIVE_PERMISSION_CAPABILITIES[1].description },
  { field: 'canEdit', label: 'EDIT', desc: DRIVE_PERMISSION_CAPABILITIES[2].description },
  { field: 'canDownload', label: 'DOWNLOAD', desc: DRIVE_PERMISSION_CAPABILITIES[3].description },
  { field: 'canDelete', label: 'DELETE', desc: DRIVE_PERMISSION_CAPABILITIES[4].description },
  { field: 'canShare', label: 'SHARE', desc: DRIVE_PERMISSION_CAPABILITIES[5].description },
];

export function AccessAssignmentModal({
  open,
  editingAssignment,
  employees,
  clients,
  folders,
  onClose,
  onAssigned,
  onError,
}: AccessAssignmentModalProps) {
  const [userId, setUserId] = useState(
    editingAssignment?.userId ?? employees[0]?.id ?? ''
  );
  const [clientId, setClientId] = useState(
    editingAssignment?.clientId ?? clients[0]?.id ?? ''
  );
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>(
    editingAssignment ? [editingAssignment.folderId] : []
  );
  const [capabilities, setCapabilities] = useState<DrivePermissionCapabilities>(
    editingAssignment?.capabilities ?? {
      canView: true,
      canUpload: false,
      canEdit: false,
      canDownload: false,
      canDelete: false,
      canShare: false,
    }
  );
  const [inheritChildren, setInheritChildren] = useState(
    editingAssignment?.inheritChildren ?? true
  );
  const [isOverride, setIsOverride] = useState(
    editingAssignment?.isOverride ?? false
  );
  const [expiryMode, setExpiryMode] = useState<'PERMANENT' | 'TEMPORARY'>(
    editingAssignment?.expiresAt ? 'TEMPORARY' : 'PERMANENT'
  );
  const [expiryLocal, setExpiryLocal] = useState(
    editingAssignment?.expiresAt ? editingAssignment.expiresAt.slice(0, 16) : ''
  );
  const [saving, setSaving] = useState(false);

  const clientFolders = useMemo(
    () => folders.filter((f) => f.clientId === clientId),
    [folders, clientId]
  );

  const toggleFolder = (folderId: string) => {
    setSelectedFolderIds((prev) =>
      prev.includes(folderId) ? prev.filter((id) => id !== folderId) : [...prev, folderId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !clientId || selectedFolderIds.length === 0) {
      onError('Select an employee, client, and at least one folder.');
      return;
    }

    let expiresIso: string | null = null;
    if (expiryMode === 'TEMPORARY') {
      if (!expiryLocal) {
        onError('Select an expiry date and time for temporary access.');
        return;
      }
      const parsedDate = new Date(expiryLocal);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate <= new Date()) {
        onError('Expiry date must be in the future.');
        return;
      }
      expiresIso = parsedDate.toISOString();
    }

    setSaving(true);
    const res = await assignFolderPermissionAction({
      userId,
      clientId,
      folderIds: selectedFolderIds,
      capabilities,
      inheritChildren,
      isOverride,
      expiresAt: expiresIso,
    });
    setSaving(false);

    if (!res.ok) {
      onError(res.error);
      return;
    }

    onAssigned(res.data.assignedCount);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingAssignment
          ? `Edit Folder Permission · ${editingAssignment.userName}`
          : 'Assign Employee Folder Access'
      }
      subtitle="Step-by-step explicit folder access with independent capability controls, inheritance, and expiry."
      maxWidth="660px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="assign-access-form"
            disabled={saving}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            {saving ? 'Saving Assignment...' : 'Save Assignment'}
          </button>
        </>
      }
    >
      <form id="assign-access-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Step 1 & Step 2 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              1. Select Employee *
            </label>
            <select
              value={userId}
              disabled={Boolean(editingAssignment)}
              onChange={(e) => setUserId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs disabled:bg-slate-50"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} · {emp.departmentName} ({emp.systemRole})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              2. Select Client *
            </label>
            <select
              value={clientId}
              disabled={Boolean(editingAssignment)}
              onChange={(e) => {
                setClientId(e.target.value);
                setSelectedFolderIds([]);
              }}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs disabled:bg-slate-50"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Step 3: Select Folders */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="font-semibold text-slate-700">
              3. Select Folder(s) ({selectedFolderIds.length} selected) *
            </label>
            {!editingAssignment && clientFolders.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedFolderIds(
                    selectedFolderIds.length === clientFolders.length
                      ? []
                      : clientFolders.map((f) => f.id)
                  )
                }
                className="text-[11px] font-medium text-[#635BDB] hover:underline"
              >
                {selectedFolderIds.length === clientFolders.length ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>
          <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {clientFolders.length === 0 ? (
              <p className="p-4 text-center text-slate-400">
                No active folders found for this client.
              </p>
            ) : (
              clientFolders.map((folder) => {
                const checked = selectedFolderIds.includes(folder.id);
                return (
                  <label
                    key={folder.id}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50',
                      checked && 'bg-indigo-50/50'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        disabled={Boolean(editingAssignment)}
                        checked={checked}
                        onChange={() => toggleFolder(folder.id)}
                        className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
                      />
                      <span className="truncate font-mono text-[11px] text-slate-800">
                        {folder.path}
                      </span>
                    </div>
                    {folder.isSensitive && (
                      <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                        <Lock className="h-2.5 w-2.5" /> Sensitive
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* Step 4: Permissions */}
        <div>
          <label className="mb-1.5 block font-semibold text-slate-700">
            4. Configure Permission Capabilities (Independent)
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CAP_KEYS.map((cap) => (
              <label
                key={cap.field}
                className={cn(
                  'flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 transition-colors',
                  capabilities[cap.field]
                    ? 'border-[#635BDB]/50 bg-indigo-50/50'
                    : 'border-slate-200 bg-white'
                )}
              >
                <input
                  type="checkbox"
                  checked={capabilities[cap.field]}
                  onChange={(e) =>
                    setCapabilities((prev) => ({
                      ...prev,
                      [cap.field]: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                />
                <div>
                  <div className="font-mono text-[11px] font-semibold text-slate-900">
                    {cap.label}
                  </div>
                  <div className="text-[10px] text-slate-500">{cap.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Step 5: Inheritance & Expiry */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="h-3.5 w-3.5 text-[#635BDB]" />
              5. Inheritance &amp; Override
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={inheritChildren}
                onChange={(e) => setInheritChildren(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
              />
              <span>Inherit permissions to subfolders</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={isOverride}
                onChange={(e) => setIsOverride(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
              />
              <span>Mark as explicit child-folder override</span>
            </label>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-slate-800">Access Duration</div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExpiryMode('PERMANENT')}
                className={cn(
                  'flex-1 rounded-lg border py-1.5 text-[11px] font-medium',
                  expiryMode === 'PERMANENT'
                    ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                    : 'border-slate-200 bg-white text-slate-600'
                )}
              >
                Permanent
              </button>
              <button
                type="button"
                onClick={() => setExpiryMode('TEMPORARY')}
                className={cn(
                  'flex-1 rounded-lg border py-1.5 text-[11px] font-medium',
                  expiryMode === 'TEMPORARY'
                    ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                    : 'border-slate-200 bg-white text-slate-600'
                )}
              >
                Expiry Date
              </button>
            </div>
            {expiryMode === 'TEMPORARY' && (
              <input
                type="datetime-local"
                required
                value={expiryLocal}
                onChange={(e) => setExpiryLocal(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              />
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
