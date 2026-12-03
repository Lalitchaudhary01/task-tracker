'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  getDriveSecurityAuditDataAction,
  runSecurityScanAction,
  resolveDriveSecurityFindingAction,
  syncGoogleSharedDriveAction,
  updateSecurityPolicyAction,
} from '../actions';
import type {
  DriveIntegrationStatusDTO,
  DriveSecurityPolicyDTO,
  SecurityCenterDataDTO,
  SecurityFindingExtendedDTO,
} from '../types';
import { DriveSectionHeader } from './DriveSectionHeader';

const SEVERITY_STYLE: Record<SecurityFindingExtendedDTO['severity'], string> = {
  CRITICAL: 'border-rose-300 bg-rose-50 text-rose-800',
  HIGH: 'border-rose-200 bg-rose-50 text-rose-700',
  MEDIUM: 'border-amber-200 bg-amber-50 text-amber-800',
  LOW: 'border-slate-200 bg-slate-50 text-slate-600',
};

const STATUS_STYLE: Record<SecurityFindingExtendedDTO['status'], string> = {
  OPEN: 'border-rose-200 bg-rose-50 text-rose-700',
  RESOLVED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  DISMISSED: 'border-slate-200 bg-slate-100 text-slate-600',
};

export function SecurityAuditClient() {
  const [data, setData] = useState<SecurityCenterDataDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED'>('OPEN');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [policyDraft, setPolicyDraft] = useState<DriveSecurityPolicyDTO | null>(null);
  const [activeTab, setActiveTab] = useState<'findings' | 'events' | 'policies'>('findings');

  const [selectedFinding, setSelectedFinding] = useState<SecurityFindingExtendedDTO | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [dismissReasonDraft, setDismissReasonDraft] = useState('');
  const [assigneeDraft, setAssigneeDraft] = useState('');
  const [updatingFinding, setUpdatingFinding] = useState(false);

  const loadCenter = useCallback(async () => {
    setLoading(true);
    const res = await getDriveSecurityAuditDataAction();
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setData(res.data);
    setPolicyDraft(res.data.policy);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadCenter();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadCenter]);

  const handleRunScan = async () => {
    setScanning(true);
    setError(null);
    const res = await runSecurityScanAction();
    setScanning(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Security scan checked ${res.data.checkedLocalFolders} local folder(s)` +
        (res.data.googleSkipped
          ? ' (Google drift skipped — integration disconnected).'
          : ` and ${res.data.checkedGoogleFolders} mapped Google folder(s).`) +
        ` Created ${res.data.newFindingsCount} new finding(s).`
    );
    await loadCenter();
  };

  const handleTriggerGoogleSync = async () => {
    setSyncingGoogle(true);
    setError(null);
    const res = await syncGoogleSharedDriveAction({ mode: 'INCREMENTAL' });
    setSyncingGoogle(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Google Drive sync finished: ${res.data.processedFolders} folders, ${res.data.processedDocuments} docs.`
    );
    await loadCenter();
  };

  const openFindingDrawer = (finding: SecurityFindingExtendedDTO) => {
    setSelectedFinding(finding);
    setNotesDraft(finding.investigationNotes || '');
    setDismissReasonDraft(finding.dismissReason || '');
    setAssigneeDraft(finding.assignedToId || '');
  };

  const handleFindingUpdate = async (
    action: 'RESOLVE' | 'DISMISS' | 'REOPEN' | 'UPDATE_NOTES'
  ) => {
    if (!selectedFinding) return;
    if (action === 'DISMISS' && dismissReasonDraft.trim().length < 5) {
      setError('A mandatory dismiss reason (minimum 5 characters) is required.');
      return;
    }
    setUpdatingFinding(true);
    setError(null);
    const res = await resolveDriveSecurityFindingAction({
      findingId: selectedFinding.id,
      action,
      assignedToId: assigneeDraft || null,
      investigationNotes: notesDraft,
      dismissReason: action === 'DISMISS' ? dismissReasonDraft.trim() : undefined,
    });
    setUpdatingFinding(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSelectedFinding(null);
    setNotice(`Finding updated (${res.data.status}).`);
    await loadCenter();
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyDraft) return;
    setSavingPolicy(true);
    setError(null);
    const res = await updateSecurityPolicyAction({
      allowExternalSharing: policyDraft.allowExternalSharing,
      maxPermissionDurationDays: policyDraft.maxPermissionDurationDays,
      requireExpiryForSensitive: policyDraft.requireExpiryForSensitive,
      restrictDeleteCapability: policyDraft.restrictDeleteCapability,
      restrictShareCapability: policyDraft.restrictShareCapability,
      alertUnusualAccess: policyDraft.alertUnusualAccess,
      repeatedDeniedThreshold: policyDraft.repeatedDeniedThreshold,
    });
    setSavingPolicy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Workspace Drive security policies updated and enforced server-side.');
    await loadCenter();
  };

  const allFindings = data?.findings;
  const filteredFindings = useMemo(() => {
    if (!allFindings) return [];
    return allFindings.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
      return true;
    });
  }, [allFindings, severityFilter, statusFilter]);

  const conn = data?.connection;
  const headerIntegration: DriveIntegrationStatusDTO | undefined = conn
    ? {
        connected: conn.connected,
        mode: conn.authMethod === 'NONE' ? 'NOT_CONNECTED' : conn.authMethod,
        providerLabel:
          conn.authMethod === 'OAUTH'
            ? 'Google Drive API (OAuth 2.0)'
            : conn.authMethod === 'SERVICE_ACCOUNT'
              ? 'Google Drive API (Service Account)'
              : 'Not Connected',
        notice: '',
      }
    : undefined;

  const summary = data?.summary;
  const maxTrend = Math.max(
    1,
    ...(data?.trendBuckets ?? []).map((b) => Math.max(b.openedCount, b.resolvedCount))
  );

  return (
    <div className="space-y-5">
      <DriveSectionHeader
        title="Security Center & Access Governance"
        subtitle="Inspect automated risk checks, investigate Google Drive permission drift, and enforce workspace-level authorization policies."
        integration={headerIntegration}
        onRefresh={() => void loadCenter()}
        refreshing={loading || scanning}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {conn?.connected && (
              <button
                type="button"
                disabled={syncingGoogle}
                onClick={() => void handleTriggerGoogleSync()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingGoogle ? 'animate-spin' : ''}`} />
                Sync Google Drive
              </button>
            )}
            <button
              type="button"
              disabled={scanning}
              onClick={() => void handleRunScan()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {scanning ? 'Scanning...' : 'Run Security Scan'}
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

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Findings', value: summary?.totalFindings ?? 0, icon: ShieldAlert, tone: 'text-indigo-600 bg-indigo-50' },
          { label: 'Critical Open', value: summary?.criticalOpen ?? 0, icon: AlertTriangle, tone: 'text-rose-700 bg-rose-100' },
          { label: 'High Risk Open', value: summary?.highOpen ?? 0, icon: AlertTriangle, tone: 'text-rose-600 bg-rose-50' },
          { label: 'Medium Risk Open', value: summary?.mediumOpen ?? 0, icon: ShieldAlert, tone: 'text-amber-600 bg-amber-50' },
          { label: 'Pending Investigation', value: summary?.openCount ?? 0, icon: ShieldAlert, tone: 'text-sky-600 bg-sky-50' },
          { label: 'Resolved', value: summary?.resolvedCount ?? 0, icon: ShieldCheck, tone: 'text-emerald-600 bg-emerald-50' },
        ].map((card) => {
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
              <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Risk Distribution + 7-Day Trend */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Open Risk Distribution
          </h2>
          <div className="space-y-2.5">
            {(data?.riskDistribution ?? []).map((item) => {
              const pct =
                (summary?.openCount ?? 0) > 0
                  ? Math.round((item.count / Math.max(1, summary?.openCount ?? 1)) * 100)
                  : 0;
              return (
                <div key={item.severity} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-semibold text-slate-900">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        item.severity === 'CRITICAL' && 'bg-rose-600',
                        item.severity === 'HIGH' && 'bg-rose-400',
                        item.severity === 'MEDIUM' && 'bg-amber-400',
                        item.severity === 'LOW' && 'bg-slate-400'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            7-Day Finding & Resolution Trend
          </h2>
          <div className="grid grid-cols-7 gap-2 pt-2">
            {(data?.trendBuckets ?? []).map((bucket) => (
              <div key={bucket.dateLabel} className="flex flex-col items-center gap-1 text-[10px]">
                <div className="flex h-20 w-full items-end justify-center gap-1 rounded-lg bg-slate-50 p-1">
                  <div
                    className="w-2.5 rounded-t bg-rose-400"
                    style={{ height: `${Math.round((bucket.openedCount / maxTrend) * 100)}%` }}
                    title={`Detected: ${bucket.openedCount}`}
                  />
                  <div
                    className="w-2.5 rounded-t bg-emerald-500"
                    style={{ height: `${Math.round((bucket.resolvedCount / maxTrend) * 100)}%` }}
                    title={`Resolved: ${bucket.resolvedCount}`}
                  />
                </div>
                <span className="text-slate-500">{bucket.dateLabel.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs: Findings / Security Events / Policies */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[12px] border border-slate-200 bg-slate-50 p-1">
            {[
              { id: 'findings' as const, label: `Findings (${summary?.openCount ?? 0} Open)` },
              { id: 'events' as const, label: 'Recent Security Events' },
              { id: 'policies' as const, label: 'Security Rules & Policies' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'rounded-[9px] px-3 py-1.5 text-xs font-semibold cursor-pointer',
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'findings' && (
            <div className="flex items-center gap-2">
              <FilterDropdown
                label="Status"
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED')}
                options={[
                  { label: 'Open Only', value: 'OPEN' },
                  { label: 'Resolved', value: 'RESOLVED' },
                  { label: 'Dismissed', value: 'DISMISSED' },
                  { label: 'All Statuses', value: 'ALL' },
                ]}
              />
              <FilterDropdown
                label="Severity"
                value={severityFilter}
                onChange={(v) =>
                  setSeverityFilter(v as 'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW')
                }
                options={[
                  { label: 'All Severities', value: 'ALL' },
                  { label: 'Critical', value: 'CRITICAL' },
                  { label: 'High', value: 'HIGH' },
                  { label: 'Medium', value: 'MEDIUM' },
                  { label: 'Low', value: 'LOW' },
                ]}
              />
            </div>
          )}
        </div>

        {activeTab === 'findings' && (
          <>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-[11px] text-amber-900">
              Governance Safeguard: Detected Google Drive or permission drift findings never auto-revoke remote access. Review consequences and remediate explicitly.
            </div>
            {filteredFindings.length === 0 ? (
              <EmptyState
                title="No security findings matching filter"
                description="Run Security Scan above to check local permissions, repeated denied attempts, and remote Google Drive drift."
              />
            ) : (
              <div className="space-y-2.5">
                {filteredFindings.map((finding) => (
                  <div
                    key={finding.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs hover:bg-slate-50/50"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            SEVERITY_STYLE[finding.severity]
                          )}
                        >
                          {finding.severity}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                          {finding.findingType}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            STATUS_STYLE[finding.status]
                          )}
                        >
                          {finding.status}
                        </span>
                        {finding.clientName && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                            {finding.clientName}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-slate-900">{finding.resourceLabel}</p>
                      <p className="text-slate-600">{finding.description}</p>
                      <p className="text-[11px] text-slate-400">
                        Detected {formatTimestamp(finding.detectedAt)}
                        {finding.assignedToName ? ` · Assigned: ${finding.assignedToName}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        href="/admin/drive-management/activity"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Logs
                      </Link>
                      <button
                        type="button"
                        onClick={() => openFindingDrawer(finding)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-[11px] font-semibold text-white hover:bg-[#5249C9] cursor-pointer"
                      >
                        <Sliders className="h-3 w-3" />
                        Investigate
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'events' && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {(data?.recentSecurityEvents ?? []).length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No recent security events.</p>
            ) : (
              data!.recentSecurityEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-mono text-[11px] font-semibold text-slate-900">
                      {evt.action}
                    </span>
                    <p className="text-[11px] text-slate-500">
                      {evt.actorName} · {evt.targetLabel}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                        evt.success
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-rose-200 bg-rose-50 text-rose-700'
                      )}
                    >
                      {evt.success ? 'Logged' : 'Blocked'}
                    </span>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {formatTimestamp(evt.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'policies' && policyDraft && (
          <form onSubmit={(e) => void handleSavePolicy(e)} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {[
                {
                  key: 'allowExternalSharing' as const,
                  title: 'Allow External Google Drive Sharing',
                  desc: 'When off, adding non-company emails via Shared Drive Members requires policy approval.',
                },
                {
                  key: 'requireExpiryForSensitive' as const,
                  title: 'Require Expiry on Sensitive Folders',
                  desc: 'Blocks permanent permission grants or request approvals on folders marked sensitive.',
                },
                {
                  key: 'restrictDeleteCapability' as const,
                  title: 'Restrict DELETE Capability Grants',
                  desc: 'Prevents granting document deletion rights through Access Management or Requests.',
                },
                {
                  key: 'restrictShareCapability' as const,
                  title: 'Restrict SHARE Capability Grants',
                  desc: 'Prevents granting document sharing rights through Access Management or Requests.',
                },
                {
                  key: 'alertUnusualAccess' as const,
                  title: 'Alert on Repeated Denied Access',
                  desc: 'Generates HIGH severity security findings when failed authorization attempts exceed threshold.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={policyDraft[item.key]}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, [item.key]: e.target.checked } : prev
                      )
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Max Permission Duration (days, empty = unlimited)
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={policyDraft.maxPermissionDurationDays ?? ''}
                  onChange={(e) =>
                    setPolicyDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            maxPermissionDurationDays: e.target.value
                              ? Number(e.target.value)
                              : null,
                          }
                        : prev
                    )
                  }
                  placeholder="Unlimited"
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Repeated Denied Attempts Alert Threshold (24h window)
                </label>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={policyDraft.repeatedDeniedThreshold}
                  onChange={(e) =>
                    setPolicyDraft((prev) =>
                      prev
                        ? { ...prev, repeatedDeniedThreshold: Number(e.target.value) || 5 }
                        : prev
                    )
                  }
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {savingPolicy ? 'Saving Policy...' : 'Save Security Policies'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Investigation & Remediation Drawer */}
      <Modal
        open={Boolean(selectedFinding)}
        onClose={() => setSelectedFinding(null)}
        variant="drawer"
        maxWidth="560px"
        title={selectedFinding ? `Investigate · ${selectedFinding.findingType}` : 'Finding Details'}
        subtitle={selectedFinding ? selectedFinding.resourceLabel : ''}
        footer={
          selectedFinding ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={updatingFinding}
                onClick={() => void handleFindingUpdate('UPDATE_NOTES')}
                className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Save Notes
              </button>
              <div className="flex items-center gap-2">
                {selectedFinding.status === 'OPEN' ? (
                  <>
                    <button
                      type="button"
                      disabled={updatingFinding}
                      onClick={() => void handleFindingUpdate('DISMISS')}
                      className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss False Positive
                    </button>
                    <button
                      type="button"
                      disabled={updatingFinding}
                      onClick={() => void handleFindingUpdate('RESOLVE')}
                      className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Resolved
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={updatingFinding}
                    onClick={() => void handleFindingUpdate('REOPEN')}
                    className="inline-flex h-9 items-center rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] cursor-pointer"
                  >
                    Reopen Finding
                  </button>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {selectedFinding && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
              <p className="font-semibold text-slate-900">{selectedFinding.description}</p>
              <p className="text-[#5249C9] font-medium">
                Recommended Action: {selectedFinding.recommendedAction}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-slate-500">
                <span>Client: {selectedFinding.clientName ?? '—'}</span>
                <span>Folder: {selectedFinding.folderPath ?? '—'}</span>
                <span>Employee: {selectedFinding.affectedUserName ?? '—'}</span>
                <span>Google Resource: {selectedFinding.googleResourceId ?? '—'}</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">Assigned Reviewer</label>
              <select
                value={assigneeDraft}
                onChange={(e) => setAssigneeDraft(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 cursor-pointer"
              >
                <option value="">Unassigned</option>
                {(data?.admins ?? []).map((adm) => (
                  <option key={adm.id} value={adm.id}>
                    {adm.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Internal Investigation Notes
              </label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Document remediation verification or context..."
                className="w-full rounded-[10px] border border-slate-200 bg-white p-2.5"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Dismissal Reason (mandatory when dismissing false positive)
              </label>
              <textarea
                rows={2}
                value={dismissReasonDraft}
                onChange={(e) => setDismissReasonDraft(e.target.value)}
                placeholder="Required (min 5 chars) when marking as false positive..."
                className="w-full rounded-[10px] border border-slate-200 bg-white p-2.5"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
