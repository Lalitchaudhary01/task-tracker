'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CloudOff,
  FileText,
  FolderTree,
  HardDrive,
  History,
  Inbox,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { cn, formatTimestamp } from '@/lib/utils';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { getDriveOverviewAction } from '../actions/overview.actions';
import { DRIVE_MANAGEMENT_ROUTES } from '../constants';
import type { DriveOverviewDataDTO } from '../types';
import { PanelLoadingFallback } from '@/components/common/LazyFallback';
import { DriveSectionHeader } from './DriveSectionHeader';

const DriveReportsPanel = dynamic(
  () => import('./DriveReportsPanel').then((m) => m.DriveReportsPanel),
  { ssr: false, loading: () => <PanelLoadingFallback /> }
);

const SEVERITY_BADGE: Record<string, string> = {
  CRITICAL: 'border-rose-200 bg-rose-50 text-rose-700',
  HIGH: 'border-orange-200 bg-orange-50 text-orange-700',
  MEDIUM: 'border-amber-200 bg-amber-50 text-amber-700',
  LOW: 'border-slate-200 bg-slate-50 text-slate-600',
};

export function DriveOverviewClient() {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState<DriveOverviewDataDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewTab, setViewTab] = useState<'overview' | 'reports'>('overview');

  const loadOverview = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      const res = await getDriveOverviewAction();
      setLoading(false);
      setRefreshing(false);

      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setData(res.data);
    },
    [pushToast]
  );

  useEffect(() => {
    let active = true;
    getDriveOverviewAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setData(res.data);
    });
    return () => {
      active = false;
    };
  }, [pushToast]);

  const metrics = data?.metrics;

  const kpiCards = [
    {
      label: 'Total Clients',
      value: metrics?.totalClients ?? 0,
      href: '/admin/drive-management/clients',
      icon: Building2,
      accent: 'text-[#635BDB] bg-indigo-50 border-indigo-100',
    },
    {
      label: 'Total Folders',
      value: metrics?.totalFolders ?? 0,
      href: '/admin/drive-management/folders',
      icon: FolderTree,
      accent: 'text-sky-600 bg-sky-50 border-sky-100',
    },
    {
      label: 'Total Documents',
      value: metrics?.totalDocuments ?? 0,
      href: '/admin/drive-management/folders',
      icon: FileText,
      accent: 'text-emerald-600 bg-emerald-50 border-emerald-100',
    },
    {
      label: 'Connected Shared Drives',
      value: metrics?.connectedSharedDrives ?? 0,
      href: '/admin/drive-management/shared-drives',
      icon: HardDrive,
      accent: 'text-violet-600 bg-violet-50 border-violet-100',
    },
    {
      label: 'Employees With Access',
      value: metrics?.employeesWithAccess ?? 0,
      href: '/admin/drive-management/team',
      icon: Users,
      accent: 'text-teal-600 bg-teal-50 border-teal-100',
    },
    {
      label: 'Pending Access Requests',
      value: metrics?.pendingAccessRequests ?? 0,
      href: '/admin/drive-management/requests',
      icon: Inbox,
      accent: 'text-amber-600 bg-amber-50 border-amber-100',
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <DriveSectionHeader
        title="Drive Management Overview"
        subtitle="Centralized governance for client document folders, employee access permissions, shared drives, and security audits."
        integration={data?.integration}
        onRefresh={() => void loadOverview(true)}
        refreshing={refreshing}
        actions={
          <div className="inline-flex rounded-[10px] border border-slate-200 bg-slate-50 p-0.5 print:hidden">
            <button
              type="button"
              onClick={() => setViewTab('overview')}
              className={cn(
                'rounded-[8px] px-3 py-1.5 text-xs font-semibold cursor-pointer',
                viewTab === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setViewTab('reports')}
              className={cn(
                'rounded-[8px] px-3 py-1.5 text-xs font-semibold cursor-pointer',
                viewTab === 'reports'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Analytics & Reports
            </button>
          </div>
        }
      />

      {viewTab === 'reports' ? (
        <DriveReportsPanel />
      ) : (
        <>

      {/* Integration & Policy Boundary Banner */}
      {data && (
        <div
          className={cn(
            'flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs',
            data.integration.connected
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : 'border-amber-200 bg-amber-50/80 text-amber-900'
          )}
        >
          <div className="flex items-start gap-2.5 max-w-3xl">
            {data.integration.connected ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            )}
            <div>
              <div className="font-semibold">
                Google Drive Integration: {data.integration.providerLabel}
              </div>
              <p className="mt-0.5 text-[11px] opacity-90">{data.integration.notice}</p>
            </div>
          </div>
          <Link
            href="/admin/drive-management/shared-drives"
            className="rounded-lg border border-current/20 bg-white/80 px-3 py-1.5 text-[11px] font-semibold hover:bg-white"
          >
            Shared Drive Settings
          </Link>
        </div>
      )}

      {/* KPI Metrics Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="h-3 w-24 rounded bg-slate-100" />
              <div className="mt-4 h-6 w-12 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="group rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#635BDB]/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 leading-tight">
                    {card.label}
                  </span>
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                      card.accent
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">
                  {card.value}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Middle Section: Security Warnings & Folder Access Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Security Warnings */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">Security Warnings</h2>
            </div>
            <Link
              href="/admin/drive-management/security"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              Open Security &amp; Audit
            </Link>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : !data || data.securityWarnings.length === 0 ? (
            <EmptyState
              title="No active security findings"
              description={
                data?.integration.connected
                  ? 'No unresolved Drive risk findings were reported in the latest audit scan.'
                  : 'Connect Google Drive API credentials and provision client folders to monitor sharing and ownership risks.'
              }
            />
          ) : (
            <div className="space-y-2.5">
              {data.securityWarnings.map((warning) => (
                <div
                  key={warning.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-900">
                      {warning.resourceLabel}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                        SEVERITY_BADGE[warning.severity] ?? SEVERITY_BADGE.MEDIUM
                      )}
                    >
                      {warning.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{warning.description}</p>
                  <p className="text-[11px] font-medium text-slate-500">
                    Recommended: {warning.recommendedAction}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Folder Access Summary */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">Folder Access Summary</h2>
            </div>
            <Link
              href="/admin/drive-management/access"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              Manage Access
            </Link>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : !data || data.folderAccessSummary.length === 0 ? (
            <EmptyState
              title="No client folders tracked yet"
              description="Client folders and permission counts will appear here once client hierarchies are configured in Phase 2."
            />
          ) : (
            <div className="table-scroll-region">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Client / Folder Path</th>
                    <th className="py-2 px-3">Docs</th>
                    <th className="py-2 px-3">Assigned Users</th>
                    <th className="py-2 pl-3 text-right">Expiring (7d)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.folderAccessSummary.map((row) => (
                    <tr key={row.folderId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{row.clientName}</span>
                          {row.isSensitive && (
                            <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              Sensitive
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-sm">
                          {row.path}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-700">
                        {row.documentCount}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-medium text-slate-800">
                        {row.assignedEmployeesCount}
                      </td>
                      <td className="py-2.5 pl-3 text-right tabular-nums">
                        {row.expiringSoonCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            <AlertTriangle className="h-3 w-3" />
                            {row.expiringSoonCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Section: Recent File Activity & Recent Permission Changes */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">Recent File Activity</h2>
            </div>
            <Link
              href="/admin/drive-management/activity"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              View All Activity
            </Link>
          </div>

          {loading ? (
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : !data || data.recentFileActivity.length === 0 ? (
            <EmptyState
              title="No recent file activity"
              description="Folder creations, uploads, downloads, and deletions recorded on the server will appear here."
            />
          ) : (
            <div className="space-y-2">
              {data.recentFileActivity.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9] border border-slate-200">
                        {item.action}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {item.targetLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {item.actorName}
                      {item.clientName ? ` · ${item.clientName}` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {formatTimestamp(item.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">Recent Permission Changes</h2>
            </div>
            <Link
              href="/admin/drive-management/permissions"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              Permission Matrix
            </Link>
          </div>

          {loading ? (
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : !data || data.recentPermissionChanges.length === 0 ? (
            <EmptyState
              title="No permission changes recorded"
              description="Server-audited folder grants, revocations, and access request approvals will appear here."
            />
          ) : (
            <div className="space-y-2">
              {data.recentPermissionChanges.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 border border-slate-200">
                        {item.action}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {item.targetLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      By {item.actorName}
                      {item.clientName ? ` · ${item.clientName}` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {formatTimestamp(item.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* All 10 Drive Management Pages Index */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Drive Management Modules &amp; Rollout Status
          </h2>
          <span className="text-[11px] text-slate-500">Default-deny RBAC · Server-enforced</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {DRIVE_MANAGEMENT_ROUTES.map((route) => (
            <Link
              key={route.key}
              href={route.href}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 transition-colors hover:border-[#635BDB]/40 hover:bg-white"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {route.label}
                </span>
                <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Active
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-2">{route.summary}</p>
            </Link>
          ))}
        </div>
      </section>
        </>
      )}
    </div>
  );
}
