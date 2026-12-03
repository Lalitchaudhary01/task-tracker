'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Clock,
  Download,
  FolderOpen,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { SearchInput } from '@/components/common/SearchInput';
import { usePermissionMatrix } from '../hooks';
import type {
  DrivePermissionStatus,
  MatrixPermissionCapabilityKey,
  PermissionMatrixEntryDTO,
} from '../types';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { DriveSectionHeader } from './DriveSectionHeader';
import { MatrixViewSwitcher } from './MatrixViewSwitcher';
import { PermissionMatrixTable } from './PermissionMatrixTable';

const PermissionDetailsDrawer = dynamic(
  () => import('./PermissionDetailsDrawer').then((m) => m.PermissionDetailsDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

export function PermissionMatrixClient() {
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
    details,
    detailsLoading,
    openDetails,
    closeDetails,
    saveEntryCapabilities,
    revokeEntry,
    exporting,
    exportCsv,
  } = usePermissionMatrix('employee');

  const [pendingRevokeEntry, setPendingRevokeEntry] =
    useState<PermissionMatrixEntryDTO | null>(null);

  const allFolders = data?.filters.folders;
  const visibleFolders = useMemo(() => {
    if (!allFolders) return [];
    if (filters.clientId === 'ALL') return allFolders;
    return allFolders.filter((f) => f.clientId === filters.clientId);
  }, [allFolders, filters.clientId]);

  const stats = data?.stats;

  const statCards = [
    {
      label: 'Total Employees',
      value: stats?.totalEmployees ?? 0,
      icon: Users,
      tone: 'text-indigo-600 bg-indigo-50',
    },
    {
      label: 'Total Client Folders',
      value: stats?.totalClientFolders ?? 0,
      icon: FolderOpen,
      tone: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Active Permissions',
      value: stats?.activePermissions ?? 0,
      icon: KeyRound,
      tone: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Employees With Access',
      value: stats?.employeesWithAccess ?? 0,
      icon: ShieldCheck,
      tone: 'text-violet-600 bg-violet-50',
    },
    {
      label: 'Expiring Soon (7d)',
      value: stats?.expiringPermissions ?? 0,
      icon: Clock,
      tone: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Sensitive Folders',
      value: stats?.restrictedFolders ?? 0,
      icon: Lock,
      tone: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="space-y-5">
      <DriveSectionHeader
        title="Permission Matrix"
        subtitle="Audit, inspect, filter, and govern effective employee capabilities across every client folder hierarchy."
        integration={integration}
        onRefresh={() => void refresh()}
        refreshing={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/drive-management/team"
              className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Team Access
            </Link>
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

      {/* 6 Live Summary Stats Cards */}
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

      {/* View Mode & Search/Filter Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MatrixViewSwitcher
            value={filters.viewMode}
            onChange={(mode) => updateFilter('viewMode', mode)}
          />

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-5">
          <SearchInput
            value={filters.searchEmployee}
            onChange={(val) => updateFilter('searchEmployee', val)}
            placeholder="Search employee or email..."
            ariaLabel="Search employee"
          />
          <SearchInput
            value={filters.searchClient}
            onChange={(val) => updateFilter('searchClient', val)}
            placeholder="Search client or folder..."
            ariaLabel="Search client or folder"
          />

          <FilterDropdown
            label="Department"
            value={filters.departmentId}
            onChange={(val) => updateFilter('departmentId', val)}
            options={[
              { label: 'All Departments', value: 'ALL' },
              ...(data?.filters.departments ?? []).map((d) => ({ label: d.name, value: d.id })),
            ]}
          />

          <FilterDropdown
            label="Role"
            value={filters.roleName}
            onChange={(val) => updateFilter('roleName', val)}
            options={[
              { label: 'All Roles', value: 'ALL' },
              ...(data?.filters.roles ?? []).map((r) => ({ label: r, value: r })),
            ]}
          />

          <FilterDropdown
            label="Client"
            value={filters.clientId}
            onChange={(val) => updateFilter('clientId', val)}
            options={[
              { label: 'All Clients', value: 'ALL' },
              ...(data?.filters.clients ?? []).map((c) => ({
                label: `${c.name} (${c.code})`,
                value: c.id,
              })),
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <FilterDropdown
            label="Folder"
            value={filters.folderId}
            onChange={(val) => updateFilter('folderId', val)}
            options={[
              { label: 'All Folders', value: 'ALL' },
              ...visibleFolders.map((f) => ({ label: f.path, value: f.id })),
            ]}
          />

          <FilterDropdown
            label="Permission Status"
            value={filters.status}
            onChange={(val) =>
              updateFilter('status', val as DrivePermissionStatus | 'NONE' | 'ALL')
            }
            options={[
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Expired', value: 'EXPIRED' },
              { label: 'Revoked', value: 'REVOKED' },
              { label: 'No Access (Unassigned)', value: 'NONE' },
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

          <FilterDropdown
            label="Permission Source"
            value={filters.sourceType}
            onChange={(val) =>
              updateFilter(
                'sourceType',
                val as 'DIRECT' | 'INHERITED' | 'EXPLICIT_OVERRIDE' | 'ALL'
              )
            }
            options={[
              { label: 'All Sources', value: 'ALL' },
              { label: 'Direct Grant', value: 'DIRECT' },
              { label: 'Inherited From Parent', value: 'INHERITED' },
              { label: 'Child Override', value: 'EXPLICIT_OVERRIDE' },
            ]}
          />
        </div>
      </div>

      {/* Main 13-Column Matrix Table */}
      <PermissionMatrixTable
        entries={data?.entries ?? []}
        viewMode={filters.viewMode}
        loading={loading}
        total={data?.total ?? 0}
        page={filters.page}
        pageSize={filters.pageSize}
        onPageChange={(page) => updateFilter('page', page)}
        onPageSizeChange={(size) => updateFilter('pageSize', size)}
        onInspectCapability={(entry, cap) => void openDetails(entry, cap)}
        onRevokeDirect={(entry) => setPendingRevokeEntry(entry)}
      />

      {/* Capability Inspector & Editor Drawer */}
      <PermissionDetailsDrawer
        details={details}
        loading={detailsLoading}
        onClose={closeDetails}
        onSaveCapabilities={saveEntryCapabilities}
        onRevoke={revokeEntry}
      />

      <ConfirmDialog
        open={Boolean(pendingRevokeEntry)}
        onClose={() => setPendingRevokeEntry(null)}
        variant="danger"
        title="Revoke Folder Assignment"
        description={
          pendingRevokeEntry
            ? `Revoke ${pendingRevokeEntry.userName}'s direct access on ${pendingRevokeEntry.folderPath}?`
            : 'Revoke assignment?'
        }
        confirmLabel="Revoke Access"
        onConfirm={() => {
          if (pendingRevokeEntry?.assignmentId) {
            void revokeEntry(
              pendingRevokeEntry.assignmentId,
              pendingRevokeEntry.userId,
              pendingRevokeEntry.folderId
            );
          }
        }}
      />
    </div>
  );
}
