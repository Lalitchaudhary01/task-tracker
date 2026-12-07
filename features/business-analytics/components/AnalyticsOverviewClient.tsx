'use client';

import React, { useMemo, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { getExecutiveDashboardBundleAction } from '../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  ExecutiveDashboardBundleDTO,
} from '../types';
import { formatFiscalYearLabel } from '../utils';
import { BusinessPerformanceSection } from './executive/BusinessPerformanceSection';
import { DataSourceReadinessPanel } from './executive/DataSourceReadinessPanel';
import { ExecutiveDashboardSkeleton } from './executive/ExecutiveDashboardSkeleton';
import { ExecutiveKpiCard } from './executive/ExecutiveKpiCard';
import { OperationalAlertsPanel } from './executive/OperationalAlertsPanel';

const RevenueTrendChart = dynamic(
  () => import('./executive/RevenueTrendChart').then((m) => m.RevenueTrendChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-slate-50/70" />
    ),
  }
);

interface AnalyticsOverviewClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialBundle: ExecutiveDashboardBundleDTO;
}

const PRESET_OPTIONS: Array<{ value: AnalyticsDateRangePreset; label: string }> = [
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'THIS_QUARTER', label: 'This quarter' },
  { value: 'THIS_FY', label: 'This financial year (Apr–Mar)' },
  { value: 'CUSTOM', label: 'Custom date range' },
];

