'use client';

import React, { useState, useTransition } from 'react';
import { Download, Printer } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportMarketingReportCsvAction,
  getMarketingReportAction,
} from '../actions';
import { MARKETING_PLATFORM_LABELS } from '../constants/policies';
import { hasMarketingPermission } from '../lib/permissions-client';
import { formatMarketingCurrency } from '../lib/formulas';
import type {
  MarketingReportResponseDTO,
  MarketingReportType,
} from '../services';
import type { MarketingPlatformType } from '../types';
import {
  CampaignStatusBadge,
  LeadStageBadge,
  PlatformBadge,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

const REPORT_TYPES: Array<{ key: MarketingReportType; label: string }> = [
  { key: 'CAMPAIGN_PERFORMANCE', label: 'Campaign Performance' },
  { key: 'GOOGLE_ADS', label: 'Google Ads Performance' },
  { key: 'META_ADS', label: 'Meta Ads Performance' },
  { key: 'LEAD_ATTRIBUTION', label: 'Lead Attribution' },
  { key: 'MARKETING_SPEND', label: 'Marketing Spend' },
  { key: 'ROI_ROAS', label: 'ROI and ROAS' },
  { key: 'MONTHLY_SUMMARY', label: 'Monthly Marketing Reports' },
];

export function MarketingReportsClient({
  initialData,
}: {
  initialData: MarketingReportResponseDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [reportType, setReportType] = useState<MarketingReportType>(
    initialData.reportType
  );
  const [dateFrom, setDateFrom] = useState(initialData.dateFrom);
  const [dateTo, setDateTo] = useState(initialData.dateTo);
  const [platform, setPlatform] = useState<'ALL' | MarketingPlatformType>(
    initialData.platform
  );
  const [isPending, startTransition] = useTransition();

  const canExport = hasMarketingPermission(
    data.context,
    'marketing.reports.export'
  );

  const reload = (
    nextType = reportType,
    from = dateFrom,
    to = dateTo,
    nextPlatform = platform
  ) => {
    startTransition(async () => {
      const res = await getMarketingReportAction({
        reportType: nextType,
        dateFrom: from,
        dateTo: to,
        platform: nextPlatform,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setData(res.data);
    });
  };

  const handleExportCsv = () => {
    startTransition(async () => {
      const res = await exportMarketingReportCsvAction({
        reportType,
        dateFrom,
        dateTo,
        platform,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      triggerBrowserCsvDownload(res.data.content, res.data.filename);
      pushToast({ title: `Exported ${res.data.filename}`, variant: 'success' });
    });
  };

  const currency = data.context.currency;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Reports & Exports"
        subtitle="Database-driven campaign, platform, lead attribution, spend, ROI/ROAS, and monthly performance reports."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {canExport && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={isPending}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
          </div>
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 print:hidden">
        <select
          aria-label="Report Type"
          value={reportType}
          onChange={(e) => {
            const next = e.target.value as MarketingReportType;
            setReportType(next);
            reload(next, dateFrom, dateTo, platform);
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
        >
          {REPORT_TYPES.map((rt) => (
            <option key={rt.key} value={rt.key}>
              {rt.label}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            reload(reportType, e.target.value, dateTo, platform);
          }}
          className="h-9 rounded-[10px] border border-slate-200 px-2.5 text-xs"
        />
        <span className="text-xs text-slate-400">to</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            reload(reportType, dateFrom, e.target.value, platform);
          }}
          className="h-9 rounded-[10px] border border-slate-200 px-2.5 text-xs"
        />
        <select
          value={platform}
          onChange={(e) => {
            const next = e.target.value as 'ALL' | MarketingPlatformType;
            setPlatform(next);
            reload(reportType, dateFrom, dateTo, next);
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="ALL">All Platforms</option>
          {(Object.keys(MARKETING_PLATFORM_LABELS) as MarketingPlatformType[]).map(
            (p) => (
              <option key={p} value={p}>
                {MARKETING_PLATFORM_LABELS[p]}
              </option>
            )
          )}
        </select>
      </div>

      {/* Report Body */}
      {reportType === 'LEAD_ATTRIBUTION' ? (
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Lead Attribution Report ({data.attributions.length} records)
          </h2>
          {data.attributions.length === 0 ? (
            <EmptyState
              title="No attribution rows in date range"
              description="Adjust dates or capture attribution touchpoints first."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Lead</th>
                    <th className="px-3 py-2 text-left">Campaign</th>
                    <th className="px-3 py-2 text-left">UTM Source / Medium</th>
                    <th className="px-3 py-2 text-left">Stage</th>
                    <th className="px-3 py-2 text-right">Attributed Rev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.attributions.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-medium">{a.externalLeadName}</td>
                      <td className="px-3 py-2">
                        {a.campaignCode ? `${a.campaignCode} · ${a.campaignName}` : 'Unattributed'}
                      </td>
                      <td className="px-3 py-2">
                        {a.utmSource || '—'} / {a.utmMedium || '—'}
                      </td>
                      <td className="px-3 py-2">
                        <LeadStageBadge stage={a.leadStage} />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMarketingCurrency(a.attributedRevenuePaise, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : reportType === 'MONTHLY_SUMMARY' ? (
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Monthly Marketing Summary
          </h2>
          {data.monthlySummary.length === 0 ? (
            <EmptyState
              title="No monthly metrics recorded"
              description="Record or sync campaign metrics to view monthly rollups."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Month</th>
                    <th className="px-3 py-2 text-right">Impressions</th>
                    <th className="px-3 py-2 text-right">Clicks</th>
                    <th className="px-3 py-2 text-right">Spend</th>
                    <th className="px-3 py-2 text-right">Leads</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                    <th className="px-3 py-2 text-right">ROAS</th>
                    <th className="px-3 py-2 text-right">ROI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {data.monthlySummary.map((r) => (
                    <tr key={r.month}>
                      <td className="px-3 py-2 font-semibold">{r.month}</td>
                      <td className="px-3 py-2 text-right">{r.impressions}</td>
                      <td className="px-3 py-2 text-right">{r.clicks}</td>
                      <td className="px-3 py-2 text-right">
                        {formatMarketingCurrency(r.spendPaise, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">{r.leadsCount}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">
                        {formatMarketingCurrency(r.revenuePaise, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.roasRatio !== null ? `${r.roasRatio}x` : 'N/A'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.roiPct !== null ? `${r.roiPct}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            {REPORT_TYPES.find((r) => r.key === reportType)?.label} (
            {data.campaigns.length} campaigns)
          </h2>
          {data.campaigns.length === 0 ? (
            <EmptyState
              title="No campaigns match this report filter"
              description="Select another platform/date filter or create a campaign first."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Campaign</th>
                    <th className="px-3 py-2 text-left">Platform</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-right">Budget</th>
                    <th className="px-3 py-2 text-right">Spend</th>
                    <th className="px-3 py-2 text-right">Leads</th>
                    <th className="px-3 py-2 text-right">ROAS</th>
                    <th className="px-3 py-2 text-right">ROI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {data.campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {c.code} · {c.name}
                      </td>
                      <td className="px-3 py-2">
                        <PlatformBadge platform={c.platform} />
                      </td>
                      <td className="px-3 py-2">
                        <CampaignStatusBadge status={c.status} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMarketingCurrency(c.budgetPaise, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMarketingCurrency(c.actualSpendPaise, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">{c.leadsCount}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {c.roasRatio !== null ? `${c.roasRatio}x` : 'N/A'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {c.roiPct !== null ? `${c.roiPct}%` : 'N/A'}
                      </td>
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
