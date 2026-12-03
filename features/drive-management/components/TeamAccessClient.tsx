'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Download,
  KeyRound,
  RotateCcw,
  ShieldOff,
  SlidersHorizontal,
  UserMinus,
  Users,
} from 'lucide-react';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { SearchInput } from '@/components/common/SearchInput';
import { useTeamAccess } from '../hooks';
import type {
  MatrixPermissionCapabilityKey,
  TeamMemberAccessStatus,
} from '../types';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { AccessAnalytics } from './AccessAnalytics';
import { DriveSectionHeader } from './DriveSectionHeader';
import { TeamMemberTable } from './TeamMemberTable';

const BulkPermissionManager = dynamic(
  () => import('./BulkPermissionManager').then((m) => m.BulkPermissionManager),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const EmployeeAccessDrawer = dynamic(
  () => import('./EmployeeAccessDrawer').then((m) => m.EmployeeAccessDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

export function TeamAccessClient() {
  const {
    filters,
    updateFilter,
    resetFilters,
    data,
    integration,
    loading,
    error,
    setError,
    notice,
    setNotice,
    refresh,
    employeeDetails,
    detailsLoading,
    openEmployeeDetails,
    closeEmployeeDetails,
    revokeAllEmployeeGrants,
    exporting,
    exportCsv,
  } = useTeamAccess();

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkInitialUsers, setBulkInitialUsers] = useState<string[]>([]);

  const stats = data?.stats;
  const members = data?.members ?? [];

  const toggleUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const toggleAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedUserIds(members.map((m) => m.userId));
    } else {
      setSelectedUserIds([]);
    }
  };

  const openBulkManager = (userIds: string[]) => {
    setBulkInitialUsers(userIds);
    setBulkOpen(true);
  };

  const statCards = [
    {
      label: 'Total Team Members',
      value: stats?.totalTeamMembers ?? 0,
      icon: Users,
      tone: 'text-indigo-600 bg-indigo-50',
    },
    {
      label: 'With Drive Access',
      value: stats?.membersWithAccess ?? 0,
      icon: CheckCircle2,
      tone: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Without Access',
      value: stats?.membersWithoutAccess ?? 0,
      icon: UserMinus,
      tone: 'text-slate-600 bg-slate-100',
    },
    {
      label: 'Active Assignments',
      value: stats?.activeAssignments ?? 0,
      icon: KeyRound,
      tone: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Expiring Soon (7d)',
      value: stats?.expiringSoon ?? 0,
      icon: Clock,
      tone: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Recently Revoked (30d)',
      value: stats?.recentlyRevoked ?? 0,
      icon: ShieldOff,
      tone: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="space-y-5">
      <DriveSectionHeader
        title="Team Access"
        subtitle="Inspect employee folder coverage, client assignments, access governance insights, and execute bulk permission updates."
        integration={integration}
        onRefresh={() => void refresh()}
        refreshing={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/drive-management/permissions"
              className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Permission Matrix
            </Link>
            <button
              type="button"
              onClick={() => openBulkManager(selectedUserIds)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Bulk Manage{selectedUserIds.length > 0 ? ` (${selectedUserIds.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        }
      />

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 6 Summary Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">{card.label}</span>
                <span className={`rounded-lg p-1.5 ${card.tone}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Employee Directory</span>
            <span className="text-slate-400">·</span>
            <span>{members.length} matching members</span>
            {selectedUserIds.length > 0 && (
              <button
                type="button"
                onClick={() => openBulkManager(selectedUserIds)}
                className="ml-2 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
              >
                Bulk update {selectedUserIds.length} selected
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <SearchInput
            value={filters.search}
            onChange={(val) => updateFilter('search', val)}
            placeholder="Search employee..."
            ariaLabel="Search team member"
          />

          <FilterDropdown
            label="Department"
            value={filters.departmentId}
            onChange={(val) => updateFilter('departmentId', val)}
            options={[
              { label: 'All Departments', value: 'ALL' },
              ...(data?.filterOptions.departments ?? []).map((d) => ({
                label: d.name,
                value: d.id,
              })),
            ]}
          />

          <FilterDropdown
            label="Role"
            value={filters.roleName}
            onChange={(val) => updateFilter('roleName', val)}
            options={[
              { label: 'All Roles', value: 'ALL' },
              ...(data?.filterOptions.roles ?? []).map((r) => ({ label: r, value: r })),
            ]}
          />

          <FilterDropdown
            label="Access Status"
            value={filters.accessStatus}
            onChange={(val) =>
              updateFilter('accessStatus', val as TeamMemberAccessStatus | 'ALL')
            }
            options={[
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Active Access', value: 'ACTIVE' },
              { label: 'Expiring Soon', value: 'EXPIRING_SOON' },
              { label: 'No Access', value: 'NO_ACCESS' },
              { label: 'Revoked / Expired', value: 'REVOKED_ONLY' },
            ]}
          />

          <FilterDropdown
            label="Assigned Client"
            value={filters.clientId}
            onChange={(val) => updateFilter('clientId', val)}
            options={[
              { label: 'All Clients', value: 'ALL' },
              ...(data?.filterOptions.clients ?? []).map((c) => ({
                label: `${c.name} (${c.code})`,
                value: c.id,
              })),
            ]}
          />

          <FilterDropdown
            label="Capability"
            value={filters.permissionType}
            onChange={(val) =>
              updateFilter('permissionType', val as MatrixPermissionCapabilityKey | 'ALL')
            }
            options={[
              { label: 'All Capabilities', value: 'ALL' },
              { label: 'View', value: 'VIEW' },
              { label: 'Upload', value: 'UPLOAD' },
              { label: 'Edit', value: 'EDIT' },
              { label: 'Download', value: 'DOWNLOAD' },
              { label: 'Delete', value: 'DELETE' },
              { label: 'Share', value: 'SHARE' },
            ]}
          />
        </div>
      </div>

      {/* Team Directory Table */}
      <TeamMemberTable
        members={members}
        loading={loading}
        selectedUserIds={selectedUserIds}
        onToggleUser={toggleUser}
        onToggleAllVisible={toggleAllVisible}
        onViewEmployee={(userId) => void openEmployeeDetails(userId)}
        onOpenBulkForUsers={(ids) => openBulkManager(ids)}
      />

      {/* Analytics Section */}
      {data?.analytics && (
        <AccessAnalytics
          analytics={data.analytics}
          onSelectEmployee={(userId) => void openEmployeeDetails(userId)}
          onFilterExpiringSoon={() => updateFilter('accessStatus', 'EXPIRING_SOON')}
          onFilterUnassigned={() => updateFilter('accessStatus', 'NO_ACCESS')}
        />
      )}

      {/* Employee Access Details Drawer */}
      <EmployeeAccessDrawer
        details={employeeDetails}
        loading={detailsLoading}
        onClose={closeEmployeeDetails}
        onAssignOrEdit={(userId) => {
          closeEmployeeDetails();
          openBulkManager([userId]);
        }}
        onRevokeAllActive={revokeAllEmployeeGrants}
      />

      {/* Bulk Permission Manager Modal */}
      {bulkOpen && data?.filterOptions && (
        <BulkPermissionManager
          open={bulkOpen}
          onClose={() => setBulkOpen(false)}
          options={data.filterOptions}
          initialUserIds={bulkInitialUsers}
          onCompleted={async (summaryMessage) => {
            setNotice(summaryMessage);
            setSelectedUserIds([]);
            await refresh();
          }}
        />
      )}
    </div>
  );
}
