'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  MARKETING_LEAD_STAGE_LABELS,
  MARKETING_PLATFORM_LABELS,
  MARKETING_STATUS_LABELS,
} from '../constants/policies';
import type {
  MarketingCampaignStatusType,
  MarketingLeadStageType,
  MarketingPlatformType,
  PlatformConnectionReadinessDTO,
} from '../types';

export function SchemaSyncPendingBanner({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div>
        <p className="font-semibold">
          Marketing Prisma Schema Synchronization Pending Approval
        </p>
        <p className="mt-0.5 text-amber-800/90">
          Marketing tables (`MarketingCampaign`, `MarketingPlatformAccount`, `MarketingCampaignMetric`,
          `MarketingAttribution`, `MarketingBudget`, `MarketingSyncLog`, `MarketingActivityLog`) are validated in{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5">prisma/schema.prisma</code> and awaiting{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5">prisma db push</code> approval. Real metrics show empty states until synchronized (no mock data).
        </p>
      </div>
    </div>
  );
}

export function MarketingKpiCard({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string;
  sublabel?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 truncate text-[11px] text-slate-400">{sublabel}</div>
      )}
    </div>
  );
}

export function PlatformBadge({ platform }: { platform: MarketingPlatformType }) {
  const styles: Record<MarketingPlatformType, string> = {
    GOOGLE_ADS: 'border-sky-200 bg-sky-50 text-sky-700',
    META_ADS: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    LINKEDIN_ADS: 'border-blue-200 bg-blue-50 text-blue-700',
    ORGANIC: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    OTHER: 'border-slate-200 bg-slate-50 text-slate-600',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        styles[platform]
      )}
    >
      {MARKETING_PLATFORM_LABELS[platform] ?? platform}
    </span>
  );
}

export function CampaignStatusBadge({
  status,
}: {
  status: MarketingCampaignStatusType;
}) {
  const styles: Record<MarketingCampaignStatusType, string> = {
    ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    DRAFT: 'border-slate-200 bg-slate-100 text-slate-700',
    PAUSED: 'border-amber-200 bg-amber-50 text-amber-700',
    COMPLETED: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    ARCHIVED: 'border-slate-200 bg-slate-50 text-slate-400',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        styles[status]
      )}
    >
      {MARKETING_STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function LeadStageBadge({ stage }: { stage: MarketingLeadStageType }) {
  const styles: Record<MarketingLeadStageType, string> = {
    NEW: 'border-sky-200 bg-sky-50 text-sky-700',
    QUALIFIED: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    CONVERTED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    LOST: 'border-rose-200 bg-rose-50 text-rose-700',
    UNKNOWN: 'border-slate-200 bg-slate-50 text-slate-600',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        styles[stage]
      )}
    >
      {MARKETING_LEAD_STAGE_LABELS[stage] ?? stage}
    </span>
  );
}

export function ReadinessStatusPill({
  status,
}: {
  status: PlatformConnectionReadinessDTO['status'];
}) {
  const map: Record<PlatformConnectionReadinessDTO['status'], string> = {
    CONNECTED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    PENDING_OAUTH: 'border-amber-200 bg-amber-50 text-amber-700',
    CONFIGURATION_REQUIRED: 'border-slate-200 bg-slate-100 text-slate-700',
  };
  const label: Record<PlatformConnectionReadinessDTO['status'], string> = {
    CONNECTED: 'Connected',
    PENDING_OAUTH: 'Pending OAuth',
    CONFIGURATION_REQUIRED: 'Config Pending',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
        map[status]
      )}
    >
      {label[status]}
    </span>
  );
}
