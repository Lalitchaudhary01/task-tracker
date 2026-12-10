'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { formatTimestamp } from '@/lib/utils';
import {
  getMarketingCampaignDetailAction,
  updateMarketingCampaignAction,
} from '../actions';
import { MARKETING_STATUS_LABELS } from '../constants/policies';
import { hasMarketingPermission } from '../lib/permissions-client';
import { formatMarketingCurrency } from '../lib/formulas';
import type {
  MarketingCampaignDetailResponseDTO,
  MarketingCampaignStatusType,
} from '../types';
import {
  CampaignStatusBadge,
  LeadStageBadge,
  MarketingKpiCard,
  PlatformBadge,
} from './MarketingBadges';

export function CampaignDetailClient({
  initialData,
}: {
  initialData: MarketingCampaignDetailResponseDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [isPending, startTransition] = useTransition();
  const canManage = hasMarketingPermission(
    data.context,
    'marketing.campaigns.manage'
  );
  const c = data.campaign;

  const handleStatusChange = (nextStatus: MarketingCampaignStatusType) => {
    startTransition(async () => {
      const res = await updateMarketingCampaignAction({
        campaignId: c.id,
        status: nextStatus,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      const refreshed = await getMarketingCampaignDetailAction(c.id);
      if (refreshed.ok) setData(refreshed.data);
      pushToast({ title: `Status moved to ${nextStatus}`, variant: 'success' });
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link
          href="/marketing/campaigns"
          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Campaigns
        </Link>
      </div>

      <PageHeader
        title={`${c.code} · ${c.name}`}
        subtitle={c.description || `${c.objective.replace(/_/g, ' ')} · Managed by ${c.managerName || 'Unassigned'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PlatformBadge platform={c.platform} />
            <CampaignStatusBadge status={c.status} />
            {canManage && (
              <select
                aria-label="Update Campaign Status"
                disabled={isPending}
                value={c.status}
                onChange={(e) =>
                  handleStatusChange(e.target.value as MarketingCampaignStatusType)
                }
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
              >
                {(
                  Object.keys(MARKETING_STATUS_LABELS) as MarketingCampaignStatusType[]
                ).map((s) => (
                  <option key={s} value={s}>
                    Move to {MARKETING_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        <MarketingKpiCard
          label="Budget"
          value={formatMarketingCurrency(c.budgetPaise, c.currency)}
          sublabel={
            c.budgetUtilizationPct !== null
              ? `${c.budgetUtilizationPct}% utilized`
              : 'No spend yet'
          }
        />
        <MarketingKpiCard
          label="Actual Spend"
          value={formatMarketingCurrency(c.actualSpendPaise, c.currency)}
        />
        <MarketingKpiCard
          label="Impressions / Clicks"
          value={c.impressions.toLocaleString()}
          sublabel={`${c.clicks.toLocaleString()} clicks`}
        />
        <MarketingKpiCard
          label="Leads / Conversions"
          value={String(c.leadsCount)}
          sublabel={`${c.conversionsCount} conversions`}
        />
        <MarketingKpiCard
          label="CPL / CPA"
          value={
            c.cplPaise !== null
              ? formatMarketingCurrency(c.cplPaise, c.currency)
              : 'N/A'
          }
          sublabel={`CPA: ${c.cpaPaise !== null ? formatMarketingCurrency(c.cpaPaise, c.currency) : 'N/A'}`}
        />
        <MarketingKpiCard
          label="ROAS / ROI"
          value={c.roasRatio !== null ? `${c.roasRatio}x` : 'N/A'}
          sublabel={`ROI: ${c.roiPct !== null ? `${c.roiPct}%` : 'N/A'}`}
        />
      </div>

      {/* Metadata & UTM Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            Targeting &amp; UTM Config
          </h2>
          <div>
            <span className="text-slate-500">Schedule:</span>{' '}
            <span className="font-medium text-slate-800">
              {c.startDate} to {c.endDate || 'Ongoing'}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Audience:</span>{' '}
            <span className="font-medium text-slate-800">
              {c.targetAudience || 'Not specified'}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Landing Page:</span>{' '}
            <span className="break-all font-medium text-slate-800">
              {c.landingPageUrl || 'Not configured'}
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
            utm_source={c.utmSource || '—'} · utm_medium={c.utmMedium || '—'} ·
            utm_campaign={c.utmCampaign || '—'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Recorded Daily Metrics ({data.metrics.length})
          </h2>
          {data.metrics.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No daily metrics logged or synced yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Source</th>
                    <th className="px-3 py-2 text-right">Impr</th>
                    <th className="px-3 py-2 text-right">Clicks</th>
                    <th className="px-3 py-2 text-right">Spend</th>
                    <th className="px-3 py-2 text-right">Leads</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {data.metrics.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 font-medium">{m.metricDate}</td>
                      <td className="px-3 py-2 text-slate-500">{m.sourceType}</td>
                      <td className="px-3 py-2 text-right">{m.impressions}</td>
                      <td className="px-3 py-2 text-right">{m.clicks}</td>
                      <td className="px-3 py-2 text-right">
                        {formatMarketingCurrency(m.spendPaise, c.currency)}
                      </td>
                      <td className="px-3 py-2 text-right">{m.leadsCount}</td>
                      <td className="px-3 py-2 text-right">
                        {formatMarketingCurrency(m.revenuePaise, c.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Attributed Leads & History */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Attributed Leads ({data.attributions.length})
          </h2>
          {data.attributions.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No attributed leads linked to this campaign yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.attributions.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {a.externalLeadName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {a.utmSource}/{a.utmMedium} · {a.attributionModel}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <LeadStageBadge stage={a.leadStage} />
                    <span className="font-medium tabular-nums">
                      {formatMarketingCurrency(a.attributedRevenuePaise, c.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Campaign History
          </h2>
          {data.activities.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No activity recorded.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {data.activities.map((act) => (
                <div key={act.id} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-slate-800">
                      {act.actorName}
                    </span>{' '}
                    <span className="text-slate-600">
                      {act.action.toLowerCase().replace(/_/g, ' ')}
                    </span>
                    <div className="text-[11px] text-slate-400">
                      {formatTimestamp(act.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
