'use client';

import React, { useState, useTransition } from 'react';
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { formatTimestamp } from '@/lib/utils';
import {
  getPlatformIntegrationDataAction,
  initiatePlatformOAuthAction,
  triggerManualPlatformSyncAction,
  updatePlatformSubAccountAction,
} from '../actions';
import { formatMarketingCurrency } from '../lib/formulas';
import type { PlatformPortalDataDTO } from '../services';
import {
  CampaignStatusBadge,
  ReadinessStatusPill,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function PlatformIntegrationClient({
  initialData,
  platform,
}: {
  initialData: PlatformPortalDataDTO;
  platform: 'GOOGLE_ADS' | 'META_ADS';
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [selectedAccountId, setSelectedAccountId] = useState(
    initialData.accounts[0]?.id ?? ''
  );
  const [extAccountInput, setExtAccountInput] = useState(
    initialData.accounts[0]?.externalAccountId ?? ''
  );
  const [fbPageInput, setFbPageInput] = useState(
    initialData.accounts[0]?.facebookPageId ?? ''
  );
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(todayYmdLocal());
  const [isPending, startTransition] = useTransition();

  const isGoogle = platform === 'GOOGLE_ADS';
  const title = isGoogle ? 'Google Ads Integration' : 'Meta Ads Integration';
  const description = isGoogle
    ? 'Connect Google Ads OAuth 2.0 accounts, select customer IDs, import campaigns, and synchronize GAQL metrics.'
    : 'Connect Meta Business accounts, select Facebook Pages & Ad Accounts, and sync official Graph API v21.0 insights.';

  const refresh = () => {
    startTransition(async () => {
      const res = await getPlatformIntegrationDataAction(platform);
      if (res.ok) setData(res.data);
    });
  };

  const handleOAuthConnect = () => {
    startTransition(async () => {
      const res = await initiatePlatformOAuthAction(platform);
      if (!res.ok) {
        pushToast({
          title: 'OAuth Configuration Required',
          description: res.error,
          variant: 'danger',
        });
        return;
      }
      window.location.href = res.data.authorizeUrl;
    });
  };

  const handleManualSync = () => {
    if (!selectedAccountId) {
      pushToast({
        title: 'No connected account selected',
        description: `Authorize a ${isGoogle ? 'Google Ads' : 'Meta Business'} account first.`,
        variant: 'danger',
      });
      return;
    }
    startTransition(async () => {
      const res = await triggerManualPlatformSyncAction({
        platform,
        platformAccountId: selectedAccountId,
        dateFrom,
        dateTo,
      });
      if (!res.ok) {
        pushToast({ title: 'Sync failed', description: res.error, variant: 'danger' });
        refresh();
        return;
      }
      pushToast({
        title: res.data.deduplicated
          ? 'Sync already recorded for this window'
          : 'Platform sync completed',
        description: `Campaigns: ${res.data.campaignsSynced}, Metrics updated: ${res.data.metricsUpserted}`,
        variant: 'success',
      });
      refresh();
    });
  };

  const handleUpdateSubAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId) return;
    startTransition(async () => {
      const res = await updatePlatformSubAccountAction({
        platformAccountId: selectedAccountId,
        externalAccountId: extAccountInput,
        ...(platform === 'META_ADS'
          ? { facebookPageId: fbPageInput || null }
          : {}),
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      pushToast({ title: 'Account selection updated', variant: 'success' });
      refresh();
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={description}
        actions={
          <button
            type="button"
            onClick={handleOAuthConnect}
            disabled={isPending || !data.readiness.oauthConfigured}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Connect {isGoogle ? 'Google Ads (OAuth 2.0)' : 'Meta Business (OAuth)'}
          </button>
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      {/* Readiness & Security Notice */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#635BDB]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {data.readiness.label} Connection Status
              </h2>
              <p className="text-xs text-slate-600">{data.readiness.statusDetail}</p>
            </div>
          </div>
          <ReadinessStatusPill status={data.readiness.status} />
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          {data.readiness.requirementsNotice} Access and refresh tokens remain AES-256-GCM encrypted server-side and are never transmitted to browser clients.
        </p>
        {data.readiness.missingEnvKeys.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
            Missing server environment variables:{' '}
            <span className="font-mono font-semibold">
              {data.readiness.missingEnvKeys.join(', ')}
            </span>
          </div>
        )}
      </div>

      {/* Account Selector & Manual Sync */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Connected Ad Accounts ({data.accounts.length})
          </h3>
          {data.accounts.length === 0 ? (
            <EmptyState
              title="No authorized accounts connected"
              description="Complete OAuth 2.0 authorization once server credentials and developer approval are configured."
            />
          ) : (
            <form onSubmit={handleUpdateSubAccount} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Authorized Account
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedAccountId(id);
                    const found = data.accounts.find((a) => a.id === id);
                    setExtAccountInput(found?.externalAccountId ?? '');
                    setFbPageInput(found?.facebookPageId ?? '');
                  }}
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-slate-900"
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.externalAccountId}) · {a.status}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {isGoogle ? 'Customer Account ID' : 'Meta Ad Account ID (`act_...`)'}
                </label>
                <input
                  type="text"
                  value={extAccountInput}
                  onChange={(e) => setExtAccountInput(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
                />
              </div>
              {platform === 'META_ADS' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Facebook Page ID
                  </label>
                  <input
                    type="text"
                    value={fbPageInput}
                    onChange={(e) => setFbPageInput(e.target.value)}
                    placeholder="Optional Facebook Page ID"
                    className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={isPending}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50"
              >
                Save Account Selection
              </button>
            </form>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Manual Synchronization
          </h3>
          <p className="text-slate-600">
            Syncs campaign statuses and idempotent daily metrics cleanly via server APIs. Scheduled background cron syncs are disabled.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={isPending || !selectedAccountId}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
            Run Manual Sync
          </button>
        </div>
      </div>

      {/* Synced Campaigns */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          {isGoogle ? 'Google Ads Campaigns' : 'Meta Ads Campaigns'} ({data.campaigns.length})
        </h3>
        {data.campaigns.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No {isGoogle ? 'Google Ads' : 'Meta Ads'} campaigns imported or created yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Campaign</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Impressions</th>
                  <th className="px-3 py-2 text-right">Clicks</th>
                  <th className="px-3 py-2 text-right">Spend</th>
                  <th className="px-3 py-2 text-right">Conversions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.campaigns.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {c.code} · {c.name}
                    </td>
                    <td className="px-3 py-2">
                      <CampaignStatusBadge status={c.status} />
                    </td>
                    <td className="px-3 py-2 text-right">{c.impressions}</td>
                    <td className="px-3 py-2 text-right">{c.clicks}</td>
                    <td className="px-3 py-2 text-right">
                      {formatMarketingCurrency(c.actualSpendPaise, c.currency)}
                    </td>
                    <td className="px-3 py-2 text-right">{c.conversionsCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sync Logs */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Synchronization History ({data.syncLogs.length})
        </h3>
        {data.syncLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No synchronization runs logged yet.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {data.syncLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-slate-800">{log.syncType}</span>{' '}
                  <span className="text-slate-500">· {log.status}</span>
                  {log.errorSummary && (
                    <div className="text-[11px] text-rose-600">{log.errorSummary}</div>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  {log.campaignsSynced} campaigns · {log.metricsUpserted} metrics ·{' '}
                  {formatTimestamp(log.startedAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
