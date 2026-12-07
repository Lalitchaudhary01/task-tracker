'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Database,
  Globe,
  Lock,
  Settings,
  Shield,
  Users,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import type {
  AnalyticsPortalAccessContextDTO,
  AnalyticsSettingsFoundationDTO,
} from '../types';
import { formatFiscalYearLabel, getDataSourceStatusBadgeMeta } from '../utils';

interface AnalyticsSettingsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  settings: AnalyticsSettingsFoundationDTO;
}

export function AnalyticsSettingsClient({
  context,
  settings,
}: AnalyticsSettingsClientProps) {
  const integrations = [
    {
      name: 'Razorpay Payments & Webhooks',
      configured: settings.razorpayConfigured,
      detail: 'Settlement reconciliation and real-time webhook event sync.',
    },
    {
      name: 'WhatsApp Business Messaging',
      configured: settings.whatsappConfigured,
      detail: 'Automated reminder and client communication delivery tracking.',
    },
    {
      name: 'Transactional Email (Resend / SMTP)',
      configured: settings.emailConfigured,
      detail: 'Scheduled MIS email delivery and payment reminder dispatches.',
    },
    {
      name: 'Google Drive Sync Integration',
      configured: settings.googleDriveConfigured,
      detail: 'Workspace Google Drive document metadata synchronization.',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics Settings Foundation"
        subtitle="Fiscal calendar defaults, RBAC access templates, external integrations, and confidential data boundaries."
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <Settings className="h-3 w-3" />
            Governance
          </span>
        }
        actions={
          context.isMainAdmin ? (
            <Link
              href="/dashboard/roles"
              className="inline-flex items-center rounded-lg bg-[#635BDB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#5249C9]"
            >
              Manage Workspace Roles
            </Link>
          ) : undefined
        }
      />

      {/* Fiscal & Workspace Defaults */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Globe className="h-4 w-4 text-[#5249C9]" />
            Workspace & Timezone
          </div>
          <p className="mt-2 text-base font-semibold text-slate-900">
            {settings.workspaceName}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Default timezone: <code>{settings.timezone}</code>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Database className="h-4 w-4 text-[#5249C9]" />
            Reporting Currency
          </div>
          <p className="mt-2 text-base font-semibold text-slate-900">
            {settings.defaultCurrency}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Inherited from Finance Profile & Workspace Settings.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Shield className="h-4 w-4 text-[#5249C9]" />
            Fiscal Calendar Convention
          </div>
          <p className="mt-2 text-base font-semibold text-slate-900">
            {formatFiscalYearLabel(settings.fiscalYearStartMonth)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Used by <code>THIS_FY</code> preset resolution.
          </p>
        </div>
      </div>

      {/* Integration Status */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          External Integration Configuration Status
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Boolean readiness verified server-side without exposing API keys or OAuth tokens.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {integrations.map((item) => (
            <div
              key={item.name}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <div>
                <p className="text-sm font-medium text-slate-900">{item.name}</p>
                <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
              </div>
              {item.configured ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Configured
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                  <XCircle className="h-3 w-3" />
                  Not Configured
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Suggested Role Templates */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#5249C9]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              MIS & Business Analytics RBAC Templates
            </h2>
            <p className="text-xs text-slate-500">
              Configure custom roles in Roles & Permissions using these recommended permission sets.
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {settings.roleTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  {tpl.roleName}
                </span>
                <span className="rounded bg-white px-2 py-0.5 text-[10px] font-medium text-[#5249C9] ring-1 ring-slate-200">
                  {tpl.recommendedPermissions.length} permissions
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                {tpl.audience}
              </p>
              <p className="mt-2 text-xs text-slate-600">{tpl.summary}</p>
              <div className="mt-2.5 flex flex-wrap gap-1">
                {tpl.recommendedPermissions.map((perm) => (
                  <code
                    key={perm}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700"
                  >
                    {perm}
                  </code>
                ))}
              </div>
              {tpl.restrictedNote && (
                <p className="mt-2 text-[11px] text-amber-800">
                  {tpl.restrictedNote}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Data Source Matrix + Confidential Guardrails */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Data Source Classification Summary
          </h2>
          <div className="mt-3 space-y-2">
            {settings.sources.map((src) => {
              const badge = getDataSourceStatusBadgeMeta(src.status);
              return (
                <div
                  key={src.domain}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-800">{src.label}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-rose-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Confidential Data Isolation Rules
            </h2>
          </div>
          <div className="mt-3 space-y-3">
            {settings.confidentialGuardrails.map((item) => (
              <div
                key={item.area}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {item.area}
                  </span>
                  <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-rose-200">
                    {item.requiredExplicitPermission}
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-slate-600">{item.rule}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
