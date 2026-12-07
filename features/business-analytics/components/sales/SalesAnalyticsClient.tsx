'use client';

import React, { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Download,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportSalesEmployeeCsvAction,
  getSalesAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  Phase4ExportDataset,
  SalesAnalyticsDTO,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

interface SalesAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: SalesAnalyticsDTO;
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

const PAGE_SIZE = 8;

export function SalesAnalyticsClient({
  context,
  initialData,
}: SalesAnalyticsClientProps) {
  const [data, setData] = useState<SalesAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [comparePrev, setComparePrev] = useState(
    initialData.dateRange.comparePreviousPeriod
  );
  const [chartMetric, setChartMetric] = useState<
    'BOOKED_COLLECTED' | 'CLIENT_ACQUISITION'
  >('BOOKED_COLLECTED');
  const [activeTab, setActiveTab] = useState<'CLIENTS' | 'PROJECTS'>('CLIENTS');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'BOOKED' | 'COLLECTED' | 'OUTSTANDING'>(
    'BOOKED'
  );
  const [page, setPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
    nextCompare: boolean;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getSalesAnalyticsAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
          comparePreviousPeriod: params.nextCompare,
        },
      });
      if (res.success) {
        setData(res.data);
        setCustomStart(res.data.dateRange.startDate);
        setCustomEnd(res.data.dateRange.endDate);
        setPage(1);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExport = async (dataset: Phase4ExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportSalesEmployeeCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
          comparePreviousPeriod: comparePrev,
        },
      });
      if (res.success) {
        triggerBrowserCsvDownload(res.data.csvContent, res.data.fileName);
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setExporting(false);
    }
  };

  const maxBookedOrCollected = useMemo(() => {
    return Math.max(
      1,
      ...data.monthlyTrend.map((m) => Math.max(m.bookedPaise, m.collectedNetPaise))
    );
  }, [data.monthlyTrend]);

  const maxNewClients = useMemo(() => {
    return Math.max(1, ...data.monthlyTrend.map((m) => m.newClients));
  }, [data.monthlyTrend]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.clientContributions.filter(
      (c) =>
        !q ||
        c.clientName.toLowerCase().includes(q) ||
        c.clientCode.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'COLLECTED') {
        return b.collectedNetInPeriodPaise - a.collectedNetInPeriodPaise;
      }
      if (sortBy === 'OUTSTANDING') {
        return b.outstandingPaise - a.outstandingPaise;
      }
      return b.bookedInPeriodPaise - a.bookedInPeriodPaise;
    });
  }, [data.clientContributions, search, sortBy]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.projectPerformance.filter(
      (p) =>
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'COLLECTED') return b.collectedNetPaise - a.collectedNetPaise;
      if (sortBy === 'OUTSTANDING') return b.outstandingPaise - a.outstandingPaise;
      return b.bookedPaise - a.bookedPaise;
    });
  }, [data.projectPerformance, search, sortBy]);

  const activeRowsCount =
    activeTab === 'CLIENTS' ? filteredClients.length : filteredProjects.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Analytics"
        subtitle={`Client acquisition, deal bookings, and client/project revenue contribution for ${context.workspaceName}.`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <TrendingUp className="h-3 w-3" />
            Commercial & Clients
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.canExportReports && (
              <>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('SALES_SUMMARY')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Summary CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('CLIENT_REVENUE_CONTRIBUTION')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Clients CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('PROJECT_REVENUE')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Projects CSV
                </button>
              </>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextCompare: comparePrev,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        }
      />

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-[#5249C9]" />
              <select
                aria-label="Sales analytics date preset"
                value={preset}
                disabled={isPending}
                onChange={(e) => {
                  const next = e.target.value as AnalyticsDateRangePreset;
                  setPreset(next);
                  if (next !== 'CUSTOM') {
                    refreshData({
                      nextPreset: next,
                      nextCompare: comparePrev,
                    });
                  }
                }}
                className="bg-transparent font-medium text-slate-800 outline-none"
              >
                {PRESET_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            {preset === 'CUSTOM' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    refreshData({
                      nextPreset: 'CUSTOM',
                      nextStart: customStart,
                      nextEnd: customEnd,
                      nextCompare: comparePrev,
                    })
                  }
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white"
                >
                  Apply
                </button>
              </div>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={comparePrev}
                onChange={(e) => {
                  const next = e.target.checked;
                  setComparePrev(next);
                  refreshData({
                    nextPreset: preset,
                    nextStart: customStart,
                    nextEnd: customEnd,
                    nextCompare: next,
                  });
                }}
                className="h-3.5 w-3.5 rounded accent-[#635BDB]"
              />
              Compare previous period
            </label>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {data.dateRange.startDate} → {data.dateRange.endDate}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {isPending ? (
        <ExecutiveDashboardSkeleton />
      ) : (
        <>
          {/* 7 Supported Sales KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.kpis.map((card) => (
              <Phase3KpiCard
                key={card.id}
                card={card}
                currency={data.currency}
              />
            ))}
          </div>

          {/* Monthly Sales Performance Charts + Active vs Archived Clients */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Monthly Sales & Client Acquisition Performance
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Derived from DriveClient onboarding dates, PaymentSchedules,
                    and realized Finance receipts.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setChartMetric('BOOKED_COLLECTED')}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      chartMetric === 'BOOKED_COLLECTED'
                        ? 'bg-white text-[#5249C9] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Booked vs Collected
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('CLIENT_ACQUISITION')}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      chartMetric === 'CLIENT_ACQUISITION'
                        ? 'bg-white text-[#5249C9] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Client Acquisition
                  </button>
                </div>
              </div>

              {data.monthlyTrend.length === 0 ? (
                <EmptyState
                  className="mt-4 py-10"
                  title="No monthly trend data in range"
                  description="Adjust the selected date range to view monthly sales activity."
                />
              ) : (
                <div className="mt-4 flex items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/40 px-4 pt-6 pb-3 h-56 overflow-x-auto">
                  {data.monthlyTrend.map((m) => {
                    if (chartMetric === 'CLIENT_ACQUISITION') {
                      const h = Math.max(
                        m.newClients > 0 ? 8 : 0,
                        Math.round((m.newClients / maxNewClients) * 100)
                      );
                      return (
                        <div
                          key={m.monthKey}
                          className="flex flex-1 min-w-[44px] flex-col items-center justify-end h-full"
                          title={`${m.monthLabel}: ${m.newClients} new (${m.cumulativeActiveClients} total)`}
                        >
                          <span className="mb-1 text-[10px] font-semibold text-slate-700 tabular-nums">
                            {m.newClients}
                          </span>
                          <div
                            className="w-6 rounded-t-sm bg-[#635BDB]"
                            style={{ height: `${h * 0.72}%` }}
                          />
                          <span className="mt-1.5 text-[10px] text-slate-600 truncate">
                            {m.monthLabel}
                          </span>
                        </div>
                      );
                    }

                    const hb = Math.max(
                      m.bookedPaise > 0 ? 6 : 0,
                      Math.round((m.bookedPaise / maxBookedOrCollected) * 100)
                    );
                    const hc = Math.max(
                      m.collectedNetPaise > 0 ? 6 : 0,
                      Math.round(
                        (m.collectedNetPaise / maxBookedOrCollected) * 100
                      )
                    );
                    return (
                      <div
                        key={m.monthKey}
                        className="flex flex-1 min-w-[48px] flex-col items-center justify-end h-full"
                        title={`${m.monthLabel}: Booked ${formatInrCurrencyPaise(
                          m.bookedPaise,
                          data.currency
                        )} • Collected ${formatInrCurrencyPaise(
                          m.collectedNetPaise,
                          data.currency
                        )}`}
                      >
                        <div className="flex items-end gap-1 h-36">
                          <div
                            className="w-3 rounded-t-sm bg-[#635BDB]"
                            style={{ height: `${hb}%` }}
                          />
                          <div
                            className="w-3 rounded-t-sm bg-emerald-500"
                            style={{ height: `${hc}%` }}
                          />
                        </div>
                        <span className="mt-1.5 text-[10px] text-slate-600 truncate">
                          {m.monthLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Client Status + CRM/Telecaller Unavailable Notice */}
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Client Portfolio Status
                </h2>
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700 font-medium">
                      Active Clients
                    </span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {data.clientStatusBreakdown.activeCount} (
                      {data.clientStatusBreakdown.activePercent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${data.clientStatusBreakdown.activePercent}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Archived Clients</span>
                    <span className="tabular-nums">
                      {data.clientStatusBreakdown.archivedCount}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    CRM & Telecaller Modules Unavailable
                  </h2>
                </div>
                <div className="mt-3 space-y-3">
                  {data.unavailableModules.map((mod) => (
                    <div
                      key={mod.module}
                      className="rounded-lg border border-amber-200/80 bg-white p-3 text-xs"
                    >
                      <p className="font-semibold text-slate-900">
                        {mod.module}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-amber-800">
                        {mod.reason}
                      </p>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600">
                        {mod.missingCapabilities.map((cap) => (
                          <li key={cap}>{cap}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Client Contribution & Project Performance Tables */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('CLIENTS');
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    activeTab === 'CLIENTS'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Client Revenue Contribution ({data.clientContributions.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('PROJECTS');
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    activeTab === 'PROJECTS'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Project Revenue & Collections ({data.projectPerformance.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search client or project..."
                    className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#635BDB]"
                  />
                </div>
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                  <select
                    aria-label="Sort sales table"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as 'BOOKED' | 'COLLECTED' | 'OUTSTANDING'
                      )
                    }
                    className="bg-transparent text-slate-700 outline-none"
                  >
                    <option value="BOOKED">Sort: Booked</option>
                    <option value="COLLECTED">Sort: Collected</option>
                    <option value="OUTSTANDING">Sort: Outstanding</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {activeTab === 'CLIENTS' ? (
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Client</th>
                      <th className="pb-2.5 pr-4">Booked (Period)</th>
                      <th className="pb-2.5 pr-4">Booked Share</th>
                      <th className="pb-2.5 pr-4">Collected (Period)</th>
                      <th className="pb-2.5 pr-4">Lifetime Booked</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
                      <th className="pb-2.5 text-right">Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredClients
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.clientId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            <div>
                              {row.clientName}{' '}
                              <span className="text-slate-400">
                                ({row.clientCode})
                              </span>
                            </div>
                            {row.industry && (
                              <div className="text-[11px] font-normal text-slate-500">
                                {row.industry}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.bookedInPeriodPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.bookedSharePercent.toFixed(1)}%
                          </td>
                          <td className="py-3 pr-4 font-medium text-emerald-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.collectedNetInPeriodPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.lifetimeBookedPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.outstandingPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 text-right">
                            {row.drilldownHref ? (
                              <Link
                                href={row.drilldownHref}
                                className="inline-flex items-center gap-1 font-medium text-[#5249C9] hover:underline"
                              >
                                Open
                                <ArrowUpRight className="h-3 w-3" />
                              </Link>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Project</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 pr-4">Booked (Period)</th>
                      <th className="pb-2.5 pr-4">Collected (Period)</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
                      <th className="pb-2.5 pr-4">Collection Rate</th>
                      <th className="pb-2.5 text-right">Drilldown</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProjects
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.projectId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.projectName}{' '}
                            <span className="text-slate-400">
                              ({row.projectCode})
                            </span>
                          </td>
                          <td className="py-3 pr-4">{row.projectStatus}</td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(row.bookedPaise, data.currency)}
                          </td>
                          <td className="py-3 pr-4 font-medium text-emerald-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.collectedNetPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.outstandingPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.collectionRatePercent !== null
                              ? `${row.collectionRatePercent.toFixed(1)}%`
                              : 'Unavailable'}
                          </td>
                          <td className="py-3 text-right">
                            {row.drilldownHref ? (
                              <Link
                                href={row.drilldownHref}
                                className="inline-flex items-center gap-1 font-medium text-[#5249C9] hover:underline"
                              >
                                Schedules
                                <ArrowUpRight className="h-3 w-3" />
                              </Link>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {activeRowsCount === 0 && (
                <EmptyState
                  className="mt-4 py-8"
                  title="No matching sales records"
                  description="Adjust your search filter or selected period."
                />
              )}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>
                  Page {safePage} of {totalPages} ({activeRowsCount} rows)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
