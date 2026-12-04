'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  History,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useWorkspace } from '@/features/providers';
import { cn } from '@/lib/utils';
import { FINANCE_ROLES_META } from '../../constants/navigation';
import {
  getFinanceAccessManagementAction,
  grantFinanceAccessAction,
  revokeFinanceAccessAction,
  updateFinanceAccessRoleAction,
} from '../../actions/finance-access.actions';
import type {
  FinanceAccessManagementDTO,
  FinanceAuthorizedMemberDTO,
  FinanceRole,
} from '../../types';

export function FinanceAccessAdminClient() {
  const { currentMember, activeRole } = useWorkspace();
  const isAdmin = Boolean(
    currentMember?.isAdminRole || activeRole === 'ADMIN'
  );

  const [data, setData] = useState<FinanceAccessManagementDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<FinanceRole>('FINANCE_VIEWER');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] =
    useState<FinanceAuthorizedMemberDTO | null>(null);

  const reloadData = async () => {
    setErrorMsg(null);
    const res = await getFinanceAccessManagementAction({});
    if (res.ok) {
      setData(res.data);
    } else {
      setErrorMsg(res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    Promise.resolve().then(async () => {
      const res = await getFinanceAccessManagementAction({});
      if (!active) return;
      if (res.ok) {
        setData(res.data);
      } else {
        setErrorMsg(res.error);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const assignableUsers = useMemo(() => {
    if (!data) return [];
    const activeIds = new Set(
      data.records.filter((r) => r.isActive).map((r) => r.userId)
    );
    return data.eligibleUsers.filter(
      (u) => u.status === 'ACTIVE' && !activeIds.has(u.id)
    );
  }, [data]);

  if (!isAdmin) {
    return (
      <AccessDenied
        title="Main Admin Governance Required (403)"
        description="Only Main Admins can inspect, grant, modify, or revoke Finance Workspace access."
      />
    );
  }

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setSubmitting(true);
    setBanner(null);

    const res = await grantFinanceAccessAction({
      userId: selectedUserId,
      financeRole: selectedRole,
      notes,
    });

    if (res.ok) {
      setSelectedUserId('');
      setNotes('');
      setBanner({
        type: 'success',
        text: `Granted ${FINANCE_ROLES_META[res.data.financeRole].label} access to ${res.data.name}.`,
      });
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSubmitting(false);
  };

  const handleRoleChange = async (
    record: FinanceAuthorizedMemberDTO,
    nextRole: FinanceRole
  ) => {
    if (record.financeRole === nextRole) return;
    setBusyUserId(record.userId);
    setBanner(null);

    const res = await updateFinanceAccessRoleAction({
      userId: record.userId,
      financeRole: nextRole,
    });

    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Updated ${record.name}'s Finance role to ${FINANCE_ROLES_META[nextRole].label}.`,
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

    const res = await revokeFinanceAccessAction({
      userId: revokeTarget.userId,
      reason: 'Revoked from Main Admin Finance Access Governance',
    });

    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Revoked Finance workspace access for ${revokeTarget.name}.`,
      });
      setRevokeTarget(null);
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyUserId(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Module Access Governance"
        subtitle="Control which workspace members can access the separate ArthoVista Finance workspace and assign explicit Finance roles."
        actions={
          <Link
            href="/finance/overview"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
          >
            <Landmark className="h-3.5 w-3.5" />
            Open Finance Panel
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

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Active Users</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : data?.summary.activeCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Finance Admins</p>
          <p className="mt-1 text-2xl font-bold text-[#5249C9] tabular-nums">
            {loading ? '—' : data?.summary.adminCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Executives</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {loading ? '—' : data?.summary.executiveCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Viewers</p>
          <p className="mt-1 text-2xl font-bold text-slate-700 tabular-nums">
            {loading ? '—' : data?.summary.viewerCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Revoked</p>
          <p className="mt-1 text-2xl font-bold text-slate-500 tabular-nums">
            {loading ? '—' : data?.summary.revokedCount ?? 0}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Grant Form + Access Table */}
        <div className="lg:col-span-8 space-y-6">
          <form
            onSubmit={handleGrant}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserPlus className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Grant Finance Workspace Access
              </h2>
            </div>

            <p className="mt-2 text-xs text-slate-500">
              Regular employees receive no Finance access by default. Assigning a
              Finance role grants isolated access only to `/finance` and never adds Main
              Admin, Drive, or Password Manager privileges.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Workspace Employee / User
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                >
                  <option value="">Select active user...</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.departmentName} • {u.systemRole})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Finance Role
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) =>
                    setSelectedRole(e.target.value as FinanceRole)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                >
                  <option value="FINANCE_ADMIN">Finance Admin</option>
                  <option value="FINANCE_EXECUTIVE">Finance Executive</option>
                  <option value="FINANCE_VIEWER">Finance Viewer</option>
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
                  placeholder="e.g., Monthly billing lead"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={submitting || !selectedUserId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {submitting ? 'Granting...' : 'Grant Finance Access'}
              </button>
            </div>
          </form>

          {/* Existing Finance Access Directory */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Finance Access Assignments
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Change a user&apos;s Finance role or revoke access immediately.
            </p>

            {loading ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Loading access assignments...
              </p>
            ) : !data || data.records.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
                <p className="text-xs font-semibold text-slate-700">
                  No explicit Finance assignments configured yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Use the form above to grant Finance Admin, Executive, or Viewer roles to
                  team members.
                </p>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="pb-2.5 pr-4">User</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 pr-4">Finance Role</th>
                      <th className="pb-2.5 pr-4">Updated</th>
                      <th className="pb-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.records.map((rec) => (
                      <tr key={rec.id} className="align-middle">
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
                              rec.isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            )}
                          >
                            {rec.isActive ? 'Active' : 'Revoked'}
                          </span>
                        </td>
                        <td className="py-3 pr-4">
                          {rec.isActive ? (
                            <select
                              aria-label={`Finance role for ${rec.name}`}
                              value={rec.financeRole}
                              disabled={busyUserId === rec.userId}
                              onChange={(e) =>
                                handleRoleChange(
                                  rec,
                                  e.target.value as FinanceRole
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#635BDB] focus:outline-none"
                            >
                              <option value="FINANCE_ADMIN">Finance Admin</option>
                              <option value="FINANCE_EXECUTIVE">
                                Finance Executive
                              </option>
                              <option value="FINANCE_VIEWER">
                                Finance Viewer
                              </option>
                            </select>
                          ) : (
                            <span className="text-slate-400">
                              {FINANCE_ROLES_META[rec.financeRole].label}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-[11px] text-slate-500">
                          {rec.isActive ? (
                            <span>
                              Granted by {rec.grantedByName || 'Admin'}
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
                          {rec.isActive ? (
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
                              onClick={() =>
                                handleGrantFromHistory(rec.userId, rec.financeRole)
                              }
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
                Finance Access History
              </h2>
            </div>

            {!data || data.recentAuditLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No Finance access audit events recorded yet.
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

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Finance Workspace Access?"
        description={
          revokeTarget
            ? `${revokeTarget.name} (${revokeTarget.email}) will immediately lose access to /finance routes and actions. Their standard workspace role remains unchanged.`
            : ''
        }
        confirmLabel="Revoke Access"
        variant="danger"
        onConfirm={confirmRevoke}
        onClose={() => setRevokeTarget(null)}
      />
    </div>
  );

  async function handleGrantFromHistory(userId: string, role: FinanceRole) {
    setBusyUserId(userId);
    setBanner(null);
    const res = await grantFinanceAccessAction({
      userId,
      financeRole: role,
      notes: 'Restored via Admin Panel',
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Restored ${FINANCE_ROLES_META[role].label} access for ${res.data.name}.`,
      });
      await reloadData();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyUserId(null);
  }
}
