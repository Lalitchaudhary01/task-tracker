'use client';

import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import { bulkAssignPermissionsAction } from '../actions/access.actions';
import type {
  DriveAccessEmployeeDTO,
  DriveFolderDTO,
  DrivePermissionCapabilities,
} from '../types';

interface BulkAccessModalProps {
  open: boolean;
  employees: DriveAccessEmployeeDTO[];
  folders: DriveFolderDTO[];
  onClose: () => void;
  onApplied: (pairCount: number) => void;
  onError: (msg: string) => void;
}

export function BulkAccessModal({
  open,
  employees,
  folders,
  onClose,
  onApplied,
  onError,
}: BulkAccessModalProps) {
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [capabilities, setCapabilities] = useState<DrivePermissionCapabilities>({
    canView: true,
    canUpload: false,
    canEdit: false,
    canDownload: false,
    canDelete: false,
    canShare: false,
  });
  const [inheritChildren, setInheritChildren] = useState(true);
  const [isOverride, setIsOverride] = useState(false);
  const [expiryLocal, setExpiryLocal] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const pairCount = selectedUserIds.length * selectedFolderIds.length;

  const handleConfirmApply = async () => {
    setConfirmOpen(false);
    let expiresAt: string | null = null;
    if (expiryLocal) {
      const dt = new Date(expiryLocal);
      if (Number.isNaN(dt.getTime()) || dt <= new Date()) {
        onError('Bulk expiry date must be in the future.');
        return;
      }
      expiresAt = dt.toISOString();
    }

    setSubmitting(true);
    const res = await bulkAssignPermissionsAction({
      userIds: selectedUserIds,
      folderIds: selectedFolderIds,
      capabilities,
      inheritChildren,
      isOverride,
      expiresAt,
    });
    setSubmitting(false);

    if (!res.ok) {
      onError(res.error);
      return;
    }

    onApplied(res.data.totalAssignedPairs);
    onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Bulk Folder Permission Assignment"
        subtitle="Select multiple employees and folders, review affected pairs, and apply transactionally."
        maxWidth="720px"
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
              type="button"
              disabled={pairCount === 0 || submitting}
              onClick={() => setConfirmOpen(true)}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Applying...' : `Review & Assign (${pairCount} pairs)`}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between font-semibold text-slate-700">
                <span>Employees ({selectedUserIds.length})</span>
              </div>
              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {employees.map((emp) => (
                  <label
                    key={emp.id}
                    className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedUserIds.includes(emp.id)}
                      onChange={() => toggleId(selectedUserIds, emp.id, setSelectedUserIds)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                    />
                    <span className="truncate font-medium text-slate-800">{emp.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between font-semibold text-slate-700">
                <span>Folders ({selectedFolderIds.length})</span>
              </div>
              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {folders.map((folder) => (
                  <label
                    key={folder.id}
                    className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFolderIds.includes(folder.id)}
                      onChange={() =>
                        toggleId(selectedFolderIds, folder.id, setSelectedFolderIds)
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                    />
                    <span className="truncate font-mono text-[11px] text-slate-800">
                      {folder.path}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Layers className="h-3.5 w-3.5 text-[#635BDB]" />
              Bulk Capabilities &amp; Expiry
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['canView', 'VIEW'],
                  ['canUpload', 'UPLOAD'],
                  ['canEdit', 'EDIT'],
                  ['canDownload', 'DOWNLOAD'],
                  ['canDelete', 'DELETE'],
                  ['canShare', 'SHARE'],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className={cn(
                    'flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px]',
                    capabilities[field]
                      ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                      : 'border-slate-200 bg-white text-slate-600'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={capabilities[field]}
                    onChange={(e) =>
                      setCapabilities((p) => ({ ...p, [field]: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                  />
                  {label}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={inheritChildren}
                  onChange={(e) => setInheritChildren(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
                />
                <span>Inherit to subfolders</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={isOverride}
                  onChange={(e) => setIsOverride(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
                />
                <span>Explicit override</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700">
                <span>Expiry (optional)</span>
                <input
                  type="datetime-local"
                  value={expiryLocal}
                  onChange={(e) => setExpiryLocal(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                />
              </label>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmApply()}
        title={`Confirm Bulk Assignment (${pairCount} permissions)`}
        description={`Apply selected folder capabilities to ${selectedUserIds.length} employee(s) across ${selectedFolderIds.length} folder(s)? Each pair will be logged separately in Drive Activity Logs.`}
        confirmLabel="Confirm & Apply"
        variant="primary"
      />
    </>
  );
}
