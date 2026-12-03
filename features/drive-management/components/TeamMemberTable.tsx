'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, Eye, FolderKey, Lock, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { cn, formatTimestamp } from '@/lib/utils';
import type { TeamAccessMemberRowDTO, TeamMemberAccessStatus } from '../types';

interface TeamMemberTableProps {
  members: TeamAccessMemberRowDTO[];
  loading: boolean;
  selectedUserIds: string[];
  onToggleUser: (userId: string) => void;
  onToggleAllVisible: (checked: boolean) => void;
  onViewEmployee: (userId: string) => void;
  onOpenBulkForUsers: (userIds: string[]) => void;
}

const ACCESS_STATUS_STYLE: Record<
  TeamMemberAccessStatus,
  { label: string; badgeClass: string }
> = {
  ACTIVE: {
    label: 'Active Access',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  EXPIRING_SOON: {
    label: 'Expiring Soon',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700',
  },
  NO_ACCESS: {
    label: 'No Access',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-500',
  },
  REVOKED_ONLY: {
    label: 'Revoked / Expired',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
  },
};

export function TeamMemberTable({
  members,
  loading,
  selectedUserIds,
  onToggleUser,
  onToggleAllVisible,
  onViewEmployee,
  onOpenBulkForUsers,
}: TeamMemberTableProps) {
  const selectedSet = new Set(selectedUserIds);
  const allVisibleSelected =
    members.length > 0 && members.every((m) => selectedSet.has(m.userId));

  if (loading && members.length === 0) {
    return (
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
    );
  }

  if (members.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <EmptyState
          title="No team members match these filters"
          description="Clear or relax one of the active filters to view employee folder coverage."
        />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1040px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all visible employees"
                  checked={allVisibleSelected}
                  onChange={(e) => onToggleAllVisible(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                />
              </th>
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3">Department / Role</th>
              <th className="px-3 py-3">Assigned Clients</th>
              <th className="px-3 py-3">Folders</th>
              <th className="px-3 py-3">Grants</th>
              <th className="px-3 py-3">Access Status</th>
              <th className="px-3 py-3">Last Activity</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((member) => {
              const checked = selectedSet.has(member.userId);
              const statusMeta = ACCESS_STATUS_STYLE[member.accessStatus];

              return (
                <tr
                  key={member.userId}
                  className={cn(
                    'transition-colors hover:bg-slate-50/80',
                    checked && 'bg-indigo-50/35'
                  )}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${member.name}`}
                      checked={checked}
                      onChange={() => onToggleUser(member.userId)}
                      className="h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => onViewEmployee(member.userId)}
                      className="flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <UserAvatar
                        member={{
                          name: member.name,
                          initials: member.initials,
                          avatarColor: member.avatarColor,
                          availability: 'Available',
                        }}
                        size="sm"
                      />
                      <div>
                        <p className="font-semibold text-slate-900 hover:text-[#635BDB]">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-slate-400">{member.email}</p>
                      </div>
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-1">
                      <span className="font-medium text-slate-800">{member.departmentName}</span>
                      <div className="flex items-center gap-1.5">
                        <RoleBadge role={member.systemRole} />
                        <span className="text-[11px] text-slate-400">{member.roleTitle}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {member.assignedClientsCount === 0 ? (
                      <span className="text-slate-400">None</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        {member.assignedClientNames.slice(0, 2).map((clientName) => (
                          <span
                            key={clientName}
                            className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {clientName}
                          </span>
                        ))}
                        {member.assignedClientsCount > 2 && (
                          <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#5249C9]">
                            +{member.assignedClientsCount - 2}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {member.assignedFoldersCount}
                      </span>
                      {member.hasSensitiveAccess && (
                        <span
                          title="Has access to one or more sensitive folders"
                          className="inline-flex items-center gap-0.5 rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700"
                        >
                          <Lock className="h-2.5 w-2.5" />
                          Sensitive
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {member.activePermissionsCount}
                      </span>
                      {member.expiringSoonCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                          <Clock className="h-2.5 w-2.5" />
                          {member.expiringSoonCount}
                        </span>
                      )}
                      {member.hasBroadCapabilities && (
                        <span
                          title="Elevated capabilities (Delete or Share)"
                          className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700"
                        >
                          <ShieldAlert className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                        statusMeta.badgeClass
                      )}
                    >
                      {statusMeta.label}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[11px] text-slate-500">
                    {member.lastActivityAt ? formatTimestamp(member.lastActivityAt) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onViewEmployee(member.userId)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenBulkForUsers([member.userId])}
                        title="Update permissions for this employee"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        Assign
                      </button>
                      <Link
                        href="/admin/drive-management/permissions"
                        title="Open Permission Matrix"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <FolderKey className="h-3 w-3" />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
