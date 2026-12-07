'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Edit3,
  Eye,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { AccessDenied } from '@/components/common/AccessDenied';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import {
  getUserLifecycleDependenciesAction,
  listUsersDirectoryAction,
} from '@/features/team/actions/team.actions';
import type {
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
} from '@/features/hr/types';
import type { EmploymentType, TeamMember } from '@/types';
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';

const UserFormModal = dynamic(
  () => import('./UserFormModal').then((m) => m.UserFormModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const UserDetailsDrawer = dynamic(
  () => import('./UserDetailsDrawer').then((m) => m.UserDetailsDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

function mapEmployeeToTeamMember(
  row: HrEmployeeDTO,
  fallbackMember?: TeamMember
): TeamMember {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    email: row.email,
    loginRole: fallbackMember?.loginRole ?? 'IT',
    roleTitle: row.roleTitle,
    systemRole: row.roleName,
    roleId: row.roleId,
    isAdminRole: row.roleName === 'ADMIN',
    department: row.departmentName,
    departmentId: row.departmentId,
    teamId: row.teamId,
    teamName: row.teamName,
    managerId: row.managerId,
    managerName: row.managerName,
    teamLeadId: row.teamLeadId,
    teamLeadName: row.teamLeadName,
    employeeCode: row.employeeCode,
    employmentType: row.employmentType,
    phone: row.phone,
    onboardingStatus: row.onboardingStatus,
    offboardedAt: row.offboardedAt,
    deletedAt: row.deletedAt,
    tokenVersion: row.tokenVersion,
    status: row.status,
    availability: (row.availability as TeamMember['availability']) || 'Available',
    avatarColor: row.avatarColor,
    initials: row.initials,
    location: row.location,
    joinedDate: row.joinedDate,
    bio: row.bio,
    permissions: fallbackMember?.permissions,
  };
}

export function UsersClient() {
  const {
    teamMembers,
    roles,
    departments,
    teams,
    permissions,
    currentMember,
    updateUser,
    deleteUser,
    refreshWorkspace,
  } = useWorkspace();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [employmentFilter, setEmploymentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED'
  >('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<HrEmployeeDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<TeamMember | null>(null);
  const [drawerUser, setDrawerUser] = useState<TeamMember | null>(null);

  const [userToDelete, setUserToDelete] = useState<HrEmployeeDTO | null>(null);
  const [userToDeactivate, setUserToDeactivate] = useState<HrEmployeeDTO | null>(
    null
  );
  const [depSummary, setDepSummary] =
    useState<HrEmployeeDependencySummaryDTO | null>(null);
  const [depLoading, setDepLoading] = useState(false);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [acknowledgeOutstanding, setAcknowledgeOutstanding] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const isAdminActor = Boolean(
    currentMember?.isAdminRole || currentMember?.systemRole === 'ADMIN'
  );

  const canAccessPage =
    permissions.canCreateUsers ||
    permissions.canEditUsers ||
    permissions.canManageRoles ||
    permissions.canDeleteUsers;

  const loadDirectory = useCallback(async () => {
    if (!canAccessPage) return;
    setLoading(true);
    const res = await listUsersDirectoryAction({
      search,
      departmentId: deptFilter === 'all' ? 'ALL' : deptFilter,
      teamId: teamFilter === 'all' ? 'ALL' : teamFilter,
      roleId: roleFilter === 'all' ? 'ALL' : roleFilter,
      employmentType:
        employmentFilter === 'all'
          ? 'ALL'
          : (employmentFilter as EmploymentType),
      status: statusFilter,
      page,
      pageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRows(res.data.items);
      setTotal(res.data.total);
    }
  }, [
    canAccessPage,
    search,
    deptFilter,
    teamFilter,
    roleFilter,
    employmentFilter,
    statusFilter,
    page,
    pageSize,
  ]);

  useEffect(() => {
    if (!canAccessPage) return;
    let active = true;
    void listUsersDirectoryAction({
      search,
      departmentId: deptFilter === 'all' ? 'ALL' : deptFilter,
      teamId: teamFilter === 'all' ? 'ALL' : teamFilter,
      roleId: roleFilter === 'all' ? 'ALL' : roleFilter,
      employmentType:
        employmentFilter === 'all'
          ? 'ALL'
          : (employmentFilter as EmploymentType),
      status: statusFilter,
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setRows(res.data.items);
        setTotal(res.data.total);
      }
    });
    return () => {
      active = false;
    };
  }, [
    canAccessPage,
    search,
    deptFilter,
    teamFilter,
    roleFilter,
    employmentFilter,
    statusFilter,
    page,
    pageSize,
  ]);

  useEffect(() => {
    const target = userToDelete ?? userToDeactivate;
    if (!target) return;
    let active = true;
    void getUserLifecycleDependenciesAction(target.id).then((res) => {
      if (!active) return;
      setDepLoading(false);
      if (res.ok) {
        setDepSummary(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [userToDelete, userToDeactivate]);

  if (!canAccessPage) {
    return (
      <AccessDenied
        title="User Management Restricted"
        description="You do not have administrative permissions to manage workspace user accounts."
      />
    );
  }

  const activeSuccessorCandidates = teamMembers.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      !m.deletedAt &&
      m.id !== userToDelete?.id &&
      m.id !== userToDeactivate?.id
  );

  const resolveMember = (row: HrEmployeeDTO) =>
    mapEmployeeToTeamMember(
      row,
      teamMembers.find((m) => m.id === row.id)
    );

  const handleConfirmDeactivate = async () => {
    if (!userToDeactivate) return;
    setLifecycleBusy(true);
    const updated = await updateUser(userToDeactivate.id, { status: 'INACTIVE' });
    setLifecycleBusy(false);
    if (updated) {
      setUserToDeactivate(null);
      await loadDirectory();
    }
  };

  const handleConfirmSoftDelete = async () => {
    if (!userToDelete) return;
    setLifecycleBusy(true);
    const ok = await deleteUser(userToDelete.id, {
      reassignToUserId: reassignTargetId || null,
      acknowledgeOutstanding,
    });
    setLifecycleBusy(false);
    if (ok) {
      setUserToDelete(null);
      await refreshWorkspace();
      await loadDirectory();
    }
  };

  const columns: ColumnDef<HrEmployeeDTO>[] = [
    {
      key: 'name',
      header: 'Employee',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[200px]">
          <UserAvatar member={resolveMember(row)} size="sm" showAvailability />
          <div className="min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDrawerUser(resolveMember(row));
              }}
              className="block truncate text-xs font-semibold text-slate-900 hover:text-[#635BDB] text-left"
            >
              {row.name}
            </button>
            <div className="truncate text-[11px] text-slate-500">
              {row.roleTitle}
              {row.employeeCode ? ` · ${row.employeeCode}` : ''}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      render: (row) => (
        <span className="text-xs text-slate-600">{row.email}</span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => {
        const targetIsAdmin = row.roleName === 'ADMIN';
        if (permissions.canManageRoles && isAdminActor && !row.deletedAt) {
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <select
                aria-label={`Change role for ${row.name}`}
                value={row.roleId}
                disabled={row.id === currentMember?.id && targetIsAdmin}
                onChange={async (e) => {
                  const res = await updateUser(row.id, { roleId: e.target.value });
                  if (res) await loadDirectory();
                }}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatRoleLabel(r.name)}
                  </option>
                ))}
              </select>
            </div>
          );
        }
        return <RoleBadge role={row.roleName} />;
      },
    },
    {
      key: 'department',
      header: 'Department & Team',
      render: (row) => (
        <div className="text-xs text-slate-700">
          <div>{row.departmentName}</div>
          <div className="text-[11px] text-slate-400">
            {row.teamName ? row.teamName : 'No team'}
            {row.managerName ? ` · Mgr: ${row.managerName}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const isDeleted = Boolean(row.deletedAt);
        return (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium',
              isDeleted
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : row.status === 'ACTIVE'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                isDeleted
                  ? 'bg-rose-500'
                  : row.status === 'ACTIVE'
                    ? 'bg-emerald-500'
                    : 'bg-slate-400'
              )}
            />
            {isDeleted ? 'Soft-Deleted' : row.status === 'ACTIVE' ? 'Active' : 'Inactive'}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => {
        const targetIsAdmin = row.roleName === 'ADMIN';
        const protectedAdmin = targetIsAdmin && !isAdminActor;
        const isDeleted = Boolean(row.deletedAt);
        return (
          <div
            className="inline-flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDrawerUser(resolveMember(row))}
              title="View permissions & details"
              aria-label={`View permissions for ${row.name}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-[#635BDB]"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>

            {permissions.canEditUsers && !protectedAdmin && !isDeleted && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(resolveMember(row));
                    setFormOpen(true);
                  }}
                  title="Edit user"
                  aria-label={`Edit ${row.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={row.id === currentMember?.id}
                  onClick={async () => {
                    if (row.status === 'ACTIVE') {
                      setDepSummary(null);
                      setReassignTargetId('');
                      setAcknowledgeOutstanding(false);
                      setDepLoading(true);
                      setUserToDeactivate(row);
                    } else {
                      const updated = await updateUser(row.id, { status: 'ACTIVE' });
                      if (updated) await loadDirectory();
                    }
                  }}
                  title={
                    row.status === 'ACTIVE' ? 'Deactivate user' : 'Activate user'
                  }
                  aria-label={
                    row.status === 'ACTIVE'
                      ? `Deactivate ${row.name}`
                      : `Activate ${row.name}`
                  }
                  className={cn(
                    'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white transition-colors disabled:opacity-40',
                    row.status === 'ACTIVE'
                      ? 'text-amber-600 hover:bg-amber-50'
                      : 'text-emerald-600 hover:bg-emerald-50'
                  )}
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {permissions.canDeleteUsers &&
              isAdminActor &&
              row.id !== currentMember?.id &&
              !isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setDepSummary(null);
                    setReassignTargetId('');
                    setAcknowledgeOutstanding(false);
                    setDepLoading(true);
                    setUserToDelete(row);
                  }}
                  title="Soft-delete user"
                  aria-label={`Soft-delete ${row.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}

            {protectedAdmin && (
              <span
                title="Protected ADMIN account"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-500"
              >
                <ShieldAlert className="h-3 w-3" />
                Protected
              </span>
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
        title="User Management"
        subtitle="Manage employee accounts, RBAC role assignments, reporting lines, and lifecycle safety."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {total}
          </span>
        }
        actions={
          permissions.canCreateUsers ? (
            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setFormOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create User
            </button>
          ) : undefined
        }
      />

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search name, email, or employee code..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Role"
          value={roleFilter}
          onChange={(val) => {
            setRoleFilter(val);
            setPage(1);
          }}
          options={[
            { label: 'All Roles', value: 'all' },
            ...roles.map((r) => ({ label: formatRoleLabel(r.name), value: r.id })),
          ]}
        />
        <FilterDropdown
          label="Department"
          value={deptFilter}
          onChange={(val) => {
            setDeptFilter(val);
            setTeamFilter('all');
            setPage(1);
          }}
          options={[
            { label: 'All Departments', value: 'all' },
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
            { label: 'All Teams', value: 'all' },
            ...teams
              .filter((t) => deptFilter === 'all' || t.departmentId === deptFilter)
              .map((t) => ({ label: t.name, value: t.id })),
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
            { label: 'All Types', value: 'all' },
            { label: 'Full-Time', value: 'FULL_TIME' },
            { label: 'Part-Time', value: 'PART_TIME' },
            { label: 'Contract', value: 'CONTRACT' },
            { label: 'Intern', value: 'INTERN' },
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

      {/* Employee Directory Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading employee directory...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => setDrawerUser(resolveMember(row))}
            caption="Workspace user accounts and role assignments"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No users match your filters"
                  description="Adjust your search query or role/department/status filters."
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
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      {formOpen && (
        <UserFormModal
          open={formOpen}
          onClose={() => {
            setFormOpen(false);
            setEditingUser(null);
            void loadDirectory();
          }}
          editingUser={editingUser}
        />
      )}

      {drawerUser && (
        <UserDetailsDrawer
          user={teamMembers.find((m) => m.id === drawerUser.id) ?? drawerUser}
          onClose={() => setDrawerUser(null)}
          onEdit={(u) => {
            setEditingUser(u);
            setFormOpen(true);
          }}
        />
      )}

      {/* Deactivate Confirmation & Dependency Warning */}
      <Modal
        open={Boolean(userToDeactivate)}
        onClose={() => setUserToDeactivate(null)}
        title={`Deactivate ${userToDeactivate?.name ?? 'User'}?`}
        subtitle="Deactivation immediately blocks sign-in and revokes all active authentication sessions while preserving task and project history."
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUserToDeactivate(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={lifecycleBusy}
              onClick={() => void handleConfirmDeactivate()}
              className="h-9 rounded-[10px] bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {lifecycleBusy ? 'Deactivating...' : 'Confirm Deactivation'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-600">
          {depLoading ? (
            <p className="text-slate-500">Checking outstanding assignments and module access...</p>
          ) : depSummary ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5 text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Outstanding Assignments &amp; Access
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                <li>Owned projects: {depSummary.ownedProjectCount}</li>
                <li>Open assigned tasks: {depSummary.openAssignedTaskCount}</li>
                <li>Led teams / headed departments: {depSummary.ledTeamCount} / {depSummary.headedDepartmentCount}</li>
                <li>Active Finance access: {depSummary.activeFinanceAccess ? 'Yes' : 'No'}</li>
                <li>Active Drive permissions / Vault memberships: {depSummary.activeDrivePermissionCount} / {depSummary.activeVaultMembershipCount}</li>
              </ul>
              <p className="pt-1 text-[11px] text-amber-800">
                Existing projects, tasks, Finance, Drive, and audit records stay intact. Use the HR Workspace for formal reassignment if needed.
              </p>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* Safe Soft-Delete & Optional Reassignment Modal */}
      <Modal
        open={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        title={`Soft-Delete ${userToDelete?.name ?? 'User'}?`}
        subtitle="Soft deletion preserves all historical tasks, projects, Finance, Drive, and AuditLog records while revoking login and active sessions."
        maxWidth="540px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUserToDelete(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                lifecycleBusy ||
                (hasOutstandingWork && !reassignTargetId && !acknowledgeOutstanding)
              }
              onClick={() => void handleConfirmSoftDelete()}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {lifecycleBusy ? 'Processing...' : 'Confirm Soft Delete'}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs text-slate-600">
          {depLoading ? (
            <p className="text-slate-500">Checking dependencies...</p>
          ) : depSummary ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
              <div className="font-semibold text-slate-800">
                Account Dependency Impact
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div>Owned projects: <strong>{depSummary.ownedProjectCount}</strong></div>
                <div>Open tasks: <strong>{depSummary.openAssignedTaskCount}</strong></div>
                <div>Completed tasks (preserved): <strong>{depSummary.completedTaskCount}</strong></div>
                <div>Drive / Vault / Finance grants: <strong>{depSummary.activeDrivePermissionCount + depSummary.activeVaultMembershipCount + (depSummary.activeFinanceAccess ? 1 : 0)}</strong></div>
              </div>
            </div>
          ) : null}

          {hasOutstandingWork && (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
              <div className="font-semibold text-rose-900">
                Reassign Owned Projects &amp; Open Tasks (Recommended)
              </div>
              <select
                value={reassignTargetId}
                onChange={(e) => setReassignTargetId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value="">Do not reassign right now</option>
                {activeSuccessorCandidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} ({candidate.department} · {candidate.roleTitle})
                  </option>
                ))}
              </select>

              {!reassignTargetId && (
                <label className="flex items-start gap-2 text-[11px] text-rose-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acknowledgeOutstanding}
                    onChange={(e) => setAcknowledgeOutstanding(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-rose-300 text-rose-600"
                  />
                  <span>
                    I confirm soft-deleting without reassignment while leaving existing projects and tasks preserved as historical records.
                  </span>
                </label>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
