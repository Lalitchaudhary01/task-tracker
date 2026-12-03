'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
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
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AccessDenied } from '@/components/common/AccessDenied';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { TeamMember } from '@/types';

const UserFormModal = dynamic(
  () => import('./UserFormModal').then((m) => m.UserFormModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const UserDetailsDrawer = dynamic(
  () => import('./UserDetailsDrawer').then((m) => m.UserDetailsDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';

export function UsersClient() {
  const {
    teamMembers,
    roles,
    departments,
    permissions,
    currentMember,
    updateUser,
    deleteUser,
  } = useWorkspace();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<TeamMember | null>(null);
  const [drawerUser, setDrawerUser] = useState<TeamMember | null>(null);
  const [userToDelete, setUserToDelete] = useState<TeamMember | null>(null);

  const isAdminActor = Boolean(
    currentMember?.isAdminRole || currentMember?.systemRole === 'ADMIN'
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamMembers.filter((u) => {
      if (q) {
        const match =
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.roleTitle.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (roleFilter !== 'all' && u.roleId !== roleFilter) return false;
      if (deptFilter !== 'all' && u.departmentId !== deptFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      return true;
    });
  }, [teamMembers, search, roleFilter, deptFilter, statusFilter]);

  if (
    !permissions.canCreateUsers &&
    !permissions.canEditUsers &&
    !permissions.canManageRoles &&
    !permissions.canDeleteUsers
  ) {
    return (
      <AccessDenied
        title="User Management Restricted"
        description="You do not have administrative permissions to manage workspace user accounts."
      />
    );
  }

  const columns: ColumnDef<TeamMember>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <UserAvatar member={row} size="sm" showAvailability />
          <div className="min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDrawerUser(row);
              }}
              className="block truncate text-xs font-semibold text-slate-900 hover:text-[#635BDB] text-left"
            >
              {row.name}
            </button>
            <div className="truncate text-[11px] text-slate-500">
              {row.roleTitle}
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
        const targetIsAdmin = Boolean(row.isAdminRole || row.systemRole === 'ADMIN');
        if (permissions.canManageRoles && isAdminActor) {
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <select
                aria-label={`Change role for ${row.name}`}
                value={row.roleId}
                disabled={row.id === currentMember?.id && targetIsAdmin}
                onChange={(e) => {
                  void updateUser(row.id, { roleId: e.target.value });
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
        return <RoleBadge role={row.systemRole} />;
      },
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <div className="text-xs text-slate-700">
          <div>{row.department}</div>
          {row.managerName && (
            <div className="text-[11px] text-slate-400">
              Mgr: {row.managerName}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium',
            row.status === 'ACTIVE'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-slate-100 text-slate-600'
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              row.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'
            )}
          />
          {row.status === 'ACTIVE' ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => {
        const targetIsAdmin = Boolean(row.isAdminRole || row.systemRole === 'ADMIN');
        const protectedAdmin = targetIsAdmin && !isAdminActor;
        return (
          <div
            className="inline-flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDrawerUser(row)}
              title="View permissions & details"
              aria-label={`View permissions for ${row.name}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-[#635BDB]"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>

            {permissions.canEditUsers && !protectedAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(row);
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
                  onClick={() => {
                    void updateUser(row.id, {
                      status: row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                    });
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

            {permissions.canDeleteUsers && isAdminActor && row.id !== currentMember?.id && (
              <button
                type="button"
                onClick={() => setUserToDelete(row)}
                title="Delete user"
                aria-label={`Delete ${row.name}`}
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

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="User Management"
        subtitle="Manage employee accounts, RBAC role assignments, reporting lines, and account status."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {filteredUsers.length}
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
          onChange={setSearch}
          placeholder="Search by name or email..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Role"
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { label: 'All Roles', value: 'all' },
            ...roles.map((r) => ({ label: formatRoleLabel(r.name), value: r.id })),
          ]}
        />
        <FilterDropdown
          label="Department"
          value={deptFilter}
          onChange={setDeptFilter}
          options={[
            { label: 'All Departments', value: 'all' },
            ...departments.map((d) => ({ label: d.name, value: d.id })),
          ]}
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'All Statuses', value: 'all' },
            { label: 'Active', value: 'ACTIVE' },
            { label: 'Inactive', value: 'INACTIVE' },
          ]}
        />
      </div>

      {/* Employee Directory Table */}
      <DataTable
        data={filteredUsers}
        columns={columns}
        keyExtractor={(row) => row.id}
        onRowClick={(row) => setDrawerUser(row)}
        caption="Workspace user accounts and role assignments"
        emptyState={
          <EmptyState
            title="No users match your filters"
            description="Adjust your search query or role/department filters."
          />
        }
      />

      {formOpen && (
        <UserFormModal
          open={formOpen}
          onClose={() => {
            setFormOpen(false);
            setEditingUser(null);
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

      {userToDelete && (
        <ConfirmDialog
          open={Boolean(userToDelete)}
          onClose={() => setUserToDelete(null)}
          onConfirm={() => {
            void deleteUser(userToDelete.id);
            setUserToDelete(null);
          }}
          title={`Delete ${userToDelete.name}?`}
          description={`This permanently deletes "${userToDelete.email}" and reassigns any owned projects/tasks to you. Consider deactivating the user instead if you want to preserve history.`}
          confirmLabel="Delete User"
          variant="danger"
          noteLabel=""
        />
      )}
    </div>
  );
}

