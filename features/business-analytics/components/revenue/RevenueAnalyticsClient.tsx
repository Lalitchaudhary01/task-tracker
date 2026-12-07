'use client';

import React, { useMemo, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Download,
  IndianRupee,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportRevenueCollectionsCsvAction,
  getRevenueAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  RevenueAnalyticsDTO,
  RevenueBucketPointDTO,
  RevenueCollectionsExportDataset,
  RevenueTrendGranularity,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from './Phase3KpiCard';

const PaymentAndRefundAnalysisPanel = dynamic(
  () =>
    import('./PaymentAndRefundAnalysisPanel').then(
      (m) => m.PaymentAndRefundAnalysisPanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-50/70" />
    ),
  }
);

interface RevenueAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: RevenueAnalyticsDTO;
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

const GRANULARITY_OPTIONS: Array<{
  value: RevenueTrendGranularity;
  label: string;
}> = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
];

const PAGE_SIZE = 8;

export function RevenueAnalyticsClient({
  context,
  initialData,
}: RevenueAnalyticsClientProps) {
  const [data, setData] = useState<RevenueAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [granularity, setGranularity] = useState<RevenueTrendGranularity>(
    initialData.granularity
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [comparePrev, setComparePrev] = useState(
    initialData.dateRange.comparePreviousPeriod
  );
  const [chartMode, setChartMode] = useState<'BOOKED_VS_NET' | 'GROSS_VS_NET'>(
    'BOOKED_VS_NET'
  );
  const [hoveredBucket, setHoveredBucket] =
    useState<RevenueBucketPointDTO | null>(null);

  const [breakdownTab, setBreakdownTab] = useState<
    'CLIENT' | 'PROJECT' | 'SERVICE' | 'FISCAL_YEAR'
  >('CLIENT');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'COLLECTED' | 'BOOKED' | 'OUTSTANDING'>(
    'COLLECTED'
  );
  const [page, setPage] = useState(1);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextGranularity: RevenueTrendGranularity;
    nextStart?: string;
    nextEnd?: string;
    nextCompare: boolean;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getRevenueAnalyticsAction({
        workspaceId: context.workspaceId,
        granularity: params.nextGranularity,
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

  const handleExport = async (dataset: RevenueCollectionsExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportRevenueCollectionsCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        granularity,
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

  const trendMaxPaise = useMemo(() => {
    return Math.max(
      1,
      ...data.trendPoints.map((pt) =>
        chartMode === 'BOOKED_VS_NET'
          ? Math.max(pt.bookedPaise, pt.collectedNetPaise)
          : Math.max(
              pt.collectedGrossPaise,
              pt.collectedNetPaise,
              pt.refundsProcessedPaise
            )
      )
    );
  }, [chartMode, data.trendPoints]);

  const fyMaxPaise = useMemo(() => {
    return Math.max(
      1,
      ...data.fyComparison.points.map((pt) =>
        Math.max(
          pt.currentFyNetCollectedPaise,
          pt.previousFyNetCollectedPaise,
          pt.currentFyBookedPaise
        )
      )
    );
  }, [data.fyComparison.points]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.byClient.filter(
      (c) =>
        !q ||
        c.clientName.toLowerCase().includes(q) ||
        c.clientCode.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'BOOKED') return b.bookedPaise - a.bookedPaise;
      if (sortBy === 'OUTSTANDING')
        return b.outstandingPaise - a.outstandingPaise;
      return b.collectedNetPaise - a.collectedNetPaise;
    });
  }, [data.byClient, search, sortBy]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.byProject.filter(
      (p) =>
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'BOOKED') return b.bookedPaise - a.bookedPaise;
      if (sortBy === 'OUTSTANDING')
        return b.outstandingPaise - a.outstandingPaise;
      return b.collectedNetPaise - a.collectedNetPaise;
    });
  }, [data.byProject, search, sortBy]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.byServiceCategory.filter(
      (s) => !q || s.serviceName.toLowerCase().includes(q)
    );
  }, [data.byServiceCategory, search]);

  const activeRowsCount =
    breakdownTab === 'CLIENT'
      ? filteredClients.length
      : breakdownTab === 'PROJECT'
        ? filteredProjects.length
        : breakdownTab === 'SERVICE'
          ? filteredServices.length
          : data.byFiscalYear.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue Analytics"
        subtitle={`Realized collections vs booked schedules across ${context.workspaceName} (${data.currency}).`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <IndianRupee className="h-3 w-3" />
            Finance Verified
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.canExportReports && (
              <>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('REVENUE_SUMMARY')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Summary CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('REVENUE_TRENDS')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Trends CSV
                </button>
              </>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                refreshData({
                  nextPreset: preset,
                  nextGranularity: granularity,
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
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-[#5249C9]" />
              <select
                aria-label="Revenue period preset"
                value={preset}
                disabled={isPending}
                onChange={(e) => {
                  const next = e.target.value as AnalyticsDateRangePreset;
                  setPreset(next);
                  if (next !== 'CUSTOM') {
                    refreshData({
                      nextPreset: next,
                      nextGranularity: granularity,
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
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#635BDB]"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#635BDB]"
                />
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    refreshData({
                      nextPreset: 'CUSTOM',
                      nextGranularity: granularity,
                      nextStart: customStart,
                      nextEnd: customEnd,
                      nextCompare: comparePrev,
                    })
                  }
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Apply
                </button>
              </div>
            )}

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {GRANULARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setGranularity(opt.value);
                    refreshData({
                      nextPreset: preset,
                      nextGranularity: opt.value,
                      nextStart: customStart,
                      nextEnd: customEnd,
                      nextCompare: comparePrev,
                    });
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    granularity === opt.value
                      ? 'bg-white text-[#5249C9] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={comparePrev}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setComparePrev(checked);
                  refreshData({
                    nextPreset: preset,
                    nextGranularity: granularity,
                    nextStart: customStart,
                    nextEnd: customEnd,
                    nextCompare: checked,
                  });
                }}
                className="h-3.5 w-3.5 rounded accent-[#635BDB]"
              />
              Compare previous period
            </label>
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Range:{' '}
            <strong className="text-slate-800">
              {data.dateRange.startDate} → {data.dateRange.endDate}
            </strong>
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
          {/* 9 Revenue KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.kpis.map((card) => (
              <Phase3KpiCard
                key={card.id}
                card={card}
                currency={data.currency}
              />
            ))}
          </div>

          {/* Multi-Granularity Revenue Trend Chart */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {granularity.charAt(0) + granularity.slice(1).toLowerCase()}{' '}
                  Revenue Trend ({data.currency})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Switch between Booked vs Net Collected and Gross Receipts vs
                  Refunds vs Net Collections.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMode('BOOKED_VS_NET')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    chartMode === 'BOOKED_VS_NET'
                      ? 'bg-white text-[#5249C9] shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Booked vs Collected
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('GROSS_VS_NET')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    chartMode === 'GROSS_VS_NET'
                      ? 'bg-white text-[#5249C9] shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Gross / Refunds / Net
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-600">
                {chartMode === 'BOOKED_VS_NET' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#635BDB]" />
                      Booked Revenue
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                      Net Collected
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#635BDB]" />
                      Gross Receipts
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                      Processed Refunds
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                      Net Collected
                    </span>
                  </>
                )}
              </div>
              {hoveredBucket && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 tabular-nums">
                  <strong>{hoveredBucket.label}:</strong> Booked{' '}
                  {formatInrCurrencyPaise(hoveredBucket.bookedPaise, data.currency)}{' '}
                  • Gross{' '}
                  {formatInrCurrencyPaise(
                    hoveredBucket.collectedGrossPaise,
                    data.currency
                  )}{' '}
                  • Refunds{' '}
                  {formatInrCurrencyPaise(
                    hoveredBucket.refundsProcessedPaise,
                    data.currency
                  )}{' '}
                  • Net{' '}
                  {formatInrCurrencyPaise(
                    hoveredBucket.collectedNetPaise,
                    data.currency
                  )}
                </div>
              )}
            </div>

            {data.trendPoints.every(
              (p) =>
                p.bookedPaise === 0 &&
                p.collectedGrossPaise === 0 &&
                p.refundsProcessedPaise === 0
            ) ? (
              <EmptyState
                className="mt-4 py-10"
                title="No revenue activity in selected range"
                description="No payment schedules, verified receipts, captured transactions, or processed refunds occurred inside this window."
              />
            ) : (
              <div className="mt-4 overflow-x-auto pb-1">
                <div className="flex min-w-[520px] items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/40 px-4 pt-6 pb-3 h-56">
                  {data.trendPoints.slice(-24).map((pt) => {
                    const h1 = Math.max(
                      pt.bookedPaise > 0 ? 4 : 0,
                      Math.round((pt.bookedPaise / trendMaxPaise) * 100)
                    );
                    const hGross = Math.max(
                      pt.collectedGrossPaise > 0 ? 4 : 0,
                      Math.round((pt.collectedGrossPaise / trendMaxPaise) * 100)
                    );
                    const hRef = Math.max(
                      pt.refundsProcessedPaise > 0 ? 4 : 0,
                      Math.round(
                        (pt.refundsProcessedPaise / trendMaxPaise) * 100
                      )
                    );
                    const hNet = Math.max(
                      pt.collectedNetPaise > 0 ? 4 : 0,
                      Math.round((pt.collectedNetPaise / trendMaxPaise) * 100)
                    );

                    return (
                      <button
                        key={pt.bucketKey}
                        type="button"
                        onMouseEnter={() => setHoveredBucket(pt)}
                        onFocus={() => setHoveredBucket(pt)}
                        onMouseLeave={() => setHoveredBucket(null)}
                        className="flex flex-1 flex-col items-center justify-end h-full outline-none"
                        aria-label={`${pt.label}: Net Collected ${formatInrCurrencyPaise(
                          pt.collectedNetPaise,
                          data.currency
                        )}`}
                      >
                        <div className="flex w-full items-end justify-center gap-1 h-36">
                          {chartMode === 'BOOKED_VS_NET' ? (
                            <>
                              <div
                                className="w-3 rounded-t-sm bg-[#635BDB]"
                                style={{ height: `${h1}%` }}
                              />
                              <div
                                className="w-3 rounded-t-sm bg-emerald-500"
                                style={{ height: `${hNet}%` }}
                              />
                            </>
                          ) : (
                            <>
                              <div
                                className="w-2.5 rounded-t-sm bg-[#635BDB]"
                                style={{ height: `${hGross}%` }}
                              />
                              <div
                                className="w-2.5 rounded-t-sm bg-rose-500"
                                style={{ height: `${hRef}%` }}
                              />
                              <div
                                className="w-2.5 rounded-t-sm bg-emerald-500"
                                style={{ height: `${hNet}%` }}
                              />
                            </>
                          )}
                        </div>
                        <span className="mt-2 max-w-[60px] truncate text-[10px] font-medium text-slate-600">
                          {pt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Financial Year (Apr-Mar) Comparison + Scheduled Receivable Forecast */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Financial Year Net Collection Comparison (April–March)
                  </h2>
                  <p className="text-xs text-slate-500">
                    {data.fyComparison.currentFyLabel} vs{' '}
                    {data.fyComparison.previousFyLabel} monthly net collected cash.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    {data.fyComparison.currentFyLabel}:{' '}
                    <strong>
                      {formatInrCurrencyPaise(
                        data.fyComparison.currentFyTotals.netCollectedPaise,
                        data.currency,
                        { compact: true }
                      )}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
                    {data.fyComparison.previousFyLabel}:{' '}
                    <strong>
                      {formatInrCurrencyPaise(
                        data.fyComparison.previousFyTotals.netCollectedPaise,
                        data.currency,
                        { compact: true }
                      )}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/40 px-3 pt-5 pb-3 h-48">
                {data.fyComparison.points.map((pt) => {
                  const currH = Math.max(
                    pt.currentFyNetCollectedPaise > 0 ? 4 : 0,
                    Math.round((pt.currentFyNetCollectedPaise / fyMaxPaise) * 100)
                  );
                  const prevH = Math.max(
                    pt.previousFyNetCollectedPaise > 0 ? 4 : 0,
                    Math.round((pt.previousFyNetCollectedPaise / fyMaxPaise) * 100)
                  );
                  return (
                    <div
                      key={pt.monthIndex}
                      className="flex flex-1 flex-col items-center justify-end h-full"
                      title={`${pt.monthShortLabel}: ${data.fyComparison.currentFyLabel} ${formatInrCurrencyPaise(
                        pt.currentFyNetCollectedPaise,
                        data.currency
                      )} vs ${data.fyComparison.previousFyLabel} ${formatInrCurrencyPaise(
                        pt.previousFyNetCollectedPaise,
                        data.currency
                      )}`}
                    >
                      <div className="flex items-end gap-1 h-32">
                        <div
                          className="w-2.5 rounded-t-sm bg-slate-300"
                          style={{ height: `${prevH}%` }}
                        />
                        <div
                          className="w-2.5 rounded-t-sm bg-emerald-500"
                          style={{ height: `${currH}%` }}
                        />
                      </div>
                      <span className="mt-2 text-[10px] font-medium text-slate-600">
                        {pt.monthShortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Contractual Upcoming Forecast (Explicitly Separated) */}
            <div className="flex flex-col justify-between rounded-xl border border-indigo-200 bg-indigo-50/30 p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#5249C9]" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      Scheduled Inflow Projection
                    </h2>
                  </div>
                  <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5249C9]">
                    Projected Only
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {data.forecast.methodologyNote}
                </p>

                {!data.forecast.available ? (
                  <p className="mt-4 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-500">
                    {data.forecast.reasonIfUnavailable}
                  </p>
                ) : (
                  <dl className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 border border-indigo-100">
                      <dt className="text-slate-600">Next 30 Days Due</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums">
                        {formatInrCurrencyPaise(
                          data.forecast.next30DaysScheduledPaise,
                          data.currency
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 border border-indigo-100">
                      <dt className="text-slate-600">Next 60 Days Due</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums">
                        {formatInrCurrencyPaise(
                          data.forecast.next60DaysScheduledPaise,
                          data.currency
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 border border-indigo-100">
                      <dt className="text-slate-600">Next 90 Days Due</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums">
                        {formatInrCurrencyPaise(
                          data.forecast.next90DaysScheduledPaise,
                          data.currency
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 border border-indigo-200">
                      <dt className="font-medium text-[#5249C9]">
                        All Future Scheduled
                      </dt>
                      <dd className="font-semibold text-[#5249C9] tabular-nums">
                        {formatInrCurrencyPaise(
                          data.forecast.totalUpcomingScheduledPaise,
                          data.currency
                        )}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </div>
          </div>

          {/* Payment Methods, Channel Statuses & Refund Breakdown */}
          <PaymentAndRefundAnalysisPanel
            currency={data.currency}
            channelStatuses={data.channelStatuses}
            refundSummary={data.refundSummary}
            byPaymentMethod={data.byPaymentMethod}
          />

          {/* Searchable, Sortable, Paginated Breakdown Tables */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['CLIENT', `By Client (${data.byClient.length})`],
                    ['PROJECT', `By Project (${data.byProject.length})`],
                    [
                      'SERVICE',
                      `By Service (${data.byServiceCategory.length})`,
                    ],
                    [
                      'FISCAL_YEAR',
                      `By Fiscal Year (${data.byFiscalYear.length})`,
                    ],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setBreakdownTab(key);
                      setPage(1);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      breakdownTab === key
                        ? 'bg-indigo-50 text-[#5249C9]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {breakdownTab !== 'FISCAL_YEAR' && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search..."
                      className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#635BDB]"
                    />
                  </div>
                )}

                {(breakdownTab === 'CLIENT' || breakdownTab === 'PROJECT') && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                    <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                    <select
                      aria-label="Sort breakdown table"
                      value={sortBy}
                      onChange={(e) =>
                        setSortBy(
                          e.target.value as 'COLLECTED' | 'BOOKED' | 'OUTSTANDING'
                        )
                      }
                      className="bg-transparent text-slate-700 outline-none"
                    >
                      <option value="COLLECTED">Sort: Collected</option>
                      <option value="BOOKED">Sort: Booked</option>
                      <option value="OUTSTANDING">Sort: Outstanding</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {breakdownTab === 'CLIENT' && (
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Client</th>
                      <th className="pb-2.5 pr-4">Booked (Period)</th>
                      <th className="pb-2.5 pr-4">Collected (Period)</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
                      <th className="pb-2.5 pr-4">Overdue</th>
                      <th className="pb-2.5 pr-4">Collection Rate</th>
                      <th className="pb-2.5 text-right">Finance Record</th>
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
                          <td className="py-3 pr-4 text-rose-700 tabular-nums">
                            {formatInrCurrencyPaise(row.overduePaise, data.currency)}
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
                              <span className="text-slate-400">Restricted</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {breakdownTab === 'PROJECT' && (
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Project</th>
                      <th className="pb-2.5 pr-4">Status</th>
                      <th className="pb-2.5 pr-4">Booked (Period)</th>
                      <th className="pb-2.5 pr-4">Collected (Period)</th>
                      <th className="pb-2.5 pr-4">Outstanding</th>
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
                              <span className="text-slate-400">Restricted</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {breakdownTab === 'SERVICE' && (
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Service Name (PaymentSchedule)</th>
                      <th className="pb-2.5 pr-4">Schedules in Period</th>
                      <th className="pb-2.5 pr-4">Booked Revenue</th>
                      <th className="pb-2.5">Share of Booked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredServices
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.serviceName}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.serviceName}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.scheduleCount}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(row.bookedPaise, data.currency)}
                          </td>
                          <td className="py-3 tabular-nums">
                            {row.percentOfBooked.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {breakdownTab === 'FISCAL_YEAR' && (
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Financial Year (Apr–Mar)</th>
                      <th className="pb-2.5 pr-4">Total Booked</th>
                      <th className="pb-2.5 pr-4">Net Collected</th>
                      <th className="pb-2.5">Processed Refunds</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.byFiscalYear
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.fyLabel}>
                          <td className="py-3 pr-4 font-semibold text-slate-900">
                            {row.fyLabel}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {formatInrCurrencyPaise(row.bookedPaise, data.currency)}
                          </td>
                          <td className="py-3 pr-4 font-medium text-emerald-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.collectedNetPaise,
                              data.currency
                            )}
                          </td>
                          <td className="py-3 text-rose-700 tabular-nums">
                            {formatInrCurrencyPaise(
                              row.refundsProcessedPaise,
                              data.currency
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
                  title="No matching financial records"
                  description="Try clearing the search query or widening the selected date range."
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
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
