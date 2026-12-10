'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowUpRight, RefreshCw, TrendingUp } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { formatTimestamp } from '@/lib/utils';
import { getMarketingOverviewAction } from '../actions';
import { MARKETING_PLATFORM_LABELS } from '../constants/policies';
import { formatMarketingCurrency } from '../lib/formulas';
import type { MarketingOverviewDataDTO, MarketingPlatformType } from '../types';
import {
  CampaignStatusBadge,
  MarketingKpiCard,
  PlatformBadge,
  ReadinessStatusPill,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function MarketingOverviewClient({
  initialData,
}: {
  initialData: MarketingOverviewDataDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [dateFrom, setDateFrom] = useState(initialData.dateFrom);
  const [dateTo, setDateTo] = useState(initialData.dateTo);
  const [platform, setPlatform] = useState(initialData.platformFilter);
  const [isPending, startTransition] = useTransition();

  const handleFilterApply = (nextPlatform = platform, from = dateFrom, to = dateTo) => {
    startTransition(async () => {
      const res = await getMarketingOverviewAction({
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

  const maxTrendSpend = Math.max(
    1,
    ...data.trends.map((t) => Math.max(t.spendPaise, t.revenuePaise))
  );
  const currency = data.context.currency;
  const k = data.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing & Campaign Overview"
        subtitle="Real database-driven ad spend, lead attribution, conversions, ROAS, and channel health."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Date From"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                handleFilterApply(platform, e.target.value, dateTo);
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="Date To"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                handleFilterApply(platform, dateFrom, e.target.value);
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            />
            <select
              aria-label="Platform Filter"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value);
                handleFilterApply(e.target.value, dateFrom, dateTo);
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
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
            <button
              type="button"
              onClick={() => handleFilterApply()}
              disabled={isPending}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <MarketingKpiCard
          label="Total Campaigns"
          value={String(k.totalCampaigns)}
          sublabel={`${k.activeCampaigns} Active · ${k.pausedCampaigns} Paused`}
        />
        <MarketingKpiCard
          label="Total Ad Spend"
          value={formatMarketingCurrency(k.totalAdSpendPaise, currency)}
          sublabel={`Budget: ${formatMarketingCurrency(k.totalBudgetPaise, currency)}`}
        />
        <MarketingKpiCard
          label="Impressions / Clicks"
          value={k.totalImpressions.toLocaleString()}
          sublabel={`${k.totalClicks.toLocaleString()} clicks`}
        />
        <MarketingKpiCard
          label="Total Leads"
          value={String(k.totalLeads)}
          sublabel={`${k.qualifiedLeads} qualified · ${k.unattributedLeads} unattributed`}
        />
        <MarketingKpiCard
          label="Cost Per Lead (CPL)"
          value={
            k.cplPaise !== null
              ? formatMarketingCurrency(k.cplPaise, currency)
              : 'N/A'
          }
          sublabel={`Conv Rate: ${k.conversionRatePct !== null ? `${k.conversionRatePct}%` : 'N/A'}`}
        />
        <MarketingKpiCard
          label="Conversions & ROAS"
          value={String(k.totalConversions)}
          sublabel={`ROAS: ${k.roasRatio !== null ? `${k.roasRatio}x` : 'N/A'} · Rev: ${formatMarketingCurrency(k.attributedRevenuePaise, currency)}`}
        />
      </div>

      {/* Trends & Platform Readiness */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Campaign Performance Trends
              </h2>
              <p className="text-xs text-slate-500">
                Daily ad spend vs. attributed revenue ({data.dateFrom} to {data.dateTo})
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>

          {data.trends.length === 0 ? (
            <EmptyState
              title="No recorded metric points in range"
              description="Create a campaign and record daily metrics or sync an authorized ad account to view real spend & conversion trends."
            />
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {data.trends.slice(-14).map((pt) => {
                const spendWidth = Math.max(
                  2,
                  Math.round((pt.spendPaise / maxTrendSpend) * 100)
                );
                const revWidth = Math.max(
                  0,
                  Math.round((pt.revenuePaise / maxTrendSpend) * 100)
                );
                return (
                  <div
                    key={pt.date}
                    className="grid grid-cols-12 items-center gap-2 text-xs"
                  >
                    <span className="col-span-3 font-medium text-slate-600 tabular-nums">
                      {pt.date}
                    </span>
                    <div className="col-span-6 space-y-1">
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#635BDB]"
                          style={{ width: `${spendWidth}%` }}
                          title={`Spend: ${formatMarketingCurrency(pt.spendPaise, currency)}`}
                        />
                      </div>
                      {revWidth > 0 && (
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${revWidth}%` }}
                            title={`Revenue: ${formatMarketingCurrency(pt.revenuePaise, currency)}`}
                          />
                        </div>
                      )}
                    </div>
                    <span className="col-span-3 text-right text-[11px] text-slate-600 tabular-nums">
                      {formatMarketingCurrency(pt.spendPaise, currency)} · {pt.leads}L
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Platform Integrations
            </h2>
            <Link
              href="/marketing/integrations"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              Manage
            </Link>
          </div>
          <div className="space-y-3">
            {data.readiness.map((item) => (
              <div
                key={item.platform}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {item.label}
                  </span>
                  <ReadinessStatusPill status={item.status} />
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  {item.statusDetail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Campaigns & Attention Needed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Top-Performing Campaigns
            </h2>
            <Link
              href="/marketing/campaigns"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#635BDB] hover:underline"
            >
              View All <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {data.topCampaigns.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No campaigns created yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.topCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/marketing/campaigns/${c.id}`}
                      className="truncate text-xs font-semibold text-slate-900 hover:text-[#635BDB]"
                    >
                      {c.code} · {c.name}
                    </Link>
                    <div className="mt-1 flex items-center gap-1.5">
                      <PlatformBadge platform={c.platform} />
                      <CampaignStatusBadge status={c.status} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {formatMarketingCurrency(c.attributedRevenuePaise, currency)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {c.leadsCount} leads · ROAS{' '}
                      {c.roasRatio !== null ? `${c.roasRatio}x` : 'N/A'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Campaigns Requiring Attention &amp; Activity
          </h2>
          {data.attentionCampaigns.length === 0 && data.recentActivities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No active budget or pacing alerts.
            </p>
          ) : (
            <div className="space-y-3">
              {data.attentionCampaigns.map(({ campaign, reason }) => (
                <div
                  key={campaign.id}
                  className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/marketing/campaigns/${campaign.id}`}
                      className="font-semibold text-amber-900 hover:underline"
                    >
                      {campaign.code} · {campaign.name}
                    </Link>
                    <p className="text-[11px] text-amber-800">{reason}</p>
                  </div>
                </div>
              ))}
              {data.recentActivities.slice(0, 5).map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs last:border-0"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800">{act.actorName}</span>{' '}
                    <span className="text-slate-500">
                      {act.action.toLowerCase().replace(/_/g, ' ')}
                    </span>{' '}
                    <span className="font-medium text-slate-700">
                      {act.targetLabel}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatTimestamp(act.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
