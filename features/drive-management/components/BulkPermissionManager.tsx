'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import {
  bulkUpdatePermissionsAction,
  previewBulkPermissionsAction,
} from '../actions';
import type {
  BulkOperationExecutionResultDTO,
  BulkOperationMode,
  BulkPermissionPreviewDTO,
  DrivePermissionCapabilities,
  PermissionMatrixFilterOptionsDTO,
} from '../types';

interface BulkPermissionManagerProps {
  open: boolean;
  onClose: () => void;
  options: PermissionMatrixFilterOptionsDTO;
  initialUserIds: string[];
  onCompleted: (summaryMessage: string) => Promise<void>;
}

const MODES: Array<{ id: BulkOperationMode; label: string; hint: string }> = [
  { id: 'SET', label: 'Assign / Set', hint: 'Creates or replaces exact folder permissions' },
  { id: 'GRANT', label: 'Add Capabilities', hint: 'Adds checked rights to existing grants' },
  { id: 'REMOVE', label: 'Remove Capabilities', hint: 'Unchecks rights without wiping others' },
  { id: 'SET_EXPIRY', label: 'Update Expiry', hint: 'Sets or clears expiry on active grants' },
  { id: 'REVOKE', label: 'Bulk Revoke', hint: 'Immediately revokes existing grants' },
];

const CAPABILITY_LIST: Array<{ key: keyof DrivePermissionCapabilities; label: string }> = [
  { key: 'canView', label: 'View' },
  { key: 'canUpload', label: 'Upload' },
  { key: 'canEdit', label: 'Edit' },
  { key: 'canDownload', label: 'Download' },
  { key: 'canDelete', label: 'Delete' },
  { key: 'canShare', label: 'Share' },
];

function summarizeCaps(caps: DrivePermissionCapabilities | null): string {
  if (!caps) return 'None';
  const labels = CAPABILITY_LIST.filter((c) => caps[c.key]).map((c) => c.label);
  return labels.length > 0 ? labels.join(', ') : 'None';
}

