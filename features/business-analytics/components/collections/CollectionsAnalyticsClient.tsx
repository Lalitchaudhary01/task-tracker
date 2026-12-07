'use client';

import React, { useMemo, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Download,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportRevenueCollectionsCsvAction,
  getCollectionsAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  CollectionsAnalyticsDTO,
  RevenueCollectionsExportDataset,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

const PaymentAndRefundAnalysisPanel = dynamic(
  () =>
    import('../revenue/PaymentAndRefundAnalysisPanel').then(
      (m) => m.PaymentAndRefundAnalysisPanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-50/70" />
    ),
  }
);

interface CollectionsAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: CollectionsAnalyticsDTO;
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

export function CollectionsAnalyticsClient({
  context,
  initialData,
}: CollectionsAnalyticsClientProps) {
  const [data, setData] = useState<CollectionsAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [activeTab, setActiveTab] = useState<
    'CLIENTS' | 'OVERDUE' | 'UPCOMING' | 'PROJECTS' | 'REFUNDS'
  >('CLIENTS');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'OVERDUE' | 'UPCOMING' | 'SETTLED'
  >('ALL');
  const [page, setPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getCollectionsAnalyticsAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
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

  const handleExport = async (dataset: RevenueCollectionsExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportRevenueCollectionsCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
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

  const monthlyMax = useMemo(() => {
    return Math.max(
      1,
      ...data.monthlyCollectionTrend.map((m) => m.collectedNetPaise)
    );
  }, [data.monthlyCollectionTrend]);

  const ageingMax = useMemo(() => {
    return Math.max(1, ...data.ageingBuckets.map((b) => b.amountPaise));
  }, [data.ageingBuckets]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.byClient.filter((c) => {
      if (statusFilter !== 'ALL' && c.collectionStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.clientCode.toLowerCase().includes(q) ||
        c.projectNames.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [data.byClient, search, statusFilter]);

  const filteredOverdue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.overdueInstallments.filter(
      (r) =>
        !q ||
        r.clientName.toLowerCase().includes(q) ||
        r.installmentReference.toLowerCase().includes(q) ||
        r.scheduleReference.toLowerCase().includes(q)
    );
  }, [data.overdueInstallments, search]);

  const filteredUpcoming = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.upcomingInstallments.filter(
      (r) =>
        !q ||
        r.clientName.toLowerCase().includes(q) ||
        r.installmentReference.toLowerCase().includes(q) ||
        r.scheduleReference.toLowerCase().includes(q)
    );
  }, [data.upcomingInstallments, search]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.byProject.filter(
      (p) =>
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q)
    );
  }, [data.byProject, search]);

  const filteredRefunds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.recentRefunds.filter(
      (r) =>
        !q ||
        r.clientName.toLowerCase().includes(q) ||
        r.refundReference.toLowerCase().includes(q) ||
        r.scheduleReference.toLowerCase().includes(q)
    );
  }, [data.recentRefunds, search]);

  const activeCount =
    activeTab === 'CLIENTS'
      ? filteredClients.length
      : activeTab === 'OVERDUE'
        ? filteredOverdue.length
        : activeTab === 'UPCOMING'
          ? filteredUpcoming.length
          : activeTab === 'PROJECTS'
            ? filteredProjects.length
            : filteredRefunds.length;
  const totalPages = Math.max(1, Math.ceil(activeCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections & Receivables Analytics"
        subtitle={`Ageing buckets, installment due tracking, verification queues, and client collection posture for ${context.workspaceName}.`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <Wallet className="h-3 w-3" />
            Receivables MIS
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.canExportReports && (
              <>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('PAYMENT_AGEING')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Ageing CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('OUTSTANDING_PAYMENTS')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Outstanding CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('CLIENT_COLLECTIONS')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Client CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('REFUND_REPORT')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Refunds CSV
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

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-[#5249C9]" />
              <select
                aria-label="Collections trend date range"
                value={preset}
                disabled={isPending}
                onChange={(e) => {
                  const next = e.target.value as AnalyticsDateRangePreset;
                  setPreset(next);
                  if (next !== 'CUSTOM') refreshData({ nextPreset: next });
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
                    })
                  }
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            As of <strong className="text-slate-800">{data.todayIso}</strong> •
            Trend window: {data.dateRange.startDate} → {data.dateRange.endDate}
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
          {/* 8 Collection KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.kpis.map((card) => (
              <Phase3KpiCard
                key={card.id}
                card={card}
                currency={data.currency}
              />
            ))}
          </div>

          {/* Ageing Analysis + Monthly Trend + Payment Status */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* Ageing Buckets */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Outstanding Receivable Ageing Analysis
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Calculated using actual installment due dates minus lifetime
                    net verified/captured allocations less processed refunds.
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {data.ageingBuckets.map((bucket) => {
                  const pctBar =
                    bucket.amountPaise > 0
                      ? Math.max(
                          4,
                          Math.round((bucket.amountPaise / ageingMax) * 100)
                        )
                      : 0;
                  const barColor =
                    bucket.tone === 'rose'
                      ? 'bg-rose-500'
                      : bucket.tone === 'amber'
                        ? 'bg-amber-500'
                        : 'bg-[#635BDB]';

                  return (
                    <div key={bucket.bucket}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {bucket.label}{' '}
                          <span className="text-slate-400">
                            ({bucket.installmentCount} installment
                            {bucket.installmentCount === 1 ? '' : 's'})
                          </span>
                        </span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatInrCurrencyPaise(
                            bucket.amountPaise,
                            data.currency
                          )}{' '}
                          <span className="font-normal text-slate-500">
                            ({bucket.percentOfOutstanding.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Monthly Collection Trend Mini-Chart */}
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Monthly Net Collections Trend
                </h3>
                {data.monthlyCollectionTrend.every(
                  (m) => m.collectedNetPaise === 0
                ) ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No realized net collections inside this date range.
                  </p>
                ) : (
                  <div className="mt-3 flex items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/40 px-3 pt-4 pb-2.5 h-36">
                    {data.monthlyCollectionTrend.map((m) => {
                      const h = Math.max(
                        m.collectedNetPaise > 0 ? 6 : 0,
                        Math.round((m.collectedNetPaise / monthlyMax) * 100)
                      );
                      return (
                        <div
                          key={m.bucketKey}
                          className="flex flex-1 flex-col items-center justify-end h-full"
                          title={`${m.label}: ${formatInrCurrencyPaise(
                            m.collectedNetPaise,
                            data.currency
                          )}`}
                        >
                          <div
                            className="w-full max-w-[30px] rounded-t-sm bg-emerald-500"
                            style={{ height: `${h * 0.72}%` }}
                          />
                          <span className="mt-1.5 text-[10px] text-slate-600 truncate max-w-full">
                            {m.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Payment Status Distribution */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Payment Status Distribution
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Overall workspace billing & verification composition.
              </p>
              <div className="mt-4 space-y-3">
                {data.collectionStatusDistribution.map((st) => {
                  const barTone =
                    st.tone === 'emerald'
                      ? 'bg-emerald-500'
                      : st.tone === 'rose'
                        ? 'bg-rose-500'
                        : st.tone === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-[#635BDB]';
                  return (
                    <div key={st.key}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {st.label}
                        </span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatInrCurrencyPaise(
                            st.amountPaise ?? 0,
                            data.currency
                          )}
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${barTone}`}
                          style={{ width: `${Math.min(100, st.percent)}%` }}
                        />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {st.percent.toFixed(1)}%
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Payment Channel & Refund Analytics */}
          <PaymentAndRefundAnalysisPanel
            currency={data.currency}
            channelStatuses={data.channelStatuses}
            refundSummary={data.refundSummary}
          />

          {/* Interactive Collections Tables */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['CLIENTS', `Client Analysis (${data.byClient.length})`],
                    [
                      'OVERDUE',
                      `Overdue Installments (${data.overdueInstallments.length})`,
                    ],
                    [
                      'UPCOMING',
                      `Upcoming 30d Dues (${data.upcomingInstallments.length})`,
                    ],
                    ['PROJECTS', `By Project (${data.byProject.length})`],
                    ['REFUNDS', `Refunds (${data.recentRefunds.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setActiveTab(key);
                      setPage(1);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      activeTab === key
                        ? 'bg-indigo-50 text-[#5249C9]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'CLIENTS' && (
                  <select
                    aria-label="Filter client collection status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(
                        e.target.value as
                          | 'ALL'
                          | 'OVERDUE'
                          | 'UPCOMING'
                          | 'SETTLED'
                      );
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="OVERDUE">Overdue</option>
                    <option value="UPCOMING">Upcoming</option>
                    <option value="SETTLED">Settled</option>
                  </select>
                )}

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search client or ref..."
                    className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#635BDB]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {activeTab === 'CLIENTS' && (
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Client</th>
                      <th className="pb-2.5 pr-4">Projects</th>
                      <th className="pb-2.5 pr-4">Scheduled</th>
                      <th className="pb-2.5 pr-4">Collected</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
                      <th className="pb-2.5 pr-4">Overdue</th>
                      <th className="pb-2.5 pr-4">Next Due</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredClients
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.clientId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.clientName}{' '}
                            <span className="text-slate-400">
                              ({row.clientCode})
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-slate-600 max-w-[160px] truncate">
                            {row.projectNames.length > 0
                              ? row.projectNames.join(', ')
                              : '—'}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.totalScheduledPaise,
                              data.currency
                            )}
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
                          <td className="py-3 pr-4 font-medium text-rose-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.overduePaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.nextDueDate ?? '—'}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                row.collectionStatus === 'OVERDUE'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : row.collectionStatus === 'SETTLED'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-indigo-50 text-[#5249C9] border border-indigo-200'
                              }`}
                            >
                              {row.collectionStatus}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            {row.drilldownHref ? (
                              <Link
                                href={row.drilldownHref}
                                className="inline-flex items-center gap-1 font-medium text-[#5249C9] hover:underline"
                              >
                                Finance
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

              {(activeTab === 'OVERDUE' || activeTab === 'UPCOMING') && (
                <table className="w-full min-w-[740px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Installment</th>
                      <th className="pb-2.5 pr-4">Client</th>
                      <th className="pb-2.5 pr-4">Due Date</th>
                      <th className="pb-2.5 pr-4">
                        {activeTab === 'OVERDUE' ? 'Days Overdue' : 'Status'}
                      </th>
                      <th className="pb-2.5 pr-4">Scheduled</th>
                      <th className="pb-2.5 pr-4">Net Paid</th>
                      <th className="pb-2.5 pr-4">Remaining</th>
                      <th className="pb-2.5 text-right">Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(activeTab === 'OVERDUE'
                      ? filteredOverdue
                      : filteredUpcoming
                    )
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.installmentId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            <div>{row.installmentReference}</div>
                            <div className="text-[11px] font-normal text-slate-400">
                              {row.scheduleReference}
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            {row.clientName}{' '}
                            {row.activeDispute && (
                              <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                                <AlertCircle className="h-2.5 w-2.5" />
                                Dispute
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.dueDate}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {activeTab === 'OVERDUE' ? (
                              <span className="font-semibold text-rose-700">
                                {row.daysOverdue}d overdue
                              </span>
                            ) : (
                              row.effectiveStatus
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.scheduledPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 text-emerald-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.netPaidPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4 font-semibold text-slate-900 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.remainingPaise,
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
              )}

              {activeTab === 'PROJECTS' && (
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Project</th>
                      <th className="pb-2.5 pr-4">Scheduled</th>
                      <th className="pb-2.5 pr-4">Net Collected</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
                      <th className="pb-2.5 pr-4">Overdue</th>
                      <th className="pb-2.5">Collection Rate</th>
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
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.bookedPaise,
                              data.currency
                            )}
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
                          <td className="py-3 pr-4 text-rose-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.overduePaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 tabular-nums">
                            {row.collectionRatePercent !== null
                              ? `${row.collectionRatePercent.toFixed(1)}%`
                              : 'Unavailable'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'REFUNDS' && (
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Refund Ref</th>
                      <th className="pb-2.5 pr-4">Client</th>
                      <th className="pb-2.5 pr-4">Schedule</th>
                      <th className="pb-2.5 pr-4">Amount</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 pr-4">Requested</th>
                      <th className="pb-2.5">Processed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRefunds
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.refundId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.refundReference}
                          </td>
                          <td className="py-3 pr-4">{row.clientName}</td>
                          <td className="py-3 pr-4">{row.scheduleReference}</td>
                          <td className="py-3 pr-4 font-semibold text-rose-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.amountPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.requestedDate}
                          </td>
                          <td className="py-3 tabular-nums">
                            {row.processedDate ?? '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {activeCount === 0 && (
                <EmptyState
                  className="mt-4 py-8"
                  title="No matching collection records"
                  description="Adjust your search term or status filter to inspect records."
                />
              )}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>
                  Page {safePage} of {totalPages} ({activeCount} rows)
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
