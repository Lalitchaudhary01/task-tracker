'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { formatTimestamp } from '@/lib/utils';
import type {
  MarketingPlatformAccountDTO,
  MarketingPortalContextDTO,
  MarketingSyncLogDTO,
  PlatformConnectionReadinessDTO,
} from '../types';
import {
  PlatformBadge,
  ReadinessStatusPill,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function IntegrationsHubClient({
  context,
  readiness,
  accounts,
  syncLogs,
}: {
  context: MarketingPortalContextDTO;
  readiness: PlatformConnectionReadinessDTO[];
  accounts: MarketingPlatformAccountDTO[];
  syncLogs: MarketingSyncLogDTO[];
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Integrations Hub"
        subtitle="Server-verified OAuth 2.0 connection readiness, CRM attribution bridge status, and synchronization history."
      />

      <SchemaSyncPendingBanner show={context.schemaPendingSync} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {readiness.map((item) => {
          const href =
            item.platform === 'GOOGLE_ADS'
              ? '/marketing/google-ads'
              : item.platform === 'META_ADS'
                ? '/marketing/meta-ads'
                : '/marketing/leads';
          return (
            <div
              key={item.platform}
              className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {item.label}
                  </h2>
                  <ReadinessStatusPill status={item.status} />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {item.statusDetail}
                </p>
                {item.missingEnvKeys.length > 0 && (
                  <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
                    Missing env: {item.missingEnvKeys.join(', ')}
                  </p>
                )}
              </div>
              <Link
                href={href}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
              >
                Open {item.label} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Authorized Platform Accounts ({accounts.length})
        </h3>
        {accounts.length === 0 ? (
          <p className="text-xs text-slate-500">
            No OAuth accounts connected yet. Complete authorization from Google Ads or Meta Ads pages once server credentials are active.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <PlatformBadge platform={acc.platform} />
                  <span className="font-semibold text-slate-900">
                    {acc.accountName}
                  </span>
                  <span className="text-slate-500">({acc.externalAccountId})</span>
                </div>
                <div className="text-slate-500">
                  {acc.status} · Last sync:{' '}
                  {acc.lastSyncedAt ? formatTimestamp(acc.lastSyncedAt) : 'Never'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Recent Sync Logs ({syncLogs.length})
        </h3>
        {syncLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No synchronization logs recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <span className="font-semibold">{log.platform}</span> ·{' '}
                  {log.syncType} · <span className="text-slate-600">{log.status}</span>
                </div>
                <div className="text-slate-500">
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
