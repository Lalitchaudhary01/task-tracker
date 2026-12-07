'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Edit3,
  Eye,
  KeyRound,
  Power,
  RotateCcw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import {
  activateEmployeeAction,
  deactivateEmployeeAction,
  getEmployeeDependencySummaryAction,
  listHrEmployeesAction,
  restoreEmployeeAction,
  revokeEmployeeSessionsAction,
  softDeleteEmployeeAction,
  updateEmployeeHrProfileAction,
} from '../actions/employee.actions';
import {
  EMPLOYMENT_TYPE_OPTIONS,
  ONBOARDING_STATUS_OPTIONS,
} from '../constants/navigation';
import type {
  HrAccessContextDTO,
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
} from '../types';
import type { EmploymentType, OnboardingStatus } from '@/types';

export function HrEmployeesClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const {
    departments,
    teams,
    roles,
    teamMembers,
    pushToast,
    refreshWorkspace,
  } = useWorkspace();

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [employmentFilter, setEmploymentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED'
  >('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<HrEmployeeDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [selectedEmployee, setSelectedEmployee] = useState<HrEmployeeDTO | null>(
    null
  );
  const [depSummary, setDepSummary] =
    useState<HrEmployeeDependencySummaryDTO | null>(null);
  const [depLoading, setDepLoading] = useState(false);

  // Edit HR Lifecycle Modal
  const [editing, setEditing] = useState<HrEmployeeDTO | null>(null);
  const [empCode, setEmpCode] = useState('');
  const [empType, setEmpType] = useState<EmploymentType>('FULL_TIME');
  const [phone, setPhone] = useState('');
  const [onboardingStatus, setOnboardingStatus] =
    useState<OnboardingStatus>('NOT_STARTED');
  const [roleTitle, setRoleTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [teamLeadId, setTeamLeadId] = useState('');
  const [location, setLocation] = useState('');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  // Deactivate / Soft-Delete Modal
  const [lifecycleModal, setLifecycleModal] = useState<{
    mode: 'DEACTIVATE' | 'SOFT_DELETE';
    employee: HrEmployeeDTO;
  } | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [reason, setReason] = useState('');
  const [ackOutstanding, setAckOutstanding] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    const res = await listHrEmployeesAction({
      search,
      departmentId: departmentFilter,
      teamId: teamFilter,
      roleId: roleFilter,
      employmentType:
        employmentFilter as 'ALL' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN',
      status: statusFilter,
      includeDeleted: statusFilter === 'DELETED',
      page,
      pageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRows(res.data.items);
      setTotal(res.data.total);
    } else {
      pushToast({
        title: 'Failed to load employees',
        description: res.error,
        variant: 'danger',
      });
    }
  }, [
    search,
    departmentFilter,
    teamFilter,
    roleFilter,
    employmentFilter,
    statusFilter,
    page,
    pageSize,
    pushToast,
  ]);

  useEffect(() => {
    let active = true;
    void listHrEmployeesAction({
      search,
      departmentId: departmentFilter,
      teamId: teamFilter,
      roleId: roleFilter,
      employmentType:
        employmentFilter as 'ALL' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN',
      status: statusFilter,
      includeDeleted: statusFilter === 'DELETED',
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setRows(res.data.items);
        setTotal(res.data.total);
      } else {
        pushToast({
          title: 'Failed to load employees',
          description: res.error,
          variant: 'danger',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [
    search,
    departmentFilter,
    teamFilter,
    roleFilter,
    employmentFilter,
    statusFilter,
    page,
    pageSize,
    pushToast,
  ]);

  useEffect(() => {
    const targetId = selectedEmployee?.id ?? lifecycleModal?.employee.id;
    if (!targetId) return;
    let active = true;
    void getEmployeeDependencySummaryAction(targetId).then((res) => {
      if (!active) return;
      setDepLoading(false);
      if (res.ok) setDepSummary(res.data);
    });
    return () => {
      active = false;
    };
  }, [selectedEmployee?.id, lifecycleModal?.employee.id]);

  const openEditModal = (emp: HrEmployeeDTO) => {
    setEditing(emp);
    setEmpCode(emp.employeeCode ?? '');
    setEmpType(emp.employmentType);
    setPhone(emp.phone);
    setOnboardingStatus(emp.onboardingStatus);
    setRoleTitle(emp.roleTitle);
    setDepartmentId(emp.departmentId);
    setTeamId(emp.teamId ?? '');
    setManagerId(emp.managerId ?? '');
    setTeamLeadId(emp.teamLeadId ?? '');
    setLocation(emp.location);
    setEditError('');
  };

  const handleSaveHrProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError('');
    setSaving(true);
    const res = await updateEmployeeHrProfileAction({
      userId: editing.id,
      employeeCode: empCode.trim() || null,
      employmentType: empType,
      phone: phone.trim(),
      onboardingStatus,
      roleTitle: roleTitle.trim(),
      departmentId,
      teamId: teamId || null,
      managerId: managerId || null,
      teamLeadId: teamLeadId || null,
      location: location.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setEditError(res.error);
      return;
    }
    pushToast({ title: 'Employee HR profile updated', variant: 'success' });
    setEditing(null);
    await refreshWorkspace();
    await loadEmployees();
  };

  const handleActivate = async (emp: HrEmployeeDTO) => {
    const res = await activateEmployeeAction(emp.id);
    if (!res.ok) {
      pushToast({ title: 'Activation failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: `${emp.name} activated`, variant: 'success' });
    await refreshWorkspace();
    await loadEmployees();
  };

  const handleRestore = async (emp: HrEmployeeDTO) => {
    const res = await restoreEmployeeAction({
      userId: emp.id,
      activateImmediately: false,
    });
    if (!res.ok) {
      pushToast({ title: 'Restore failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: `${emp.name} restored (Inactive)`,
      description: 'Review details and activate when ready.',
      variant: 'success',
    });
    await refreshWorkspace();
    await loadEmployees();
  };

  const handleRevokeSessions = async (emp: HrEmployeeDTO) => {
    const res = await revokeEmployeeSessionsAction(emp.id);
    if (!res.ok) {
      pushToast({ title: 'Revocation failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: 'Active sessions revoked',
      description: `Token version bumped to v${res.data.tokenVersion}.`,
      variant: 'warning',
    });
    await loadEmployees();
  };

  const handleLifecycleSubmit = async () => {
    if (!lifecycleModal) return;
    setLifecycleBusy(true);
    if (lifecycleModal.mode === 'DEACTIVATE') {
      const res = await deactivateEmployeeAction({
        userId: lifecycleModal.employee.id,
        reassignToUserId: reassignTargetId || null,
        reason: reason.trim() || undefined,
      });
      setLifecycleBusy(false);
      if (!res.ok) {
        pushToast({ title: 'Deactivation failed', description: res.error, variant: 'danger' });
        return;
      }
      pushToast({
        title: `${lifecycleModal.employee.name} deactivated`,
        description: res.data.reassigned
          ? `Reassigned ${res.data.reassigned.movedProjects} project(s) and ${res.data.reassigned.movedOpenTasks} open task(s).`
          : 'All active sessions invalidated immediately.',
        variant: 'warning',
      });
    } else {
      const res = await softDeleteEmployeeAction({
        userId: lifecycleModal.employee.id,
        reassignToUserId: reassignTargetId || null,
        acknowledgeOutstanding: ackOutstanding,
      });
      setLifecycleBusy(false);
      if (!res.ok) {
        pushToast({ title: 'Soft-delete failed', description: res.error, variant: 'danger' });
        return;
      }
      pushToast({
        title: `${lifecycleModal.employee.name} soft-deleted`,
        description: 'Historical projects, tasks, Finance, Drive, and audit records preserved.',
        variant: 'warning',
      });
    }
    setLifecycleModal(null);
    setReassignTargetId('');
    setReason('');
    setAckOutstanding(false);
    await refreshWorkspace();
    await loadEmployees();
  };

  const activeUsersForHandover = teamMembers.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      !m.deletedAt &&
      m.id !== lifecycleModal?.employee.id
  );

  const columns: ColumnDef<HrEmployeeDTO>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[200px]">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: row.avatarColor }}
          >
            {row.initials}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-900">
              {row.name}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              {row.email}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'code',
      header: 'Code / Type',
      render: (row) => (
        <div className="text-xs">
          <div className="font-mono text-[11px] font-medium text-slate-800">
            {row.employeeCode || '—'}
          </div>
          <div className="text-[11px] text-slate-400">
            {EMPLOYMENT_TYPE_OPTIONS.find((o) => o.value === row.employmentType)
              ?.label ?? row.employmentType}
          </div>
        </div>
      ),
    },
    {
      key: 'org',
      header: 'Department & Team',
      render: (row) => (
        <div className="text-xs text-slate-700">
          <div className="font-medium">{row.departmentName}</div>
          <div className="text-[11px] text-slate-400">
            {row.teamName || 'No team'}
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role / Title',
      render: (row) => (
        <div className="space-y-0.5">
          <RoleBadge role={row.roleName} />
          <div className="text-[11px] text-slate-500">{row.roleTitle}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const isDeleted = Boolean(row.deletedAt);
        return (
          <div className="space-y-0.5">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                isDeleted
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : row.status === 'ACTIVE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
              )}
            >
              {isDeleted
                ? 'Soft-Deleted'
                : row.status === 'ACTIVE'
                  ? 'Active'
                  : 'Inactive'}
            </span>
            <div className="text-[10px] text-slate-400">
              {row.projectCount} proj · {row.activeTaskCount} open tasks
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => {
        const isDeleted = Boolean(row.deletedAt);
        const targetIsAdmin = row.roleName === 'ADMIN';
        const lockedAdmin = targetIsAdmin && !context.isMainAdmin;
        return (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setDepSummary(null);
                setDepLoading(true);
                setSelectedEmployee(row);
              }}
              title="View HR profile"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-[#635BDB]"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            {context.canManageEmployees && !lockedAdmin && (
              <>
                {!isDeleted && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditModal(row)}
                      title="Edit HR fields"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevokeSessions(row)}
                      title="Revoke active sessions"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-indigo-600"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    {row.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        disabled={row.id === context.userId}
                        onClick={() => {
                          setDepSummary(null);
                          setDepLoading(true);
                          setReassignTargetId('');
                          setReason('');
                          setLifecycleModal({ mode: 'DEACTIVATE', employee: row });
                        }}
                        title="Deactivate employee"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-amber-600 hover:bg-amber-50 disabled:opacity-40"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleActivate(row)}
                        title="Activate employee"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-600 hover:bg-emerald-50"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={row.id === context.userId}
                      onClick={() => {
                        setDepSummary(null);
                        setDepLoading(true);
                        setReassignTargetId('');
                        setAckOutstanding(false);
                        setLifecycleModal({ mode: 'SOFT_DELETE', employee: row });
                      }}
                      title="Soft-delete employee"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                {isDeleted && (
                  <button
                    type="button"
                    onClick={() => void handleRestore(row)}
                    title="Restore employee"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  const hasOutstandingWork = Boolean(
    depSummary &&
      (depSummary.ownedProjectCount > 0 || depSummary.openAssignedTaskCount > 0)
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="HR Employee Directory"
        subtitle="Server-paginated employee directory with HR lifecycle metadata, session revocation, and safe reassignment."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {total}
          </span>
        }
        actions={
          <Link
            href="/dashboard/users"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Account Provisioning
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search name, email, code, or title..."
          className="w-full sm:w-64"
        />
        <FilterDropdown
          label="Department"
          value={departmentFilter}
          onChange={(val) => {
            setDepartmentFilter(val);
            setTeamFilter('ALL');
            setPage(1);
          }}
          options={[
            { label: 'All Departments', value: 'ALL' },
            ...departments.map((d) => ({ label: d.name, value: d.id })),
          ]}
        />
        <FilterDropdown
          label="Team"
          value={teamFilter}
          onChange={(val) => {
            setTeamFilter(val);
            setPage(1);
          }}
          options={[
            { label: 'All Teams', value: 'ALL' },
            ...teams
              .filter(
                (t) => departmentFilter === 'ALL' || t.departmentId === departmentFilter
              )
              .map((t) => ({ label: t.name, value: t.id })),
          ]}
        />
        <FilterDropdown
          label="Role"
          value={roleFilter}
          onChange={(val) => {
            setRoleFilter(val);
            setPage(1);
          }}
          options={[
            { label: 'All Roles', value: 'ALL' },
            ...roles.map((r) => ({ label: formatRoleLabel(r.name), value: r.id })),
          ]}
        />
        <FilterDropdown
          label="Type"
          value={employmentFilter}
          onChange={(val) => {
            setEmploymentFilter(val);
            setPage(1);
          }}
          options={[
            { label: 'All Types', value: 'ALL' },
            ...EMPLOYMENT_TYPE_OPTIONS.map((o) => ({ label: o.label, value: o.value })),
          ]}
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val as 'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED');
            setPage(1);
          }}
          options={[
            { label: 'Active & Inactive', value: 'ALL' },
            { label: 'Active', value: 'ACTIVE' },
            { label: 'Inactive', value: 'INACTIVE' },
            { label: 'Soft-Deleted', value: 'DELETED' },
          ]}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading employees...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => setSelectedEmployee(row)}
            caption="HR employee directory"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No employees match your criteria"
                  description="Adjust filters or search terms."
                />
              </div>
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          itemLabel="employees"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Employee HR Details Modal */}
      <Modal
        open={Boolean(selectedEmployee)}
        onClose={() => setSelectedEmployee(null)}
        title={selectedEmployee?.name ?? 'Employee Profile'}
        subtitle={
          selectedEmployee
            ? `${selectedEmployee.roleTitle} · ${selectedEmployee.email}`
            : undefined
        }
        maxWidth="600px"
      >
        {selectedEmployee && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <div className="text-[11px] text-slate-400">Employee Code</div>
                <div className="font-mono font-semibold text-slate-900">
                  {selectedEmployee.employeeCode || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Employment Type</div>
                <div className="font-semibold text-slate-900">
                  {EMPLOYMENT_TYPE_OPTIONS.find(
                    (o) => o.value === selectedEmployee.employmentType
                  )?.label ?? selectedEmployee.employmentType}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Department / Team</div>
                <div className="font-semibold text-slate-900">
                  {selectedEmployee.departmentName} / {selectedEmployee.teamName || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Onboarding Status</div>
                <div className="font-semibold text-slate-900">
                  {ONBOARDING_STATUS_OPTIONS.find(
                    (o) => o.value === selectedEmployee.onboardingStatus
                  )?.label ?? selectedEmployee.onboardingStatus}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Phone</div>
                <div className="font-medium text-slate-800">
                  {selectedEmployee.phone || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Joined Date</div>
                <div className="font-medium text-slate-800">
                  {selectedEmployee.joinedDate}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Session Version</div>
                <div className="font-mono font-medium text-slate-800">
                  v{selectedEmployee.tokenVersion}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Offboarded / Deleted</div>
                <div className="font-medium text-slate-800">
                  {selectedEmployee.deletedAt
                    ? selectedEmployee.deletedAt.slice(0, 10)
                    : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="font-semibold text-slate-900">
                Assignments &amp; Cross-Module Access
              </div>
              {depLoading ? (
                <div className="text-slate-400">Loading dependency summary...</div>
              ) : depSummary ? (
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                  <div>Owned projects: <strong>{depSummary.ownedProjectCount}</strong></div>
                  <div>Project memberships: <strong>{depSummary.memberProjectCount}</strong></div>
                  <div>Open tasks: <strong>{depSummary.openAssignedTaskCount}</strong></div>
                  <div>Completed tasks: <strong>{depSummary.completedTaskCount}</strong></div>
                  <div>Led teams / Dept head: <strong>{depSummary.ledTeamCount} / {depSummary.headedDepartmentCount}</strong></div>
                  <div>Finance / Drive / Vault: <strong>{depSummary.activeFinanceAccess ? 'Finance, ' : ''}{depSummary.activeDrivePermissionCount} Drive, {depSummary.activeVaultMembershipCount} Vault</strong></div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/hr/documents/${selectedEmployee.id}`}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Documents Vault
              </Link>
              {context.canViewOnboarding && (
                <Link
                  href="/hr/onboarding"
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-[#5249C9] hover:bg-indigo-100"
                >
                  Onboarding Portal
                </Link>
              )}
              {context.canViewTraining && (
                <Link
                  href="/hr/training"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  Training Records
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit HR Profile Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit HR Profile — ${editing?.name ?? ''}`}
        subtitle="Update employee lifecycle attributes, department, team, and reporting hierarchy."
        maxWidth="600px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="hr-edit-employee-form"
              disabled={saving}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save HR Details'}
            </button>
          </>
        }
      >
        <form id="hr-edit-employee-form" onSubmit={handleSaveHrProfile} className="space-y-3.5">
          {editError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {editError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Employee Code
              </label>
              <input
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="AV-EMP-001"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Employment Type
              </label>
              <select
                value={empType}
                onChange={(e) => setEmpType(e.target.value as EmploymentType)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {EMPLOYMENT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Job Title
              </label>
              <input
                type="text"
                required
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setTeamId('');
                }}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {departments
                  .filter((d) => d.isActive !== false || d.id === editing?.departmentId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Team
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">No Team</option>
                {teams
                  .filter(
                    (t) =>
                      t.departmentId === departmentId &&
                      (t.isActive !== false || t.id === editing?.teamId)
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Onboarding Status
              </label>
              <select
                value={onboardingStatus}
                onChange={(e) => setOnboardingStatus(e.target.value as OnboardingStatus)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {ONBOARDING_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reporting Manager
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">None</option>
                {teamMembers
                  .filter((m) => m.status === 'ACTIVE' && !m.deletedAt && m.id !== editing?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.roleTitle})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Team Lead
              </label>
              <select
                value={teamLeadId}
                onChange={(e) => setTeamLeadId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">None</option>
                {teamMembers
                  .filter((m) => m.status === 'ACTIVE' && !m.deletedAt && m.id !== editing?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.roleTitle})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>

      {/* Deactivate or Soft-Delete Modal */}
      <Modal
        open={Boolean(lifecycleModal)}
        onClose={() => setLifecycleModal(null)}
        title={
          lifecycleModal?.mode === 'DEACTIVATE'
            ? `Deactivate ${lifecycleModal.employee.name}`
            : `Soft-Delete ${lifecycleModal?.employee.name ?? ''}`
        }
        subtitle={
          lifecycleModal?.mode === 'DEACTIVATE'
            ? 'Prevents login and revokes active sessions immediately while keeping history intact.'
            : 'Marks account deleted while preserving projects, tasks, Finance, Drive, and audit records.'
        }
        maxWidth="540px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLifecycleModal(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                lifecycleBusy ||
                (lifecycleModal?.mode === 'SOFT_DELETE' &&
                  hasOutstandingWork &&
                  !reassignTargetId &&
                  !ackOutstanding)
              }
              onClick={() => void handleLifecycleSubmit()}
              className={cn(
                'h-9 rounded-[10px] px-4 text-xs font-medium text-white disabled:opacity-50',
                lifecycleModal?.mode === 'DEACTIVATE'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              )}
            >
              {lifecycleBusy
                ? 'Processing...'
                : lifecycleModal?.mode === 'DEACTIVATE'
                  ? 'Confirm Deactivation'
                  : 'Confirm Soft Delete'}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs text-slate-600">
          {depLoading ? (
            <p>Checking assignments and access...</p>
          ) : depSummary ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1 text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Outstanding Assignments &amp; Access Warnings
              </div>
              <div>
                Owned projects: <strong>{depSummary.ownedProjectCount}</strong> · Open tasks:{' '}
                <strong>{depSummary.openAssignedTaskCount}</strong> · Completed tasks:{' '}
                <strong>{depSummary.completedTaskCount}</strong>
              </div>
              <div>
                Finance: <strong>{depSummary.activeFinanceAccess ? 'Active' : 'None'}</strong> ·
                Drive perms: <strong>{depSummary.activeDrivePermissionCount}</strong> · Vault
                memberships: <strong>{depSummary.activeVaultMembershipCount}</strong>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <label className="block font-medium text-slate-800">
              Optional Handover Reassignment (Owned Projects &amp; Open Tasks)
            </label>
            <select
              value={reassignTargetId}
              onChange={(e) => setReassignTargetId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="">Keep current attributions without reassignment</option>
              {activeUsersForHandover.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.department} · {u.roleTitle})
                </option>
              ))}
            </select>
          </div>

          {lifecycleModal?.mode === 'DEACTIVATE' && (
            <div>
              <label className="block font-medium text-slate-800 mb-1">
                Deactivation Reason (Audit Note)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional reason logged in AuditLog"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
              />
            </div>
          )}

          {lifecycleModal?.mode === 'SOFT_DELETE' &&
            hasOutstandingWork &&
            !reassignTargetId && (
              <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-[11px] text-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ackOutstanding}
                  onChange={(e) => setAckOutstanding(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-rose-300 text-rose-600"
                />
                <span>
                  I confirm soft-deleting this account without reassigning open projects/tasks. Historical records will remain preserved.
                </span>
              </label>
            )}
        </div>
      </Modal>
    </div>
  );
}
