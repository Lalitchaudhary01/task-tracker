'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { RoleBadge } from '@/components/common/RoleBadge';
import { updateHrSettingsAction } from '../actions/hr-settings.actions';
import { EMPLOYMENT_TYPE_OPTIONS } from '../constants/navigation';
import type { HrAccessContextDTO, HrSettingsDTO } from '../types';
import type { EmploymentType } from '@/types';

export function HrSettingsClient({
  context,
  initialSettings,
}: {
  context: HrAccessContextDTO;
  initialSettings: HrSettingsDTO;
}) {
  const { pushToast } = useWorkspace();
  const [settings, setSettings] = useState(initialSettings);
  const [prefix, setPrefix] = useState(initialSettings.hrEmployeeCodePrefix);
  const [defaultType, setDefaultType] = useState<EmploymentType>(
    initialSettings.hrDefaultEmploymentType
  );
  const [requireReassign, setRequireReassign] = useState(
    initialSettings.hrRequireReassignmentOnDeactivate
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateHrSettingsAction({
      hrEmployeeCodePrefix: prefix.trim(),
      hrDefaultEmploymentType: defaultType,
      hrRequireReassignmentOnDeactivate: requireReassign,
    });
    setSaving(false);
    if (!res.ok) {
      pushToast({ title: 'Update failed', description: res.error, variant: 'danger' });
      return;
    }
    setSettings(res.data);
    pushToast({ title: 'HR settings saved', variant: 'success' });
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <PageHeader
        title="HR Settings & Governance"
        subtitle="Configure employee lifecycle defaults and inspect dynamic RBAC roles with HR permissions."
      />

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Employee Lifecycle Configuration
          </h2>
          <p className="text-xs text-slate-500">
            Workspace-wide defaults for employee identifiers and status changes.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Employee Code Prefix
            </label>
            <input
              type="text"
              disabled={!context.canManageEmployees}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Default Employment Type
            </label>
            <select
              disabled={!context.canManageEmployees}
              value={defaultType}
              onChange={(e) => setDefaultType(e.target.value as EmploymentType)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm disabled:bg-slate-100"
            >
              {EMPLOYMENT_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={!context.canManageEmployees}
            checked={requireReassign}
            onChange={(e) => setRequireReassign(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
          />
          <span>
            Prompt administrators with assignment handover warnings during deactivation and soft deletion
          </span>
        </label>

        {context.canManageEmployees && (
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save HR Settings'}
            </button>
          </div>
        )}
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Dynamic RBAC Roles With HR Access
            </h2>
            <p className="text-xs text-slate-500">
              HR permissions are never auto-granted to employees or every admin. Manage grants in Roles &amp; Permissions.
            </p>
          </div>
          {context.isMainAdmin && (
            <Link
              href="/dashboard/roles"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Configure in Roles &amp; Permissions
            </Link>
          )}
        </div>

        <div className="space-y-2.5">
          {settings.rolesWithHrAccess.length === 0 ? (
            <p className="text-xs text-slate-500">
              No roles currently hold HR permissions.
            </p>
          ) : (
            settings.rolesWithHrAccess.map((r) => (
              <div
                key={r.roleId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <RoleBadge role={r.roleName} />
                  <span className="text-slate-500">
                    {r.userCount} assigned user{r.userCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {r.hrPermissions.map((p) => (
                    <span
                      key={p}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] text-[#5249C9]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
