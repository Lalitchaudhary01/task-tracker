'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { formatTimestamp } from '@/lib/utils';
import type {
  MarketingActivityLogDTO,
  MarketingPortalContextDTO,
  PlatformConnectionReadinessDTO,
} from '../types';
import { ReadinessStatusPill, SchemaSyncPendingBanner } from './MarketingBadges';

export function MarketingSettingsClient({
  context,
  readiness,
  activities,
}: {
  context: MarketingPortalContextDTO;
  readiness: PlatformConnectionReadinessDTO[];
  activities: MarketingActivityLogDTO[];
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Settings & Governance"
        subtitle="RBAC permission scopes, CRM attribution boundaries, OAuth callback endpoints, and Marketing activity audit trail."
      />

      <SchemaSyncPendingBanner show={context.schemaPendingSync} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Active User Marketing Permissions ({context.grantedPermissions.length})
            </h2>
          </div>
          <p className="text-slate-600">
            Access is controlled via ArthoVista&apos;s dynamic RBAC matrix. Admins can delegate granular{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5">marketing.*</code>{' '}
            permissions in{' '}
            <Link href="/dashboard/roles" className="text-[#635BDB] hover:underline">
              Roles &amp; Permissions
            </Link>
            .
          </p>
          <div className="flex flex-wrap gap-1.5">
            {context.grantedPermissions.map((perm) => (
              <span
                key={perm}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {perm}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            OAuth Callbacks &amp; Ingestion Endpoints
          </h2>
          <div className="space-y-2 font-mono text-[11px] text-slate-700">
            <div className="rounded-lg bg-slate-50 p-2.5">
              Google Ads OAuth Callback: <strong>/api/marketing/google-ads/callback</strong>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              Meta Business OAuth Callback: <strong>/api/marketing/meta-ads/callback</strong>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              UTM / CRM Lead Webhook: <strong>/api/marketing/attribution/ingest</strong>
            </div>
          </div>
          <div className="space-y-2 pt-2">
            {readiness.map((r) => (
              <div key={r.platform} className="flex items-center justify-between">
                <span className="font-medium text-slate-700">{r.label}</span>
                <ReadinessStatusPill status={r.status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Marketing Activity Audit Log ({activities.length})
        </h2>
        {activities.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No marketing activity logs recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {activities.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <span className="font-semibold text-slate-800">{a.actorName}</span> ·{' '}
                  <span className="text-slate-600">{a.action}</span> ·{' '}
                  <span className="text-slate-700">{a.targetLabel}</span>
                </div>
                <span className="text-slate-400">{formatTimestamp(a.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
