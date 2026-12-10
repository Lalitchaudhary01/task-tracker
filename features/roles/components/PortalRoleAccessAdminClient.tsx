'use client';

import React, { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  BriefcaseBusiness,
  CheckCircle2,
  History,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { useWorkspace } from '@/features/providers';
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { updateRolePermissionsAction } from '../actions/roles.actions';
import {
  assignUserPortalAccessAction,
  getPortalAccessManagementAction,
  revokeUserPortalAccessAction,
} from '../actions/portal-access.actions';
import type {
  PortalAccessDomain,
  PortalAccessManagementDTO,
  PortalAccessMemberDTO,
} from '../services/portal-access.service';
import type { PermissionKey, RoleDefinition } from '@/types';

export function PortalRoleAccessAdminClient({
  domain,
}: {
  domain: PortalAccessDomain;
}) {
  const { currentMember, activeRole } = useWorkspace();
  const isAdmin = Boolean(currentMember?.isAdminRole || activeRole === 'ADMIN');

  const [data, setData] = useState<PortalAccessManagementDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedTarget, setSelectedTarget] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PortalAccessMemberDTO | null>(null);
  const [isPendingMatrix, startMatrixTransition] = useTransition();

  const isHr = domain === 'hr';
  const domainName = isHr ? 'HR' : 'Marketing';
  const title = isHr
    ? 'HR Module Access Governance'
    : 'Marketing Module Access Governance';
  const subtitle = isHr
    ? 'Control which workspace members can access the separate ArthoVista HR Portal and assign explicit HR roles.'
    : 'Control which workspace members can access the separate ArthoVista Marketing Portal and assign explicit Marketing roles.';
  const portalHref = isHr ? '/hr' : '/marketing';
  const portalLabel = isHr ? 'Open HR Portal' : 'Open Marketing Portal';
  const PortalIcon = isHr ? BriefcaseBusiness : Megaphone;

  const reloadData = useCallback(async () => {
    setErrorMsg(null);
    const res = await getPortalAccessManagementAction(domain);
    if (res.ok) {
      setData(res.data);
      setSelectedTarget((prev) => {
        if (prev) return prev;
        return res.data.presets[0] ? `preset:${res.data.presets[0].key}` : '';
      });
    } else {
      setErrorMsg(res.error);
    }
    setLoading(false);
  }, [domain]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    Promise.resolve().then(async () => {
      const res = await getPortalAccessManagementAction(domain);
      if (!active) return;
      if (res.ok) {
        setData(res.data);
        setSelectedTarget(
          res.data.presets[0] ? `preset:${res.data.presets[0].key}` : ''
        );
      } else {
        setErrorMsg(res.error);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isAdmin, domain]);

  // Users eligible to be granted portal access in the Grant form
  const assignableUsers = useMemo(() => {
    if (!data) return [];
    return data.members.filter((m) => !m.isAdminRole && !m.hasDomainAccess);
  }, [data]);

  // Active assignments + previously revoked rows shown in the Assignments table
  const assignmentRecords = useMemo(() => {
    if (!data) return [];
    return data.members.filter((m) => {
      if (isHr) {
        return m.hasDomainAccess || Boolean(m.revokedAt);
      }
      return (!m.isAdminRole && m.hasDomainAccess) || Boolean(m.revokedAt);
    });
  }, [data, isHr]);

  // Helper to resolve current target value matching presets or existing roleId
  const resolveMemberTargetValue = (member: PortalAccessMemberDTO): string => {
    if (!data) return member.roleId;
    const presetMatch = data.presets.find((p) => p.roleName === member.roleName);
    return presetMatch ? `preset:${presetMatch.key}` : member.roleId;
  };

  if (!isAdmin) {
    return (
      <AccessDenied
        title="Main Admin Governance Required (403)"
        description={`Only Main Admins can inspect, grant, modify, or revoke ${domainName} Portal access.`}
      />
    );
  }

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !selectedTarget) return;
    setSubmitting(true);
    setBanner(null);

    const res = await assignUserPortalAccessAction({
      domain,
      userId: selectedUserId,
      target: selectedTarget,
      notes: notes.trim() || undefined,
    });

    if (res.ok) {
      setSelectedUserId('');
      setNotes('');
      setBanner({
        type: 'success',
        text: `Granted ${formatRoleLabel(res.data.roleName)} access to ${res.data.userName}.`,
      });
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSubmitting(false);
  };

  const handleRoleChange = async (
    member: PortalAccessMemberDTO,
    nextTarget: string
  ) => {
    if (resolveMemberTargetValue(member) === nextTarget) return;
    setBusyUserId(member.userId);
    setBanner(null);

    const res = await assignUserPortalAccessAction({
      domain,
      userId: member.userId,
      target: nextTarget,
    });

    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Updated ${member.name}'s ${domainName} role to ${formatRoleLabel(res.data.roleName)}.`,
      });
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyUserId(null);
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    setBusyUserId(revokeTarget.userId);
    setBanner(null);

    const res = await revokeUserPortalAccessAction({
      domain,
      userId: revokeTarget.userId,
      reason: `Revoked from Main Admin ${domainName} Access Governance`,
    });

    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Revoked ${domainName} Portal access for ${revokeTarget.name}.`,
      });
      setRevokeTarget(null);
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyUserId(null);
  };

  const handleRestore = async (member: PortalAccessMemberDTO) => {
    const restoreTarget =
      member.lastRevokedRoleTarget ||
      (data?.presets[data.presets.length - 1]
        ? `preset:${data.presets[data.presets.length - 1].key}`
        : '');
    if (!restoreTarget) return;

    setBusyUserId(member.userId);
    setBanner(null);
    const res = await assignUserPortalAccessAction({
      domain,
      userId: member.userId,
      target: restoreTarget,
      notes: 'Restored via Admin Panel',
    });

    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Restored ${formatRoleLabel(res.data.roleName)} access for ${member.name}.`,
      });
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyUserId(null);
  };

  const handleToggleRolePermission = (
    role: RoleDefinition,
    permKey: PermissionKey
  ) => {
    const isAdminRole = role.isAdmin || role.name === 'ADMIN';
    if (isAdminRole && domain === 'marketing') {
      setBanner({
        type: 'error',
        text: 'Workspace ADMIN retains full Marketing oversight across workspace roles.',
      });
      return;
    }

    const next = new Set(role.permissions);
    if (next.has(permKey)) next.delete(permKey);
    else next.add(permKey);

    startMatrixTransition(async () => {
      setBanner(null);
      const res = await updateRolePermissionsAction(role.id, Array.from(next));
      if (res.ok) {
        setBanner({
          type: 'success',
          text: `Updated ${formatRoleLabel(role.name)} permissions.`,
        });
        await reloadData();
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Link
            href={portalHref}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
          >
            <PortalIcon className="h-3.5 w-3.5" />
            {portalLabel}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {banner && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Summary KPIs — identical 5-card grid to Finance Module Access Governance */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Active Users</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : data?.summary.activeCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            {isHr ? 'HR Admins' : 'Marketing Admins'}
          </p>
          <p className="mt-1 text-2xl font-bold text-[#5249C9] tabular-nums">
            {loading ? '—' : data?.summary.adminCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Managers</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {loading ? '—' : data?.summary.managerCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            {isHr ? 'Executives' : 'Analysts'}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-700 tabular-nums">
            {loading ? '—' : data?.summary.executiveCount ?? 0}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Revoked</p>
          <p className="mt-1 text-2xl font-bold text-slate-500 tabular-nums">
            {loading ? '—' : data?.summary.revokedCount ?? 0}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Grant Form + Access Assignments Table */}
        <div className="space-y-6 lg:col-span-8">
          <form
            onSubmit={handleGrant}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserPlus className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Grant {domainName} Workspace Access
              </h2>
            </div>

            <p className="mt-2 text-xs text-slate-500">
              {isHr
                ? 'Regular employees and even Workspace Admins receive no HR access by default. Assigning an HR role grants explicit access to `/hr` without adding Main Admin or Finance privileges.'
                : 'Regular employees receive no Marketing access by default. Assigning a Marketing role grants isolated access to `/marketing` without adding Finance, HR, or Main Admin privileges.'}
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Workspace Employee / User
                </label>
                <select
                  aria-label="Workspace Employee / User"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                >
                  <option value="">Select active user...</option>
                  {assignableUsers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name} ({m.departmentName} • {formatRoleLabel(m.roleName)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {domainName} Role
                </label>
                <select
                  aria-label={`${domainName} Role`}
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                >
                  <optgroup label={`Recommended ${domainName} Roles`}>
                    {(data?.presets ?? []).map((p) => (
                      <option key={p.key} value={`preset:${p.key}`}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  {(data?.roles ?? []).some(
                    (r) => !r.isAdmin && r.name !== 'ADMIN'
                  ) && (
                    <optgroup label="Workspace Roles">
                      {(data?.roles ?? [])
                        .filter((r) => !r.isAdmin && r.name !== 'ADMIN')
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {formatRoleLabel(r.name)}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Governance Note (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={300}
                  placeholder={
                    isHr ? 'e.g., People operations lead' : 'e.g., Performance ads lead'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={submitting || !selectedUserId || !selectedTarget}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {submitting ? 'Granting...' : `Grant ${domainName} Access`}
              </button>
            </div>
          </form>

          {/* Existing Access Assignments Directory */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              {domainName} Access Assignments
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Change a user&apos;s {domainName} role or revoke access immediately.
            </p>

            {loading ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Loading access assignments...
              </p>
            ) : assignmentRecords.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
                <p className="text-xs font-semibold text-slate-700">
                  No explicit {domainName} assignments configured yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Use the form above to grant {domainName} Admin, Manager, or{' '}
                  {isHr ? 'Executive' : 'Analyst'} roles to team members.
                </p>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="pb-2.5 pr-4">User</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 pr-4">{domainName} Role</th>
                      <th className="pb-2.5 pr-4">Updated</th>
                      <th className="pb-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignmentRecords.map((rec) => (
                      <tr key={rec.userId} className="align-middle">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                              style={{
                                backgroundColor: rec.avatarColor || '#635BDB',
                              }}
                            >
                              {rec.initials}
                            </span>
                            <div>
                              <p className="font-semibold text-slate-900">
                                {rec.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {rec.email} • {rec.departmentName}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={cn(
                              'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                              rec.hasDomainAccess
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            )}
                          >
                            {rec.hasDomainAccess ? 'Active' : 'Revoked'}
                          </span>
                        </td>
                        <td className="py-3 pr-4">
                          {rec.isAdminRole ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-[#5249C9]">
                              Admin (Explicit Opt-In)
                            </span>
                          ) : rec.hasDomainAccess ? (
                            <select
                              aria-label={`${domainName} role for ${rec.name}`}
                              value={resolveMemberTargetValue(rec)}
                              disabled={busyUserId === rec.userId}
                              onChange={(e) =>
                                handleRoleChange(rec, e.target.value)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#635BDB] focus:outline-none"
                            >
                              {(data?.presets ?? []).map((p) => (
                                <option key={p.key} value={`preset:${p.key}`}>
                                  {p.label}
                                </option>
                              ))}
                              {(data?.roles ?? [])
                                .filter(
                                  (r) =>
                                    !r.isAdmin &&
                                    r.name !== 'ADMIN' &&
                                    !(data?.presets ?? []).some(
                                      (p) => p.roleName === r.name
                                    )
                                )
                                .map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {formatRoleLabel(r.name)}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">
                              {formatRoleLabel(rec.roleName)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-[11px] text-slate-500">
                          {rec.hasDomainAccess ? (
                            <span>
                              {rec.grantedByName
                                ? `Granted by ${rec.grantedByName}`
                                : `${rec.domainPermissions.length} perms active`}
                            </span>
                          ) : (
                            <span>
                              Revoked{' '}
                              {rec.revokedAt
                                ? new Date(rec.revokedAt).toLocaleDateString()
                                : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {rec.isAdminRole ? (
                            <span className="text-[11px] text-slate-400">
                              Use Matrix
                            </span>
                          ) : rec.hasDomainAccess ? (
                            <button
                              type="button"
                              disabled={busyUserId === rec.userId}
                              onClick={() => setRevokeTarget(rec)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <UserX className="h-3 w-3" />
                              Revoke
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyUserId === rec.userId}
                              onClick={() => handleRestore(rec)}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100"
                            >
                              Restore
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Access Audit History */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <History className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">
                {domainName} Access History
              </h2>
            </div>

            {!data || data.recentAuditLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No {domainName} access audit events recorded yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {data.recentAuditLogs.map((log) => (
                  <div key={log.id} className="py-3">
                    <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {log.action}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-900">
                      {log.targetLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      By {log.actorName} •{' '}
                      {new Date(log.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Granular Role Permissions Matrix */}
      {data && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {isHr
                ? 'HR Role Access Matrix (Explicit Opt-In)'
                : 'Marketing Role Access Matrix'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Fine-tune individual {isHr ? 'hr.*' : 'marketing.*'} permissions per
              role directly in PostgreSQL.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="sticky left-0 bg-slate-50 px-5 py-3 text-left">
                    Permission
                  </th>
                  {data.roles.map((r) => (
                    <th key={r.id} className="px-3 py-3 text-center">
                      <div>{formatRoleLabel(r.name)}</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        {r.userCount} users
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.domainCatalog.map((perm) => (
                  <tr key={perm.key} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 bg-white px-5 py-2.5">
                      <div className="font-medium text-slate-900">
                        {perm.label}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {perm.key}
                      </div>
                    </td>
                    {data.roles.map((role) => {
                      const checked = role.permissions.includes(perm.key);
                      const lockedAdmin =
                        (role.isAdmin || role.name === 'ADMIN') &&
                        domain === 'marketing';
                      return (
                        <td key={role.id} className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            disabled={isPendingMatrix || lockedAdmin}
                            checked={checked}
                            onChange={() =>
                              handleToggleRolePermission(role, perm.key)
                            }
                            className={cn(
                              'h-4 w-4 rounded border-slate-300 text-[#635BDB]',
                              lockedAdmin && 'cursor-not-allowed opacity-50'
                            )}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title={`Revoke ${domainName} Workspace Access?`}
        description={
          revokeTarget
            ? `${revokeTarget.name} (${revokeTarget.email}) will immediately lose access to ${portalHref} routes and actions and revert to standard EMPLOYEE permissions.`
            : ''
        }
        confirmLabel="Revoke Access"
        variant="danger"
        onConfirm={confirmRevoke}
        onClose={() => setRevokeTarget(null)}
      />
    </div>
  );
}
