'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Copy,
  Edit3,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { RoleBadge } from '@/components/common/RoleBadge';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { PermissionKey, RoleDefinition } from '@/types';
import { formatRoleLabel } from '@/lib/auth-client';

const RoleFormModal = dynamic(
  () => import('./RoleFormModal').then((m) => m.RoleFormModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const ConfirmDialog = dynamic(
  () => import('@/components/common/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const RESOURCE_ORDER = [
  'users',
  'projects',
  'tasks',
  'analytics',
  'settings',
  'drive',
  'marketing',
  'hr',
] as const;

const RESOURCE_LABELS: Record<string, string> = {
  users: 'User Management',
  projects: 'Projects & Members',
  tasks: 'Tasks & Workflow',
  analytics: 'Analytics & Reports',
  settings: 'System Settings',
  drive: 'Drive Management Portal (Delegated Opt-In)',
  marketing: 'Marketing & Campaign Portal (Delegated Opt-In)',
  hr: 'HR Management (Explicit Opt-In)',
};

export function RolesClient() {
  const {
    roles,
    permissionsCatalog,
    currentMember,
    updateRole,
    deleteRole,
  } = useWorkspace();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [duplicateFrom, setDuplicateFrom] = useState<RoleDefinition | null>(
    null
  );
  const [roleToDelete, setRoleToDelete] = useState<RoleDefinition | null>(null);

  const isAdmin = Boolean(
    currentMember?.isAdminRole || currentMember?.systemRole === 'ADMIN'
  );

  const groupedCatalog = useMemo(() => {
    return RESOURCE_ORDER.map((res) => ({
      res,
      label: RESOURCE_LABELS[res] ?? res,
      perms: permissionsCatalog.filter((p) => p.resource === res),
    })).filter((g) => g.perms.length > 0);
  }, [permissionsCatalog]);

  if (!isAdmin) {
    return (
      <AccessDenied
        title="Roles & Permissions Restricted (403)"
        description="Only the workspace ADMIN can view or configure roles and the granular permission matrix."
      />
    );
  }

  const handleMatrixToggle = async (
    role: RoleDefinition,
    permKey: PermissionKey,
    isAdminOnly: boolean
  ) => {
    const isAdminRole = role.isAdmin || role.name === 'ADMIN';
    if (isAdminRole && !permKey.startsWith('hr.')) return;
    if (!isAdminRole && isAdminOnly) return;
    const currentSet = new Set(role.permissions);
    if (currentSet.has(permKey)) currentSet.delete(permKey);
    else currentSet.add(permKey);
    await updateRole(role.id, { permissions: Array.from(currentSet) });
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        title="Roles & Permissions"
        subtitle="Configure system and custom roles, user counts, and granular RBAC permissions."
        actions={
          <button
            type="button"
            onClick={() => {
              setEditingRole(null);
              setDuplicateFrom(null);
              setModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Custom Role
          </button>
        }
      />

      {/* Roles Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((role) => (
          <div
            key={role.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <RoleBadge role={role.name} size="md" />
                  {role.isSystem ? (
                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                      System
                    </span>
                  ) : (
                    <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                      Custom
                    </span>
                  )}
                </div>

                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                  <Users className="h-3 w-3 text-slate-500" />
                  {role.userCount} user{role.userCount === 1 ? '' : 's'}
                </span>
              </div>

              <p className="mt-2.5 text-xs text-slate-500 leading-relaxed">
                {role.description || 'Custom RBAC role'}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-[11px] font-medium text-slate-500">
                {role.permissions.length} permission
                {role.permissions.length === 1 ? '' : 's'}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRole(null);
                    setDuplicateFrom(role);
                    setModalOpen(true);
                  }}
                  title={`Duplicate ${role.name}`}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  <Copy className="h-3 w-3" />
                  Duplicate
                </button>

                {role.isAdmin || role.name === 'ADMIN' ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-[#5249C9]">
                    <Lock className="h-3 w-3" />
                    Locked
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDuplicateFrom(null);
                      setEditingRole(role);
                      setModalOpen(true);
                    }}
                    title={`Edit ${role.name}`}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3 w-3" />
                    Edit
                  </button>
                )}

                {!role.isSystem && (
                  <button
                    type="button"
                    onClick={() => setRoleToDelete(role)}
                    title={`Delete ${role.name}`}
                    aria-label={`Delete ${role.name}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Permission Matrix */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Granular Permission Matrix
              </h2>
              <p className="text-xs text-slate-500">
                Toggle permissions per role. ADMIN permissions are locked as highest authority; ADMIN-only permissions cannot be granted to custom or subordinate roles.
              </p>
            </div>
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Role permission matrix"
          className="table-scroll-region"
        >
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">
              RBAC permission matrix across system and custom roles
            </caption>
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 min-w-[260px]"
                >
                  Permission
                </th>
                {roles.map((role) => (
                  <th
                    key={role.id}
                    scope="col"
                    className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-600 whitespace-nowrap"
                  >
                    <div>{formatRoleLabel(role.name)}</div>
                    <div className="mt-0.5 text-[10px] font-normal text-slate-400">
                      {role.userCount} users
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupedCatalog.map(({ res, label, perms }) => (
                <React.Fragment key={res}>
                  <tr className="bg-slate-50/70">
                    <td
                      colSpan={roles.length + 1}
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
                    >
                      {label}
                    </td>
                  </tr>
                  {perms.map((perm) => (
                    <tr key={perm.key} className="hover:bg-slate-50/50">
                      <th scope="row" className="px-4 py-3 font-normal text-left">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {perm.label}
                          </span>
                          {perm.isAdminOnly && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-[#5249C9]">
                              <Lock className="h-2.5 w-2.5" />
                              ADMIN ONLY
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                          {perm.key}
                        </div>
                      </th>

                      {roles.map((role) => {
                        const isLockedAdminRole =
                          role.isAdmin || role.name === 'ADMIN';
                        const isHrPerm = perm.key.startsWith('hr.');
                        const disabled = isLockedAdminRole
                          ? !isHrPerm
                          : perm.isAdminOnly;
                        const checked =
                          (isLockedAdminRole && !isHrPerm) ||
                          role.permissions.includes(perm.key);

                        return (
                          <td key={role.id} className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${perm.label} for ${role.name}`}
                              checked={checked}
                              disabled={disabled}
                              onChange={() =>
                                void handleMatrixToggle(
                                  role,
                                  perm.key,
                                  perm.isAdminOnly
                                )
                              }
                              className="h-4 w-4 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <RoleFormModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingRole(null);
            setDuplicateFrom(null);
          }}
          editingRole={editingRole}
          duplicateFrom={duplicateFrom}
        />
      )}

      {roleToDelete && (
        <ConfirmDialog
          open={Boolean(roleToDelete)}
          onClose={() => setRoleToDelete(null)}
          onConfirm={() => {
            void deleteRole(roleToDelete.id);
            setRoleToDelete(null);
          }}
          title={`Delete custom role "${roleToDelete.name}"?`}
          description="Only custom roles with zero assigned users can be deleted."
          confirmLabel="Delete Role"
          variant="danger"
          noteLabel=""
        />
      )}
    </div>
  );
}