function formatTimestampInTimezone(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function AnalyticsOverviewClient({
  context,
  initialBundle,
}: AnalyticsOverviewClientProps) {
  const [bundle, setBundle] = useState<ExecutiveDashboardBundleDTO>(initialBundle);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialBundle.kpis.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialBundle.kpis.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialBundle.kpis.dateRange.endDate);
  const [comparePrev, setComparePrev] = useState(
    initialBundle.kpis.dateRange.comparePreviousPeriod
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const permSet = useMemo(
    () => new Set(context.grantedPermissions),
    [context.grantedPermissions]
  );

  const dateRange = bundle.kpis.dateRange;
  const timezone = bundle.readiness.readiness.timezone;

  const fetchUpdatedDashboard = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
    nextCompare: boolean;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getExecutiveDashboardBundleAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? {
                startDate: params.nextStart,
                endDate: params.nextEnd,
              }
            : {}),
          comparePreviousPeriod: params.nextCompare,
        },
      });
      if (res.success) {
        setBundle(res.data);
        setCustomStart(res.data.kpis.dateRange.startDate);
        setCustomEnd(res.data.kpis.dateRange.endDate);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handlePresetChange = (nextPreset: AnalyticsDateRangePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== 'CUSTOM') {
      fetchUpdatedDashboard({
        nextPreset,
        nextCompare: comparePrev,
      });
    }
  };

  const handleCompareToggle = (checked: boolean) => {
    setComparePrev(checked);
    fetchUpdatedDashboard({
      nextPreset: preset,
      nextStart: customStart,
      nextEnd: customEnd,
      nextCompare: checked,
    });
  };

  const handleCustomApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStart || !customEnd || customStart > customEnd) {
      setErrorMsg('Please select a valid Start Date on or before End Date.');
      return;
    }
    fetchUpdatedDashboard({
      nextPreset: 'CUSTOM',
      nextStart: customStart,
      nextEnd: customEnd,
      nextCompare: comparePrev,
    });
  };

  const handleRefresh = () => {
    fetchUpdatedDashboard({
      nextPreset: preset,
      nextStart: customStart,
      nextEnd: customEnd,
      nextCompare: comparePrev,
    });
  };

  return (
    <div className="space-y-6">
      {/* A. Dashboard Header */}
      <PageHeader
        title="Business Analytics & MIS"
        subtitle={`Welcome back, ${context.userName} (${context.roleTitle}) — live executive performance for ${bundle.readiness.readiness.workspaceName}.`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <ShieldCheck className="h-3 w-3" />
            Executive Overview
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {permSet.has('analytics.settings.manage') && (
              <Link
                href="/analytics/settings"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Analytics Settings
              </Link>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              />
              {isPending ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        }
      />

      {/* Filter & Period Controls Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-[#5249C9]" />
              <select
                aria-label="Analytics date range preset"
                value={preset}
                disabled={isPending}
                onChange={(e) =>
                  handlePresetChange(e.target.value as AnalyticsDateRangePreset)
                }
                className="bg-transparent font-medium text-slate-800 outline-none"
              >
                {PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {preset === 'CUSTOM' && (
              <form
                onSubmit={handleCustomApply}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  type="date"
                  aria-label="Custom start date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-[#635BDB]"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="Custom end date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-[#635BDB]"
                />
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Apply
                </button>
              </form>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={comparePrev}
                disabled={isPending}
                onChange={(e) => handleCompareToggle(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#635BDB]"
              />
              Compare previous period
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>
              Active Window:{' '}
              <strong className="font-medium text-slate-800 tabular-nums">
                {dateRange.startDate} → {dateRange.endDate}
              </strong>
            </span>
            {dateRange.comparePreviousPeriod &&
              dateRange.previousStartDate &&
              dateRange.previousEndDate && (
                <span>
                  Previous:{' '}
                  <strong className="font-medium text-slate-700 tabular-nums">
                    {dateRange.previousStartDate} → {dateRange.previousEndDate}
                  </strong>
                </span>
              )}
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Updated {formatTimestampInTimezone(bundle.kpis.generatedAt, timezone)}
            </span>
          </div>
        </div>

        <p className="mt-2.5 text-[11px] text-slate-500">
          Currency: <strong>{bundle.kpis.currency}</strong> • Timezone:{' '}
          <code>{timezone}</code> • Fiscal Calendar:{' '}
          {formatFiscalYearLabel(bundle.readiness.readiness.fiscalYearStartMonth)}
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {isPending ? (
        <ExecutiveDashboardSkeleton />
      ) : (
        <>
          {/* B. Executive KPI Cards (12) */}
          <section aria-label="Executive KPI Summary">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {bundle.kpis.cards.map((card) => (
                <ExecutiveKpiCard
                  key={card.id}
                  card={card}
                  currency={bundle.kpis.currency}
                />
              ))}
            </div>
          </section>

          {/* C. Revenue Overview & Collection Status */}
          <section aria-label="Revenue Overview">
            <RevenueTrendChart
              trend={bundle.revenueTrend}
              canLinkRevenue={
                context.isMainAdmin || permSet.has('analytics.revenue.view')
              }
              canLinkCollections={
                context.isMainAdmin || permSet.has('analytics.collections.view')
              }
            />
          </section>

          {/* D. Business Performance (Clients, Projects, Tasks, Employees) */}
          <section aria-label="Business Performance">
            <BusinessPerformanceSection
              clientOverview={bundle.clientOverview}
              projectTaskOverview={bundle.projectTaskOverview}
              employeeOverview={bundle.employeeOverview}
              grantedPermissions={context.grantedPermissions}
            />
          </section>

          {/* E. Operational Alerts */}
          <section aria-label="Operational Alerts">
            <OperationalAlertsPanel alertsData={bundle.alerts} />
          </section>

          {/* F. Data Source Readiness */}
          <section aria-label="Data Source Readiness">
            <DataSourceReadinessPanel readiness={bundle.readiness} />
          </section>

          {/* Confidentiality Boundary Footer */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-medium text-slate-800">
                <Lock className="h-3.5 w-3.5 text-rose-600" />
                Zero-Knowledge Vault & Confidential HR Boundaries Enforced
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                <span>Password Vault: Permanently Excluded</span>
                <span>
                  HR Salary Docs:{' '}
                  {context.confidentialBoundaries.canReadSalaryDocuments
                    ? 'Permitted'
                    : 'Blocked'}
                </span>
                <span>
                  Offboarding Reasons:{' '}
                  {context.confidentialBoundaries.canReadOffboardingReasons
                    ? 'Permitted'
                    : 'Masked'}
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
