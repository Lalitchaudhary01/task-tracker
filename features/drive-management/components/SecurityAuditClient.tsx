'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  getDriveSecurityAuditDataAction,
  reconcileGoogleDrivePermissionsAction,
  resolveDriveSecurityFindingAction,
} from '../actions';
import type {
  DriveIntegrationStatusDTO,
  GoogleConnectionDetailsDTO,
  PermissionDriftFindingDTO,
} from '../types';
import { DriveSectionHeader } from './DriveSectionHeader';

const SEVERITY_STYLE: Record<PermissionDriftFindingDTO['severity'], string> = {
  CRITICAL: 'border-rose-300 bg-rose-50 text-rose-800',
  HIGH: 'border-rose-200 bg-rose-50 text-rose-700',
  MEDIUM: 'border-amber-200 bg-amber-50 text-amber-800',
  LOW: 'border-slate-200 bg-slate-50 text-slate-600',
};

const STATUS_STYLE: Record<PermissionDriftFindingDTO['status'], string> = {
  OPEN: 'border-rose-200 bg-rose-50 text-rose-700',
  RESOLVED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  DISMISSED: 'border-slate-200 bg-slate-100 text-slate-600',
};

export function SecurityAuditClient() {
  const [connection, setConnection] = useState<GoogleConnectionDetailsDTO | null>(null);
  const [findings, setFindings] = useState<PermissionDriftFindingDTO[]>([]);
  const [counts, setCounts] = useState({ openCount: 0, highCriticalCount: 0, resolvedCount: 0 });
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED'>('OPEN');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    const res = await getDriveSecurityAuditDataAction();
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setConnection(res.data.connection);
    setFindings(res.data.findings);
    setCounts({
      openCount: res.data.openCount,
      highCriticalCount: res.data.highCriticalCount,
      resolvedCount: res.data.resolvedCount,
    });
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAudit();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAudit]);

  const handleRunReconcile = async () => {
    setScanning(true);
    setError(null);
    const res = await reconcileGoogleDrivePermissionsAction();
    setScanning(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Reconciliation scanned ${res.data.checkedFolders} mapped folder(s) and created ${res.data.findingsCreatedOrUpdated} new finding(s).`
    );
    await loadAudit();
  };

  const handleFindingAction = async (
    findingId: string,
    action: 'RESOLVE' | 'DISMISS' | 'REOPEN'
  ) => {
    setError(null);
    const res = await resolveDriveSecurityFindingAction({ findingId, action });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await loadAudit();
  };

  const filteredFindings = useMemo(() => {
    return findings.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
      return true;
    });
  }, [findings, severityFilter, statusFilter]);

  const headerIntegration: DriveIntegrationStatusDTO | undefined = connection
    ? {
        connected: connection.connected,
        mode: connection.authMethod === 'NONE' ? 'NOT_CONNECTED' : connection.authMethod,
        providerLabel:
          connection.authMethod === 'OAUTH'
            ? 'Google Drive API (OAuth 2.0)'
            : connection.authMethod === 'SERVICE_ACCOUNT'
              ? 'Google Drive API (Service Account)'
              : 'Not Connected',
        notice: '',
      }
    : undefined;

  return (
    <div className="space-y-5">
      <DriveSectionHeader
        title="Security & Permission Drift Audit"
        subtitle="Reconcile ArthoVista application grants against live Google Drive permissions without silent auto-deletions."
        integration={headerIntegration}
        onRefresh={() => void loadAudit()}
        refreshing={loading || scanning}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/drive-management/shared-drives"
              className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Shared Drives & Sync
            </Link>
            <button
              type="button"
              disabled={!connection?.connected || scanning}
              onClick={() => void handleRunReconcile()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Reconcile Permissions
            </button>
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          {notice}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Open Findings</span>
            <ShieldAlert className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{counts.openCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>High / Critical Open</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{counts.highCriticalCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Resolved</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{counts.resolvedCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Google Sync Mode</span>
            <CheckCircle2 className="h-4 w-4 text-[#635BDB]" />
          </div>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {connection?.status ?? 'CHECKING'}
          </p>
        </div>
      </div>

      {/* Filters + Findings List */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-900">
            Permission Drift & Governance Findings ({filteredFindings.length})
          </p>
          <div className="flex items-center gap-2">
            <FilterDropdown
              label="Finding Status"
              value={statusFilter}
              onChange={(v) =>
                setStatusFilter(v as 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED')
              }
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
        </div>

        {filteredFindings.length === 0 ? (
          <EmptyState
            title="No security or drift findings matching filter"
            description="Run Reconcile Permissions after connecting Google Drive to compare local grants against live Google permissions."
          />
        ) : (
          <div className="space-y-2.5">
            {filteredFindings.map((finding) => (
              <div
                key={finding.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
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
                  </div>
                  <p className="font-semibold text-slate-900">{finding.resourceLabel}</p>
                  <p className="text-slate-600">{finding.description}</p>
                  <p className="text-[11px] font-medium text-[#5249C9]">
                    Recommended: {finding.recommendedAction}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Detected {formatTimestamp(finding.detectedAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {finding.status === 'OPEN' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleFindingAction(finding.id, 'RESOLVE')}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFindingAction(finding.id, 'DISMISS')}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleFindingAction(finding.id, 'REOPEN')}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
