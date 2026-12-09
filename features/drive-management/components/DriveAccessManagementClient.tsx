'use client';

import React, { useCallback, useDeferredValue, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Ban,
  Clock,
  Edit3,
  Eye,
  History,
  Inbox,
  Layers,
  Lock,
  Plus,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { SearchInput } from '@/components/common/SearchInput';
import { formatTimestamp } from '@/lib/utils';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import {
  listAccessManagementDataAction,
  revokeFolderPermissionAction,
} from '../actions/access.actions';
import { getDriveOverviewAction } from '../actions/overview.actions';
import type {
  DriveAccessAssignmentDTO,
  DriveAccessManagementDataDTO,
  DriveIntegrationStatusDTO,
} from '../types';
import { DriveSectionHeader } from './DriveSectionHeader';
import {
  CapabilityBadges,
  PermissionSourceBadge,
  PermissionStatusBadge,
} from './PermissionBadges';

const AccessAssignmentModal = dynamic(
  () => import('./AccessAssignmentModal').then((m) => m.AccessAssignmentModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const BulkAccessModal = dynamic(
  () => import('./BulkAccessModal').then((m) => m.BulkAccessModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

export function DriveAccessManagementClient() {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState<DriveAccessManagementDataDTO | null>(null);
  const [integration, setIntegration] = useState<DriveIntegrationStatusDTO | undefined>();
  const [loading, setLoading] = useState(true);

  const [searchEmployee, setSearchEmployee] = useState('');
  const [searchClient, setSearchClient] = useState('');
  const deferredSearchEmployee = useDeferredValue(searchEmployee);
  const deferredSearchClient = useDeferredValue(searchClient);
  const [departmentId, setDepartmentId] = useState('ALL');
  const [roleName, setRoleName] = useState('ALL');
  const [status, setStatus] = useState<'ALL' | 'ACTIVE' | 'EXPIRED' | 'REVOKED'>('ALL');
  const [clientId, setClientId] = useState('ALL');
  const [folderId, setFolderId] = useState('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'employeeName' | 'expiresAt'>('recent');

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] =
    useState<DriveAccessAssignmentDTO | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [drawerEmployeeId, setDrawerEmployeeId] = useState<string | null>(null);
  const [revokingTarget, setRevokingTarget] = useState<DriveAccessAssignmentDTO | null>(null);

  const loadData = useCallback(async () => {
    const accessRes = await listAccessManagementDataAction({
      searchEmployee: deferredSearchEmployee,
      searchClient: deferredSearchClient,
      departmentId,
      roleName,
      status,
      clientId,
      folderId,
      sortBy,
    });
    setLoading(false);
    if (!accessRes.ok) {
      pushToast({ title: accessRes.error, variant: 'danger' });
      return;
    }
    setData(accessRes.data);
  }, [
    deferredSearchEmployee,
    deferredSearchClient,
    departmentId,
    roleName,
    status,
    clientId,
    folderId,
    sortBy,
    pushToast,
  ]);

  useEffect(() => {
    let active = true;
    void getDriveOverviewAction().then((overviewRes) => {
      if (active && overviewRes.ok) {
        setIntegration(overviewRes.data.integration);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const handleConfirmRevoke = async () => {
    if (!revokingTarget) return;
    const res = await revokeFolderPermissionAction({ permissionId: revokingTarget.id });
    setRevokingTarget(null);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Folder permission immediately revoked', variant: 'default' });
    void loadData();
  };

  const metrics = data?.metrics;
  const kpiCards = [
    { label: 'Total Employees', value: metrics?.totalEmployees ?? 0, icon: Users },
    { label: 'Employees With Access', value: metrics?.employeesWithAccess ?? 0, icon: UserCheck },
    {
      label: 'Active Permissions',
      value: metrics?.totalActivePermissions ?? 0,
      icon: ShieldCheck,
    },
    {
      label: 'Pending Requests',
      value: metrics?.pendingAccessAssignments ?? 0,
      icon: Inbox,
    },
    {
      label: 'Expiring (7d)',
      value: metrics?.expiringPermissions ?? 0,
      icon: Clock,
    },
    { label: 'Revoked Permissions', value: metrics?.revokedPermissions ?? 0, icon: Ban },
  ];

  const folderOptions = (data?.folders ?? []).filter(
    (f) => clientId === 'ALL' || f.clientId === clientId
  );

  const drawerAssignments = (data?.assignments ?? []).filter(
    (a) => a.userId === drawerEmployeeId
  );
  const drawerEmployee = (data?.employees ?? []).find((e) => e.id === drawerEmployeeId) ?? null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <DriveSectionHeader
        title="Access Management"
        subtitle="Configure employee-wise folder permissions, inheritance rules, child overrides, temporary expiry, and bulk grants."
        integration={integration}
        onRefresh={() => void loadData()}
        refreshing={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Layers className="h-3.5 w-3.5 text-[#635BDB]" />
              Bulk Assign
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingAssignment(null);
                setAssignModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Assign Folder Access
            </button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{card.label}</span>
                <Icon className="h-3.5 w-3.5 text-[#635BDB]" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters & Search */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchEmployee}
            onChange={setSearchEmployee}
            placeholder="Search employee..."
            className="w-full sm:w-56"
          />
          <SearchInput
            value={searchClient}
            onChange={setSearchClient}
            placeholder="Search client..."
            className="w-full sm:w-56"
          />
          <FilterDropdown
            label="Dept"
            value={departmentId}
            onChange={setDepartmentId}
            options={[
              { label: 'All Departments', value: 'ALL' },
              ...(data?.departments ?? []).map((d) => ({ label: d.name, value: d.id })),
            ]}
          />
          <FilterDropdown
            label="Role"
            value={roleName}
            onChange={setRoleName}
            options={[
              { label: 'All Roles', value: 'ALL' },
              ...(data?.roles ?? []).map((r) => ({ label: r, value: r })),
            ]}
          />
          <FilterDropdown
            label="Status"
            value={status}
            onChange={(v) => setStatus(v as 'ALL' | 'ACTIVE' | 'EXPIRED' | 'REVOKED')}
            options={[
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Expired', value: 'EXPIRED' },
              { label: 'Revoked', value: 'REVOKED' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <FilterDropdown
              label="Client"
              value={clientId}
              onChange={(val) => {
                setClientId(val);
                setFolderId('ALL');
              }}
              options={[
                { label: 'All Clients', value: 'ALL' },
                ...(data?.clients ?? []).map((c) => ({ label: c.name, value: c.id })),
              ]}
            />
            <FilterDropdown
              label="Folder"
              value={folderId}
              onChange={setFolderId}
              options={[
                { label: 'All Folders', value: 'ALL' },
                ...folderOptions.map((f) => ({ label: f.path, value: f.id })),
              ]}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'recent' | 'employeeName' | 'expiresAt')
            }
            aria-label="Sort permissions"
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
          >
            <option value="recent">Sort: Recently Assigned</option>
            <option value="employeeName">Sort: Employee Name</option>
            <option value="expiresAt">Sort: Expiry Date</option>
          </select>
        </div>
      </div>

      {/* Assignments Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading && !data ? (
          <div className="p-6 space-y-2.5">
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : !data || data.assignments.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No matching folder assignments"
              description="Assign client folders to specific employees with granular View, Upload, Edit, Download, Delete, or Share permissions."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingAssignment(null);
                    setAssignModalOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Assign Folder Access
                </button>
              }
            />
          </div>
        ) : (
          <div className="table-scroll-region">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Client / Folder</th>
                  <th className="px-3 py-3">Capabilities</th>
                  <th className="px-3 py-3">Inheritance / Status</th>
                  <th className="px-3 py-3">Assigned / Expiry</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.assignments.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setDrawerEmployeeId(row.userId)}
                        className="text-left font-semibold text-slate-900 hover:text-[#635BDB]"
                      >
                        {row.userName}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {row.departmentName} · {row.userSystemRole}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        <span>{row.clientName}</span>
                        {row.isSensitiveFolder && (
                          <Lock className="h-3 w-3 text-rose-500" />
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{row.folderPath}</div>
                    </td>
                    <td className="px-3 py-3">
                      <CapabilityBadges capabilities={row.capabilities} />
                    </td>
                    <td className="px-3 py-3 space-y-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <PermissionSourceBadge
                          source={row.isOverride ? 'EXPLICIT_OVERRIDE' : 'DIRECT'}
                        />
                        {row.inheritChildren && (
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600">
                            +Children
                          </span>
                        )}
                      </div>
                      <div>
                        <PermissionStatusBadge status={row.status} />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-600 space-y-0.5">
                      <div>By {row.assignedByName ?? 'Admin'}</div>
                      <div className="text-slate-400">
                        {row.expiresAt
                          ? `Expires ${formatTimestamp(row.expiresAt)}`
                          : 'Permanent'}
                      </div>
                      {row.lastAccessedAt && (
                        <div className="text-[10px] text-emerald-700">
                          Accessed {formatTimestamp(row.lastAccessedAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDrawerEmployeeId(row.userId)}
                          title="Employee access summary"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssignment(row);
                            setAssignModalOpen(true);
                          }}
                          title="Edit permissions"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {row.status !== 'REVOKED' && (
                          <button
                            type="button"
                            onClick={() => setRevokingTarget(row)}
                            title="Revoke access"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Permission Audit History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <History className="h-4 w-4 text-[#635BDB]" />
          Permission Audit History
        </div>
        {!data || data.recentHistory.length === 0 ? (
          <p className="text-xs text-slate-400">No permission changes recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {data.recentHistory.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9]">
                    {h.action}
                  </span>
                  <span className="font-medium text-slate-800 truncate">{h.targetLabel}</span>
                  <span className="text-[11px] text-slate-500">by {h.actorName}</span>
                </div>
                <span className="text-[10px] text-slate-400">
                  {formatTimestamp(h.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {assignModalOpen && data && (
        <AccessAssignmentModal
          key={editingAssignment?.id ?? 'new'}
          open={assignModalOpen}
          editingAssignment={editingAssignment}
          employees={data.employees}
          clients={data.clients}
          folders={data.folders}
          onClose={() => {
            setAssignModalOpen(false);
            setEditingAssignment(null);
          }}
          onAssigned={(count) => {
            pushToast({
              title: `Saved permissions for ${count} folder(s)`,
              variant: 'success',
            });
            void loadData();
          }}
          onError={(err) => pushToast({ title: err, variant: 'danger' })}
        />
      )}

      {bulkModalOpen && data && (
        <BulkAccessModal
          open={bulkModalOpen}
          employees={data.employees}
          folders={data.folders}
          onClose={() => setBulkModalOpen(false)}
          onApplied={(pairs) => {
            pushToast({
              title: `Applied ${pairs} bulk folder permission assignments`,
              variant: 'success',
            });
            void loadData();
          }}
          onError={(err) => pushToast({ title: err, variant: 'danger' })}
        />
      )}

      {/* Employee Access Details Drawer */}
      <Modal
        open={Boolean(drawerEmployeeId)}
        onClose={() => setDrawerEmployeeId(null)}
        title={drawerEmployee ? `Employee Access · ${drawerEmployee.name}` : 'Employee Access'}
        subtitle={
          drawerEmployee
            ? `${drawerEmployee.departmentName} · ${drawerEmployee.roleTitle} (${drawerEmployee.systemRole})`
            : undefined
        }
        variant="drawer"
        maxWidth="520px"
      >
        <div className="space-y-3 text-xs">
          {drawerAssignments.length === 0 ? (
            <EmptyState
              title="No matching assignments"
              description="No folder permission rows match current filters for this employee."
            />
          ) : (
            drawerAssignments.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{a.clientName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{a.folderPath}</div>
                  </div>
                  <PermissionStatusBadge status={a.status} />
                </div>
                <CapabilityBadges capabilities={a.capabilities} />
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                  <span>{a.expiresAt ? `Expires ${formatTimestamp(a.expiresAt)}` : 'Permanent'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerEmployeeId(null);
                      setEditingAssignment(a);
                      setAssignModalOpen(true);
                    }}
                    className="font-medium text-[#635BDB] hover:underline"
                  >
                    Edit Assignment
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokingTarget)}
        onClose={() => setRevokingTarget(null)}
        onConfirm={() => void handleConfirmRevoke()}
        title="Revoke folder permission?"
        description={
          revokingTarget
            ? `Immediately revoke ${revokingTarget.userName}'s access to ${revokingTarget.folderPath} (and any inherited descendant access from this grant)?`
            : 'Revoke access immediately?'
        }
        confirmLabel="Revoke Immediately"
        variant="danger"
      />
    </div>
  );
}
