'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { PermissionKey, RoleDefinition } from '@/types';
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';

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

export interface RoleFormModalProps {
  open: boolean;
  onClose: () => void;
  editingRole: RoleDefinition | null;
  duplicateFrom: RoleDefinition | null;
}

export function RoleFormModal({
  open,
  onClose,
  editingRole,
  duplicateFrom,
}: RoleFormModalProps) {
  const { permissionsCatalog, createRole, updateRole } = useWorkspace();

  const initialPermissions = useMemo(() => {
    if (editingRole) return new Set<PermissionKey>(editingRole.permissions);
    if (duplicateFrom) {
      return new Set<PermissionKey>(
        duplicateFrom.permissions.filter((k) => {
          const def = permissionsCatalog.find((p) => p.key === k);
          return !def?.isAdminOnly;
        })
      );
    }
    return new Set<PermissionKey>(['projects.view', 'tasks.view']);
  }, [editingRole, duplicateFrom, permissionsCatalog]);

  const [name, setName] = useState(
    editingRole
      ? editingRole.name
      : duplicateFrom
      ? `${formatRoleLabel(duplicateFrom.name)} Custom`
      : ''
  );
  const [description, setDescription] = useState(
    editingRole?.description ?? duplicateFrom?.description ?? ''
  );
  const [selectedPerms, setSelectedPerms] = useState<Set<PermissionKey>>(
    initialPermissions
  );
  const [permQuery, setPermQuery] = useState('');
  const deferredPermQuery = useDeferredValue(permQuery);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const groupedPermissions = useMemo(() => {
    const q = deferredPermQuery.trim().toLowerCase();
    return RESOURCE_ORDER.map((res) => ({
      res,
      label: RESOURCE_LABELS[res] ?? res,
      perms: permissionsCatalog.filter(
        (p) =>
          p.resource === res &&
          (!q ||
            p.label.toLowerCase().includes(q) ||
            p.key.toLowerCase().includes(q))
      ),
    })).filter((g) => g.perms.length > 0);
  }, [permissionsCatalog, deferredPermQuery]);

  const togglePerm = (key: PermissionKey, isAdminOnly: boolean) => {
    if (isAdminOnly) return;
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      setError('Role name is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      if (editingRole) {
        const res = await updateRole(editingRole.id, {
          ...(editingRole.isSystem ? {} : { name: name.trim() }),
          description: description.trim(),
          permissions: Array.from(selectedPerms),
        });
        if (res) onClose();
      } else {
        const res = await createRole({
          name: name.trim(),
          description: description.trim(),
          permissions: Array.from(selectedPerms),
          ...(duplicateFrom && selectedPerms.size === 0
            ? { duplicateFromRoleId: duplicateFrom.id }
            : {}),
        });
        if (res) onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingRole
          ? `Edit Role — ${formatRoleLabel(editingRole.name)}`
          : duplicateFrom
          ? `Duplicate ${formatRoleLabel(duplicateFrom.name)}`
          : 'Create Custom Role'
      }
      subtitle="Custom roles inherit strict security boundaries and cannot obtain ADMIN-only privileges."
      maxWidth="660px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="role-form"
            disabled={submitting}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            {submitting
              ? 'Saving...'
              : editingRole
              ? 'Save Role'
              : 'Create Role'}
          </button>
        </>
      }
    >
      <form id="role-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="role-name-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Role Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="role-name-input"
              type="text"
              required
              disabled={Boolean(editingRole?.isSystem)}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Project Coordinator"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="role-desc-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Description
            </label>
            <input
              id="role-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope and purpose of this role"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-800">
              Assign Permissions ({selectedPerms.size})
            </div>
            <SearchInput
              value={permQuery}
              onChange={setPermQuery}
              placeholder="Filter permissions..."
              className="w-full sm:w-56"
            />
          </div>
          {groupedPermissions.map(({ res, label, perms }) => (
            <fieldset
              key={res}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3"
            >
              <legend className="px-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {label}
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {perms.map((p) => {
                  const checked = selectedPerms.has(p.key);
                  return (
                    <label
                      key={p.key}
                      className={cn(
                        'flex items-start gap-2 rounded-lg border p-2 text-xs transition-colors',
                        p.isAdminOnly
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-60'
                          : 'cursor-pointer border-slate-200 bg-white hover:border-slate-300'
                      )}
                    >
                      <input
                        type="checkbox"
                        disabled={p.isAdminOnly}
                        checked={checked}
                        onChange={() => togglePerm(p.key, p.isAdminOnly)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900">
                          <span>{p.label}</span>
                          {p.isAdminOnly && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-slate-200 px-1 py-0.5 text-[9px] font-semibold text-slate-600">
                              <Lock className="h-2.5 w-2.5" />
                              ADMIN ONLY
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {p.key}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </form>
    </Modal>
  );
}
