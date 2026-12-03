'use client';

import React, { useMemo } from 'react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FolderTree,
  Lock,
  Minus,
  Trash2,
  X,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { cn, formatTimestamp } from '@/lib/utils';
import type {
  DrivePermissionCapabilities,
  MatrixPermissionCapabilityKey,
  MatrixViewMode,
  PermissionMatrixEntryDTO,
} from '../types';
import { PermissionSourceBadge, PermissionStatusBadge } from './PermissionBadges';

interface PermissionMatrixTableProps {
  entries: PermissionMatrixEntryDTO[];
  viewMode: MatrixViewMode;
  loading: boolean;
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onInspectCapability: (
    entry: PermissionMatrixEntryDTO,
    capability: MatrixPermissionCapabilityKey | null
  ) => void;
  onRevokeDirect: (entry: PermissionMatrixEntryDTO) => void;
}

const CAPABILITY_COLUMNS: Array<{
  key: keyof DrivePermissionCapabilities;
  tag: MatrixPermissionCapabilityKey;
  label: string;
}> = [
  { key: 'canView', tag: 'VIEW', label: 'View' },
  { key: 'canUpload', tag: 'UPLOAD', label: 'Upload' },
  { key: 'canEdit', tag: 'EDIT', label: 'Edit' },
  { key: 'canDownload', tag: 'DOWNLOAD', label: 'Download' },
  { key: 'canDelete', tag: 'DELETE', label: 'Delete' },
  { key: 'canShare', tag: 'SHARE', label: 'Share' },
];

