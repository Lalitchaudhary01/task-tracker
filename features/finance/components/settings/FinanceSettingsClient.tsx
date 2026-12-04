'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Globe,
  Lock,
  Save,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  FINANCE_ROLES_META,
  FINANCE_SUPPORTED_PAYMENT_METHODS,
} from '../../constants/navigation';
import {
  testRazorpayConnectionAction,
  updateFinanceProfileAction,
} from '../../actions/finance-settings.actions';
import type {
  FinanceCurrencyFormat,
  FinanceDateFormat,
  FinancePaymentMethod,
  FinanceSettingsPayloadDTO,
  RazorpayConfigStatusDTO,
} from '../../types';
import {
  FISCAL_MONTH_LABELS,
  formatFinanceCurrencyZero,
} from '../../utils/format';

interface FinanceSettingsClientProps {
  initialData: FinanceSettingsPayloadDTO;
}

export function FinanceSettingsClient({
  initialData,
}: FinanceSettingsClientProps) {
  const { context, authorizedMembers } = initialData;
  const [savedProfile, setSavedProfile] = useState(initialData.profile);
  const [gatewayConfig, setGatewayConfig] = useState<RazorpayConfigStatusDTO>(
    initialData.razorpayConfigStatus
  );
  const [testingGateway, setTestingGateway] = useState(false);

  const [legalBusinessName, setLegalBusinessName] = useState(
    initialData.profile.legalBusinessName
  );
  const [defaultCurrency, setDefaultCurrency] = useState(
    initialData.profile.defaultCurrency
  );
  const [currencyFormat, setCurrencyFormat] = useState<FinanceCurrencyFormat>(
    initialData.profile.currencyFormat
  );
  const [timezone, setTimezone] = useState(initialData.profile.timezone);
  const [dateFormat, setDateFormat] = useState<FinanceDateFormat>(
    initialData.profile.dateFormat
  );
  const [fiscalYearStartMonth, setFiscalYearStartMonth] = useState(
    initialData.profile.fiscalYearStartMonth
  );
  const [supportedMethods, setSupportedMethods] = useState<
    FinancePaymentMethod[]
  >(initialData.profile.supportedMethods);
  const [remindersEnabled, setRemindersEnabled] = useState(
    initialData.profile.remindersEnabled
  );
  const [defaultPaymentTerms, setDefaultPaymentTerms] = useState(
    initialData.profile.defaultPaymentTerms
  );

  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const canEdit = context.canEditSettings;

  const toggleMethod = (method: FinancePaymentMethod) => {
    if (!canEdit) return;
    setSupportedMethods((prev) => {
      if (prev.includes(method)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== method);
      }
      return [...prev, method];
    });
  };

  const handleTestGateway = async () => {
    setTestingGateway(true);
    setStatusBanner(null);
    const res = await testRazorpayConnectionAction({
      workspaceId: savedProfile.workspaceId,
    });
    if (res.ok) {
      setGatewayConfig(res.data.configStatus);
      setStatusBanner({
        type: res.data.reachable ? 'success' : 'error',
        text: res.data.message,
      });
    } else {
      setStatusBanner({ type: 'error', text: res.error });
    }
    setTestingGateway(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setStatusBanner(null);

    const res = await updateFinanceProfileAction({
      workspaceId: savedProfile.workspaceId,
      legalBusinessName,
      defaultCurrency,
      currencyFormat,
      timezone,
      dateFormat,
      fiscalYearStartMonth,
      supportedMethods,
      remindersEnabled,
      defaultPaymentTerms,
    });

    if (res.ok) {
      setSavedProfile(res.data);
      setStatusBanner({
        type: 'success',
        text: 'Finance profile settings persisted to PostgreSQL and recorded in the audit log.',
      });
    } else {
      setStatusBanner({ type: 'error', text: res.error });
    }
    setSaving(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Settings"
        subtitle="Configure legal business identity, INR currency formatting, gateway readiness placeholders, and inspect Finance access roles."
        actions={
          context.canManageFinanceAccessInAdmin ? (
            <Link
              href="/admin/finance-access"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100/70"
            >
              <Users className="h-3.5 w-3.5" />
              Manage Finance Access in Admin Panel
            </Link>
          ) : undefined
        }
      />

      {!canEdit && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Read-only view ({context.effectiveRole})</p>
            <p className="mt-0.5 text-amber-800">
              Only Finance Admins or Main Admins can modify financial settings. Contact an
              administrator if changes are required.
            </p>
          </div>
        </div>
      )}

      {statusBanner && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
            statusBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Company Financial Profile */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Globe className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Company Financial Configuration
              </h2>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Legal / Business Display Name
                </label>
                <input
                  type="text"
                  value={legalBusinessName}
                  onChange={(e) => setLegalBusinessName(e.target.value)}
                  disabled={!canEdit}
                  required
                  minLength={2}
                  maxLength={120}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Default Currency
                </label>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  disabled={!canEdit}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                >
                  <option value="INR">INR — Indian Rupee (₹)</option>
                  <option value="USD">USD — US Dollar ($)</option>
                  <option value="EUR">EUR — Euro (€)</option>
                  <option value="GBP">GBP — British Pound (£)</option>
                  <option value="AED">AED — UAE Dirham</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Currency Number Formatting
                </label>
                <select
                  value={currencyFormat}
                  onChange={(e) =>
                    setCurrencyFormat(e.target.value as FinanceCurrencyFormat)
                  }
                  disabled={!canEdit}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                >
                  <option value="en-IN">
                    Indian Lakhs/Crores ({formatFinanceCurrencyZero(defaultCurrency, 'en-IN')})
                  </option>
                  <option value="en-US">
                    International Grouping ({formatFinanceCurrencyZero(defaultCurrency, 'en-US')})
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Financial Timezone
                </label>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  disabled={!canEdit}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Date Format
                </label>
                <select
                  value={dateFormat}
                  onChange={(e) =>
                    setDateFormat(e.target.value as FinanceDateFormat)
                  }
                  disabled={!canEdit}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                >
                  <option value="DD MMM YYYY">DD MMM YYYY (04 Dec 2026)</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY (04/12/2026)</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-04)</option>
                  <option value="MMM D, YYYY">MMM D, YYYY (Dec 4, 2026)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Fiscal Year Start Month
                </label>
                <select
                  value={fiscalYearStartMonth}
                  onChange={(e) =>
                    setFiscalYearStartMonth(Number(e.target.value))
                  }
                  disabled={!canEdit}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {FISCAL_MONTH_LABELS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Default Payment Terms
                </label>
                <input
                  type="text"
                  value={defaultPaymentTerms}
                  onChange={(e) => setDefaultPaymentTerms(e.target.value)}
                  disabled={!canEdit}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Automated Payment Reminders (Phase 4 Placeholder)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Store reminder preference before collection workflows launch.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={remindersEnabled}
                  onChange={(e) => setRemindersEnabled(e.target.checked)}
                  disabled={!canEdit}
                  aria-label="Enable automated payment reminders preference"
                  className="h-4 w-4 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                />
              </div>
            </div>
          </div>

          {/* Payment Configuration Placeholders */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#635BDB]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Razorpay Gateway &amp; Payment Methods
                </h2>
              </div>
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold',
                  gatewayConfig.status === 'TEST_MODE' ||
                    gatewayConfig.status === 'LIVE_MODE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : gatewayConfig.status === 'CONNECTION_ERROR'
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                )}
              >
                {gatewayConfig.statusLabel}
              </span>
            </div>

            <div
              className={cn(
                'mt-4 rounded-lg border p-3.5 text-xs space-y-2',
                gatewayConfig.status === 'TEST_MODE' ||
                  gatewayConfig.status === 'LIVE_MODE'
                  ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900'
                  : gatewayConfig.status === 'CONNECTION_ERROR'
                    ? 'border-rose-200 bg-rose-50/60 text-rose-900'
                    : 'border-amber-200/80 bg-amber-50/50 text-amber-900'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  Razorpay Status: {gatewayConfig.statusLabel}
                </p>
                {context.canManageGateway && (
                  <button
                    type="button"
                    disabled={testingGateway}
                    onClick={handleTestGateway}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {testingGateway ? 'Testing...' : 'Test Connection'}
                  </button>
                )}
              </div>
              <p className="text-[11.5px]">{gatewayConfig.message}</p>
              <div className="grid grid-cols-1 gap-1.5 pt-1 text-[11px] sm:grid-cols-3">
                <span>
                  Key ID: <strong>{gatewayConfig.keyIdMasked ?? 'Not set'}</strong>
                </span>
                <span>
                  Key Secret: <strong>{gatewayConfig.hasKeySecret ? 'Configured (server-only)' : 'Missing'}</strong>
                </span>
                <span>
                  Webhook Secret: <strong>{gatewayConfig.hasWebhookSecret ? 'Configured (server-only)' : 'Missing'}</strong>
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Webhook Endpoint: <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">/api/webhooks/razorpay</code>
              </p>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Planned Payment Methods
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FINANCE_SUPPORTED_PAYMENT_METHODS.map((method) => {
                  const checked = supportedMethods.includes(method.key);
                  return (
                    <label
                      key={method.key}
                      className={cn(
                        'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
                        checked
                          ? 'border-indigo-200 bg-indigo-50/50'
                          : 'border-slate-200 bg-white',
                        !canEdit && 'cursor-not-allowed opacity-75'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!canEdit}
                        onChange={() => toggleMethod(method.key)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-800">
                          {method.label}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {method.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {canEdit && (
              <div className="mt-5 flex items-center justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Finance Settings'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Authorized Finance Users */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Authorized Finance Users
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                Explicit Grants
              </span>
            </div>

            {!context.capabilities.includes('finance.users.view') ? (
              <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50 p-4 text-xs text-slate-500">
                User directory visibility is restricted to Finance Admins, Finance
                Executives, and Main Admins.
              </div>
            ) : authorizedMembers.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
                <Users className="mx-auto h-6 w-6 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  No explicit Finance user assignments yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Employees receive zero Finance access by default. Main Admins can grant
                  Finance Admin, Executive, or Viewer roles from the Main Admin Panel.
                </p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {authorizedMembers.map((member) => {
                  const roleMeta = FINANCE_ROLES_META[member.financeRole];
                  return (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                          style={{
                            backgroundColor: member.avatarColor || '#635BDB',
                          }}
                        >
                          {member.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {member.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {member.email} • {member.departmentName}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                          roleMeta.badgeTone === 'indigo'
                            ? 'bg-indigo-50 text-[#5249C9]'
                            : roleMeta.badgeTone === 'emerald'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-700'
                        )}
                      >
                        {roleMeta.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