export function BulkPermissionManager({
  open,
  onClose,
  options,
  initialUserIds,
  onCompleted,
}: BulkPermissionManagerProps) {
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(initialUserIds);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [clientFilterId, setClientFilterId] = useState<string>('ALL');
  const [mode, setMode] = useState<BulkOperationMode>('SET');

  const [capabilities, setCapabilities] = useState<DrivePermissionCapabilities>({
    canView: true,
    canUpload: true,
    canEdit: false,
    canDownload: true,
    canDelete: false,
    canShare: false,
  });
  const [inheritChildren, setInheritChildren] = useState(true);
  const [isOverride, setIsOverride] = useState(false);
  const [expiresAtDate, setExpiresAtDate] = useState('');

  const [preview, setPreview] = useState<BulkPermissionPreviewDTO | null>(null);
  const [executionResult, setExecutionResult] =
    useState<BulkOperationExecutionResultDTO | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleFolders = useMemo(() => {
    if (clientFilterId === 'ALL') return options.folders;
    return options.folders.filter((f) => f.clientId === clientFilterId);
  }, [clientFilterId, options.folders]);

  const toggleUser = (id: string) => {
    setPreview(null);
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleFolder = (id: string) => {
    setPreview(null);
    setSelectedFolderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const buildPayload = () => ({
    mode,
    userIds: selectedUserIds,
    folderIds: selectedFolderIds,
    capabilities: mode === 'SET' || mode === 'GRANT' || mode === 'REMOVE' ? capabilities : undefined,
    inheritChildren,
    isOverride,
    expiresAt: expiresAtDate ? new Date(`${expiresAtDate}T23:59:59.000Z`).toISOString() : null,
  });

  const handlePreview = async () => {
    setError(null);
    setExecutionResult(null);
    if (selectedUserIds.length === 0 || selectedFolderIds.length === 0) {
      setError('Select at least one employee and one target folder.');
      return;
    }
    setSubmitting(true);
    const res = await previewBulkPermissionsAction(buildPayload());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPreview(res.data);
  };

  const handleExecute = async () => {
    setError(null);
    setSubmitting(true);
    const res = await bulkUpdatePermissionsAction(buildPayload());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setExecutionResult(res.data);
    setPreview(null);
    await onCompleted(
      `Bulk ${res.data.mode.toLowerCase()} completed: ${res.data.succeededCount} succeeded, ${res.data.skippedCount} skipped, ${res.data.failedCount} failed.`
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="780px"
      title="Bulk Permission Management"
      subtitle="Apply, expand, reduce, schedule expiry, or revoke folder access across multiple employees and client folders with diff verification."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {executionResult ? 'Done' : 'Cancel'}
          </button>

          {!executionResult && (
            <div className="flex items-center gap-2">
              {preview && (
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Back to Selection
                </button>
              )}

              {!preview ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePreview()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60 cursor-pointer"
                >
                  Review Change Preview
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleExecute()}
                  className={cn(
                    'inline-flex h-9 items-center rounded-[10px] px-4 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer',
                    mode === 'REVOKE'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#635BDB] hover:bg-[#5249C9]'
                  )}
                >
                  {submitting
                    ? 'Applying Updates...'
                    : `Confirm & Apply (${preview.totalPairs} pair${preview.totalPairs === 1 ? '' : 's'})`}
                </button>
              )}
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        {executionResult ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Bulk Operation Executed</p>
                <p>
                  {executionResult.succeededCount} succeeded · {executionResult.skippedCount} skipped ·{' '}
                  {executionResult.failedCount} failed (audit logged per affected pair).
                </p>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Folder</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {executionResult.results.map((item) => (
                    <tr key={`${item.userId}-${item.folderId}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.userName}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                        {item.folderPath}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            item.status === 'UPDATED' &&
                              'border-emerald-200 bg-emerald-50 text-emerald-700',
                            item.status === 'REVOKED' &&
                              'border-rose-200 bg-rose-50 text-rose-700',
                            item.status === 'SKIPPED' &&
                              'border-slate-200 bg-slate-100 text-slate-600',
                            item.status === 'FAILED' && 'border-red-300 bg-red-50 text-red-700'
                          )}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">{item.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : preview ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Employees</p>
                <p className="text-lg font-bold text-slate-900">{preview.affectedEmployeesCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Folders</p>
                <p className="text-lg font-bold text-slate-900">{preview.affectedFoldersCount}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
                <p className="text-[11px] text-emerald-700">Expanded / Modified</p>
                <p className="text-lg font-bold text-emerald-800">{preview.expandCount}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                <p className="text-[11px] text-amber-700">Reduced / Revoked</p>
                <p className="text-lg font-bold text-amber-800">{preview.reduceCount}</p>
              </div>
            </div>

            {mode === 'REVOKE' && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Confirming will immediately revoke active grants for the pairs listed below.
              </div>
            )}

            <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Folder</th>
                    <th className="px-3 py-2">Current</th>
                    <th className="px-3 py-2">After</th>
                    <th className="px-3 py-2">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.pairs.slice(0, 60).map((pair) => (
                    <tr key={`${pair.userId}-${pair.folderId}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{pair.userName}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                        {pair.folderPath}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500">
                        {summarizeCaps(pair.currentCapabilities)}
                      </td>
                      <td className="px-3 py-2 text-[11px] font-medium text-slate-800">
                        {summarizeCaps(pair.newCapabilities)}
                      </td>
                      <td className="px-3 py-2">
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {pair.changeSummary}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Operation Mode */}
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-900">1. Operation Type</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    title={m.hint}
                    className={cn(
                      'rounded-xl border px-2.5 py-2 text-left text-xs transition-all cursor-pointer',
                      mode === m.id
                        ? 'border-[#635BDB] bg-indigo-50/70 font-semibold text-[#5249C9]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Employees & Target Folders */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    2. Employees ({selectedUserIds.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedUserIds(
                        selectedUserIds.length === options.employees.length
                          ? []
                          : options.employees.map((e) => e.id)
                      )
                    }
                    className="text-[11px] font-medium text-[#635BDB] hover:underline cursor-pointer"
                  >
                    {selectedUserIds.length === options.employees.length
                      ? 'Clear all'
                      : 'Select all'}
                  </button>
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                  {options.employees.map((emp) => (
                    <label
                      key={emp.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="truncate">
                        <span className="font-medium text-slate-800">{emp.name}</span>{' '}
                        <span className="text-[11px] text-slate-400">({emp.departmentName})</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedUserIds.includes(emp.id)}
                        onChange={() => toggleUser(emp.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    3. Target Folders ({selectedFolderIds.length})
                  </span>
                  <select
                    aria-label="Filter folders by client"
                    value={clientFilterId}
                    onChange={(e) => setClientFilterId(e.target.value)}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700 cursor-pointer"
                  >
                    <option value="ALL">All Clients</option>
                    {options.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                  {visibleFolders.map((folder) => (
                    <label
                      key={folder.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="truncate font-mono text-[11px] text-slate-700">
                        {folder.path}
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedFolderIds.includes(folder.id)}
                        onChange={() => toggleFolder(folder.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Capabilities + Expiry Config */}
            {mode !== 'REVOKE' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                {mode !== 'SET_EXPIRY' && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-900">
                      Capabilities ({mode === 'REMOVE' ? 'Uncheck from existing' : 'Apply'})
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {CAPABILITY_LIST.map((cap) => (
                        <label
                          key={cap.key}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <span>{cap.label}</span>
                          <input
                            type="checkbox"
                            checked={capabilities[cap.key]}
                            disabled={mode === 'SET' && cap.key === 'canView'}
                            onChange={(e) =>
                              setCapabilities((prev) => ({
                                ...prev,
                                [cap.key]: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {mode === 'SET' && (
                    <>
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
                        Child override
                      </label>
                    </>
                  )}
                  {(mode === 'SET' || mode === 'SET_EXPIRY') && (
                    <div>
                      <input
                        type="date"
                        aria-label="Expiration date"
                        value={expiresAtDate}
                        onChange={(e) => setExpiresAtDate(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