function CapabilityCellButton({
  entry,
  allowed,
  tag,
  onClick,
}: {
  entry: PermissionMatrixEntryDTO;
  allowed: boolean;
  tag: MatrixPermissionCapabilityKey;
  onClick: () => void;
}) {
  const isExpiredOrRevoked = entry.status === 'EXPIRED' || entry.status === 'REVOKED';
  const isInheritedAllowed = allowed && entry.source === 'INHERITED' && !isExpiredOrRevoked;
  const isDirectAllowed = allowed && !isInheritedAllowed && !isExpiredOrRevoked;

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${tag}: ${
        isExpiredOrRevoked
          ? entry.status
          : isInheritedAllowed
            ? 'Allowed (Inherited)'
            : isDirectAllowed
              ? 'Allowed (Direct)'
              : 'Denied'
      } — Click for breakdown`}
      className={cn(
        'mx-auto flex h-7 w-7 items-center justify-center rounded-lg border transition-transform hover:scale-105 cursor-pointer',
        isDirectAllowed && 'border-emerald-200 bg-emerald-50 text-emerald-700',
        isInheritedAllowed && 'border-amber-200 bg-amber-50 text-amber-700',
        isExpiredOrRevoked && 'border-rose-200 bg-rose-50 text-rose-700',
        !allowed && !isExpiredOrRevoked && 'border-slate-200 bg-slate-50 text-slate-300'
      )}
    >
      {isDirectAllowed ? (
        <Check className="h-3.5 w-3.5" />
      ) : isInheritedAllowed ? (
        <Check className="h-3.5 w-3.5" />
      ) : isExpiredOrRevoked ? (
        <X className="h-3.5 w-3.5" />
      ) : (
        <Minus className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

export function PermissionMatrixTable({
  entries,
  viewMode,
  loading,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onInspectCapability,
  onRevokeDirect,
}: PermissionMatrixTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const groupedSections = useMemo(() => {
    if (viewMode === 'employee') {
      return [{ groupKey: 'all', title: '', subtitle: '', items: entries }];
    }

    const map = new Map<
      string,
      { groupKey: string; title: string; subtitle: string; items: PermissionMatrixEntryDTO[] }
    >();

    for (const entry of entries) {
      if (viewMode === 'client') {
        const key = entry.clientId;
        const existing = map.get(key) ?? {
          groupKey: key,
          title: `${entry.clientName} (${entry.clientCode})`,
          subtitle: 'Client folder grants',
          items: [],
        };
        existing.items.push(entry);
        map.set(key, existing);
      } else {
        const key = entry.folderId;
        const existing = map.get(key) ?? {
          groupKey: key,
          title: entry.folderPath,
          subtitle: `${entry.clientName} (${entry.clientCode})`,
          items: [],
        };
        existing.items.push(entry);
        map.set(key, existing);
      }
    }

    return Array.from(map.values());
  }, [entries, viewMode]);

  if (loading && entries.length === 0) {
    return (
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <EmptyState
          title="No matching matrix entries"
          description="Try broadening your filters or select Status = NONE to inspect unassigned pairs."
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-emerald-200 bg-emerald-50 text-emerald-700">
              <Check className="h-2.5 w-2.5" />
            </span>
            Allowed (Direct)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-amber-200 bg-amber-50 text-amber-700">
              <Check className="h-2.5 w-2.5" />
            </span>
            Inherited Permission
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-400">
              <Minus className="h-2.5 w-2.5" />
            </span>
            Denied
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700">
              <X className="h-2.5 w-2.5" />
            </span>
            Expired / Revoked
          </span>
        </div>
        <span className="font-medium text-slate-500">
          Click any indicator cell to inspect inheritance & audit details
        </span>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50/95 px-4 py-3">Employee</th>
                <th className="px-3 py-3">Department / Role</th>
                <th className="px-3 py-3">Client / Folder</th>
                {CAPABILITY_COLUMNS.map((col) => (
                  <th key={col.key} className="px-2 py-3 text-center">
                    {col.label}
                  </th>
                ))}
                <th className="px-3 py-3">Source</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Expiry</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupedSections.map((section) => (
                <React.Fragment key={section.groupKey}>
                  {viewMode !== 'employee' && section.title && (
                    <tr className="bg-indigo-50/40">
                      <td colSpan={13} className="px-4 py-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            {viewMode === 'client' ? (
                              <Building2 className="h-3.5 w-3.5 text-[#635BDB]" />
                            ) : (
                              <FolderTree className="h-3.5 w-3.5 text-[#635BDB]" />
                            )}
                            <span>{section.title}</span>
                            <span className="text-[11px] font-normal text-slate-500">
                              · {section.subtitle}
                            </span>
                          </div>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                            {section.items.length} assignment{section.items.length === 1 ? '' : 's'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}

                  {section.items.map((entry) => {
                    const isDirectActive =
                      entry.assignmentId &&
                      entry.source !== 'INHERITED' &&
                      entry.status === 'ACTIVE';

                    return (
                      <tr key={entry.rowKey} className="group hover:bg-slate-50/80">
                        <td className="sticky left-0 z-10 bg-white px-4 py-2.5 group-hover:bg-slate-50/80">
                          <button
                            type="button"
                            onClick={() => onInspectCapability(entry, null)}
                            className="text-left cursor-pointer"
                          >
                            <p className="font-semibold text-slate-900 hover:text-[#635BDB]">
                              {entry.userName}
                            </p>
                            <p className="text-[11px] text-slate-400">{entry.userEmail}</p>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <p className="font-medium">{entry.departmentName}</p>
                          <p className="text-[11px] text-slate-400">{entry.userSystemRole}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-800">{entry.clientName}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                              {entry.clientCode}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-slate-500">
                            <span>{entry.folderPath}</span>
                            {entry.isSensitiveFolder && (
                              <Lock
                                className="h-3 w-3 shrink-0 text-rose-500"
                                aria-label="Sensitive folder"
                              />
                            )}
                          </div>
                        </td>

                        {CAPABILITY_COLUMNS.map((col) => (
                          <td key={col.key} className="px-2 py-2.5 text-center">
                            <CapabilityCellButton
                              entry={entry}
                              allowed={entry.effectiveCapabilities[col.key]}
                              tag={col.tag}
                              onClick={() => onInspectCapability(entry, col.tag)}
                            />
                          </td>
                        ))}

                        <td className="px-3 py-2.5">
                          <PermissionSourceBadge source={entry.source} />
                        </td>
                        <td className="px-3 py-2.5">
                          <PermissionStatusBadge status={entry.status} />
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          {entry.expiresAt ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 text-amber-500" />
                              {formatTimestamp(entry.expiresAt)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Permanent</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onInspectCapability(entry, null)}
                              title="Inspect or edit permission"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              Details
                            </button>
                            {isDirectActive && (
                              <button
                                type="button"
                                onClick={() => onRevokeDirect(entry)}
                                title="Revoke direct grant"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Showing{' '}
              <span className="font-semibold text-slate-900">
                {Math.min((page - 1) * pageSize + 1, total)}–{Math.min(page * pageSize, total)}
              </span>{' '}
              of <span className="font-semibold text-slate-900">{total}</span> records
            </span>
            <select
              aria-label="Rows per page"
              value={String(pageSize)}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 cursor-pointer"
            >
              <option value="15">15 / page</option>
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
              <option value="100">100 / page</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="px-2 font-medium text-slate-700">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
