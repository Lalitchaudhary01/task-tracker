'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Building2,
  FolderOpen,
  Lock,
  ShieldOff,
  SlidersHorizontal,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatTimestamp } from '@/lib/utils';
import type { EmployeeAccessDetailsDTO } from '../types';
import {
  CapabilityBadges,
  PermissionSourceBadge,
  PermissionStatusBadge,
} from './PermissionBadges';

interface EmployeeAccessDrawerProps {
  details: EmployeeAccessDetailsDTO | null;
  loading: boolean;
  onClose: () => void;
  onAssignOrEdit: (userId: string) => void;
  onRevokeAllActive: (assignmentIds: string[], userId: string) => Promise<void>;
}

export function EmployeeAccessDrawer({
  details,
  loading,
  onClose,
  onAssignOrEdit,
  onRevokeAllActive,
}: EmployeeAccessDrawerProps) {
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const activeDirectIds = details
    ? details.folderAccess
        .filter(
          (fa) =>
            fa.assignmentId &&
            fa.effective.status === 'ACTIVE' &&
            fa.effective.source !== 'INHERITED'
        )
        .map((fa) => fa.assignmentId!)
    : [];

  return (
    <>
      <Modal
        open={Boolean(details) || loading}
        onClose={onClose}
        variant="drawer"
        maxWidth="620px"
        title={details ? `${details.profile.name} · Access Profile` : 'Employee Access Profile'}
        subtitle={
          details
            ? `${details.profile.departmentName} · ${details.profile.roleTitle}`
            : 'Loading assigned clients, folder hierarchy, and recent activity...'
        }
        footer={
          details ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              {activeDirectIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setConfirmRevokeAll(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Revoke All ({activeDirectIds.length})
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">No active direct folder grants</span>
              )}

              <div className="flex items-center gap-2">
                <Link
                  href="/admin/drive-management/permissions"
                  className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  View Full Matrix
                </Link>
                <button
                  type="button"
                  onClick={() => onAssignOrEdit(details.profile.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Assign / Edit Folder Access
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {loading && !details ? (
          <div className="space-y-3 py-4">
            <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : details ? (
          <div className="space-y-5">
            {/* Employee Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center gap-3">
                <UserAvatar
                  member={{
                    name: details.profile.name,
                    initials: details.profile.initials,
                    avatarColor: details.profile.avatarColor,
                    availability: 'Available',
                  }}
                  size="lg"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900">{details.profile.name}</p>
                  <p className="text-xs text-slate-500">{details.profile.email}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <RoleBadge role={details.profile.systemRole} />
                    <span className="text-[11px] font-medium text-slate-600">
                      {details.profile.departmentName}
                    </span>
                  </div>
                </div>
              </div>
              <span
                className={
                  details.profile.status === 'ACTIVE'
                    ? 'rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700'
                    : 'rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500'
                }
              >
                {details.profile.status}
              </span>
            </div>

            {/* Assigned Clients */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Building2 className="h-3.5 w-3.5 text-[#635BDB]" />
                Assigned Clients ({details.assignedClients.length})
              </div>
              {details.assignedClients.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
                  Not currently assigned to any client folders.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {details.assignedClients.map((client) => (
                    <div
                      key={client.clientId}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{client.clientName}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {client.clientCode}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {client.foldersCount} accessible folder{client.foldersCount === 1 ? '' : 's'} ·{' '}
                        {client.permissionsCount} direct grant{client.permissionsCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Folder Access List */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <FolderOpen className="h-3.5 w-3.5 text-[#635BDB]" />
                Folder Access Breakdown ({details.folderAccess.length})
              </div>
              {details.folderAccess.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
                  No direct or inherited folder assignments on record.
                </p>
              ) : (
                <div className="space-y-2">
                  {details.folderAccess.map((item) => (
                    <div
                      key={item.folderId}
                      className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{item.clientName}</span>
                            {item.isSensitive && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                                <Lock className="h-2.5 w-2.5" />
                                Sensitive
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                            {item.folderPath}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <PermissionSourceBadge source={item.effective.source} />
                          <PermissionStatusBadge status={item.effective.status} />
                        </div>
                      </div>

                      <CapabilityBadges capabilities={item.effective} />

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                        <span>
                          {item.expiresAt ? `Expires ${formatTimestamp(item.expiresAt)}` : 'No expiry'}
                        </span>
                        <span>
                          {item.lastAccessedAt
                            ? `Last accessed ${formatTimestamp(item.lastAccessedAt)}`
                            : 'Never accessed'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Access Activity */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Activity className="h-3.5 w-3.5 text-[#635BDB]" />
                Recent Access Activity ({details.recentActivity.length})
              </div>
              {details.recentActivity.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
                  No Drive activity events recorded for this employee yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {details.recentActivity.slice(0, 10).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">
                          {log.action.replaceAll('_', ' ')}
                        </p>
                        <p className="truncate text-slate-500">
                          {log.targetLabel}
                          {log.clientName ? ` · ${log.clientName}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-slate-400">{formatTimestamp(log.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmRevokeAll}
        onClose={() => setConfirmRevokeAll(false)}
        variant="danger"
        title="Revoke All Active Folder Assignments"
        description={
          details
            ? `Revoke all ${activeDirectIds.length} active folder permission(s) for ${details.profile.name}? This immediately removes their folder access.`
            : 'Revoke all active folder permissions?'
        }
        confirmLabel="Revoke All Access"
        onConfirm={() => {
          if (details) {
            void onRevokeAllActive(activeDirectIds, details.profile.id);
          }
        }}
      />
    </>
  );
}
