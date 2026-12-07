'use client';

import React, { useMemo, useState, useTransition } from 'react';
import {
  AlertCircle,
  Calendar,
  Database,
  Download,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportMarketingPartnerCsvAction,
  getPartnerAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  PartnerAnalyticsDTO,
  Phase6ExportDataset,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

interface PartnerAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: PartnerAnalyticsDTO;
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

export function PartnerAnalyticsClient({
  context,
  initialData,
}: PartnerAnalyticsClientProps) {
  const [data, setData] = useState<PartnerAnalyticsDTO>(initialData);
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
  const [search, setSearch] = useState('');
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
      const res = await getPartnerAnalyticsAction({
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
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExport = async (dataset: Phase6ExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportMarketingPartnerCsvAction({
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

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.partners.filter(
      (p) =>
        !q ||
        p.partnerName.toLowerCase().includes(q) ||
        p.partnerCode.toLowerCase().includes(q) ||
        p.partnerType.toLowerCase().includes(q)
    );
  }, [data.partners, search]);

  if (isPending) {
    return <ExecutiveDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Partner Analytics"
        subtitle={`${context.workspaceName} · Referral pipeline, partner-acquired clients, attributed revenue & commission payouts`}
      />

      {/* Filter & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Partner analytics date range"
              value={preset}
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
            >
              {PRESET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {preset === 'CUSTOM' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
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
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Apply
              </button>
            </div>
          )}

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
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
              className="rounded border-slate-300 text-indigo-600"
            />
            Compare previous
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            Checked {new Date(data.generatedAt).toLocaleTimeString('en-IN')}
          </span>
          <button
            type="button"
            onClick={() =>
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          {data.canExportReports && (
            <>
              <button
                type="button"
                disabled={exporting || !data.dataAvailable}
                title={
                  data.dataAvailable
                    ? 'Download Partner Performance CSV'
                    : 'Not Available — Partner Management data source not implemented'
                }
                onClick={() => handleExport('PARTNER_PERFORMANCE')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Partner Report CSV
              </button>
              <button
                type="button"
                disabled={exporting || !data.dataAvailable}
                title={
                  data.dataAvailable
                    ? 'Download Referrals CSV'
                    : 'Not Available — Partner Management data source not implemented'
                }
                onClick={() => handleExport('PARTNER_REFERRALS')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Referrals CSV
              </button>
              {data.hasFinancePortalAccess && (
                <button
                  type="button"
                  disabled={exporting || !data.dataAvailable}
                  title={
                    data.dataAvailable
                      ? 'Download Commissions CSV'
                      : 'Not Available — Partner Management data source not implemented'
                  }
                  onClick={() => handleExport('PARTNER_COMMISSIONS')}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Commissions CSV
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Explicit Unavailability Notice */}
      {!data.dataAvailable && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {data.unavailableReason}
              </h2>
              <p className="mt-1 text-xs text-amber-900">
                {data.attributionPolicyNote}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 9 Partner KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.kpis.map((kpi) => (
          <Phase3KpiCard key={kpi.id} card={kpi} currency={data.currency} />
        ))}
      </div>

      {!data.dataAvailable ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="h-4 w-4 text-slate-600" />
            Required Partner & Commission Data Models
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            ArthoVista does not currently implement partner onboarding, referral
            tracking, or commission ledger tables. Implementing the models below
            activates `/analytics/partners` automatically with zero calculation
            rewrites:
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {data.requiredFutureModels.map((model) => (
              <div
                key={model.modelName}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Users className="h-3.5 w-3.5 text-indigo-600" />
                  {model.modelName}
                </div>
                <p className="mt-1 text-xs text-slate-600">{model.purpose}</p>
                <div className="mt-2 font-mono text-[11px] text-slate-500">
                  {model.keyFields.join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Partner Directory & Contribution ({filteredPartners.length})
            </h3>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search partners..."
                className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700"
              />
            </div>
          </div>

          {filteredPartners.length === 0 ? (
            <div className="py-8">
              <EmptyState
                title="No partner records matched"
                description="Try clearing search filters."
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Partner</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Referrals</th>
                    <th className="py-2 pr-3 font-medium">Converted Clients</th>
                    {data.hasFinancePortalAccess && (
                      <>
                        <th className="py-2 pr-3 font-medium">Booked Revenue</th>
                        <th className="py-2 pr-3 font-medium">
                          Collected Revenue
                        </th>
                        <th className="py-2 pr-3 font-medium">
                          Commission Payable
                        </th>
                        <th className="py-2 text-right font-medium">
                          Commission Paid
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPartners.map((p) => (
                    <tr key={p.partnerId}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {p.partnerName} ({p.partnerCode})
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{p.status}</td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {p.referralCount}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {p.convertedClients}
                      </td>
                      {data.hasFinancePortalAccess && (
                        <>
                          <td className="py-2.5 pr-3 text-slate-900">
                            {formatInrCurrencyPaise(
                              p.bookedRevenuePaise ?? 0,
                              data.currency
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-emerald-700">
                            {formatInrCurrencyPaise(
                              p.collectedRevenuePaise ?? 0,
                              data.currency
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-amber-700">
                            {formatInrCurrencyPaise(
                              p.commissionPayablePaise ?? 0,
                              data.currency
                            )}
                          </td>
                          <td className="py-2.5 text-right text-slate-700">
                            {formatInrCurrencyPaise(
                              p.commissionPaidPaise ?? 0,
                              data.currency
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
