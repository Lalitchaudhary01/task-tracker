'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Landmark,
  Layers,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import { getFinanceOverviewAction } from '../../actions/finance-dashboard.actions';
import type { FinanceOverviewDTO } from '../../types';
import { formatFinanceRoleDisplay } from '../../utils/format';

interface FinanceOverviewClientProps {
  initialData: FinanceOverviewDTO;
}

export function FinanceOverviewClient({
  initialData,
}: FinanceOverviewClientProps) {
  const [overview, setOverview] = useState<FinanceOverviewDTO>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRefresh = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    const res = await getFinanceOverviewAction({
      workspaceId: overview.context.workspaceId,
    });
    if (res.ok) {
      setOverview(res.data);
    } else {
      setErrorMsg(res.error);
    }
    setRefreshing(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Overview"
        subtitle="Unified database-backed summary across contracts, payment schedules, installments, Razorpay, collections, and milestones."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
              />
              Refresh
            </button>
            <Link
              href="/finance/schedules"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <CalendarClock className="h-3.5 w-3.5 text-[#635BDB]" />
              Payment Schedules
            </Link>
            <Link
              href="/finance/settings"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              <Settings className="h-3.5 w-3.5" />
              {overview.context.canEditSettings
                ? 'Configure Settings'
                : 'Finance Settings'}
            </Link>
          </div>
        }
      />

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Workspace Status Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-[#635BDB]">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  {overview.profile.legalBusinessName}
                </h2>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#5249C9]">
                  Phase 2 Schedules &amp; Installments Active
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {overview.profile.defaultCurrency} ({overview.profile.currencyFormat})
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Signed in with{' '}
                <span className="font-semibold text-slate-700">
                  {formatFinanceRoleDisplay(overview.context.effectiveRole)}
                </span>{' '}
                access. Figures below are aggregated directly from verified workspace database records.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {overview.pendingVerificationCount > 0 && (
              <Link
                href="/finance/installments"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-semibold text-[#5249C9] hover:bg-indigo-100/70"
              >
                <Layers className="h-3.5 w-3.5" />
                {overview.pendingVerificationCount} Manual Payment
                {overview.pendingVerificationCount === 1 ? '' : 's'} Pending Verification
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-medium text-amber-800">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Razorpay: {overview.profile.razorpayStatusLabel}
            </span>
            {overview.context.canManageFinanceAccessInAdmin && (
              <Link
                href="/admin/finance-access"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                <Users className="h-3.5 w-3.5 text-slate-500" />
                Manage Access ({overview.activeFinanceUsersCount})
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 6 Database-Backed Summary Cards */}
      <section aria-label="Financial summary metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {overview.summaryCards.map((card) => (
            <div
              key={card.key}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {card.label}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    <Clock className="h-2.5 w-2.5" />
                    {card.statusLabel}
                  </span>
                </div>
                <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {card.valueDisplay}
                </p>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] leading-relaxed text-slate-500">
                {card.helperText}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Milestone Payment & Work-Release Strip */}
      <section aria-label="Milestone payment and release readiness">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Milestone Payment Clearance &amp; Work-Release Gates
              </h3>
              <p className="text-[11px] text-slate-500">
                Real-time summary of project milestones across payment clearance and release governance.
              </p>
            </div>
            <Link
              href="/finance/milestones"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
            >
              Manage Milestones
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <p className="text-[10.5px] text-slate-500">Total Milestones</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {overview.milestoneMetrics.total}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <p className="text-[10.5px] text-slate-500">Payment Pending</p>
              <p className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums">
                {overview.milestoneMetrics.paymentPending}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <p className="text-[10.5px] text-slate-500">Ready for Release</p>
              <p className="mt-0.5 text-lg font-bold text-[#5249C9] tabular-nums">
                {overview.milestoneMetrics.readyForRelease}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <p className="text-[10.5px] text-slate-500">Released</p>
              <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">
                {overview.milestoneMetrics.released}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 col-span-2 sm:col-span-1">
              <p className="text-[10.5px] text-slate-500">On Hold</p>
              <p className="mt-0.5 text-lg font-bold text-rose-700 tabular-nums">
                {overview.milestoneMetrics.onHold}
              </p>
            </div>
          </div>
        </div>

        {overview.collectionMetrics && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Collections &amp; Payment Reminders (Phase 5)
                </p>
                <p className="text-[11px] text-slate-500">
                  Live outstanding balances, due-window installments, and WhatsApp/Email dispatch telemetry.
                </p>
              </div>
              <Link
                href="/finance/collections"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
              >
                Open Collections
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Overdue Receivable</p>
                <p className="mt-0.5 text-base font-bold text-rose-700 tabular-nums">
                  {overview.collectionMetrics.totalOverdueDisplay}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Due Today</p>
                <p className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums">
                  {overview.collectionMetrics.dueTodayCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Due Next 7 Days</p>
                <p className="mt-0.5 text-lg font-bold text-[#5249C9] tabular-nums">
                  {overview.collectionMetrics.dueNext7DaysCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Reminders Dispatched</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">
                  {overview.collectionMetrics.remindersSentCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 col-span-2 sm:col-span-1">
                <p className="text-[10.5px] text-slate-500">Failed Dispatches</p>
                <p className="mt-0.5 text-lg font-bold text-rose-700 tabular-nums">
                  {overview.collectionMetrics.remindersFailedCount}
                </p>
              </div>
            </div>
          </div>
        )}

        {overview.contractMetrics && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Contracts &amp; Financial Reports
                </p>
                <p className="text-[11px] text-slate-500">
                  Contract approval status, schedule consistency alerts, and audited report exports.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/finance/contracts"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
                >
                  Contracts
                  <ArrowRight className="h-3 w-3" />
                </Link>
                <Link
                  href="/finance/reports"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
                >
                  Financial Reports
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Total Contracts</p>
                <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                  {overview.contractMetrics.totalContracts}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Pending Review</p>
                <p className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums">
                  {overview.contractMetrics.pendingReviewCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Active Contracts</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">
                  {overview.contractMetrics.activeContractsCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="text-[10.5px] text-slate-500">Active Value</p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                  {overview.contractMetrics.activeContractValueDisplay}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 col-span-2 sm:col-span-1">
                <p className="text-[10.5px] text-slate-500">Mismatches</p>
                <p className="mt-0.5 text-lg font-bold text-rose-700 tabular-nums">
                  {overview.contractMetrics.mismatchCount}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recently Created Schedules & Recent Audit Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Payment Schedules + Readiness */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <CalendarClock className="h-4 w-4 text-[#635BDB]" />
                  Recently Created Payment Schedules
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Latest workspace payment plans and their settlement progress.
                </p>
              </div>
              <Link
                href="/finance/schedules"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BDB] hover:underline"
              >
                View All
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {overview.recentSchedules.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-8 text-center">
                <CalendarClock className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  No payment schedules created yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Create your first client payment schedule to begin tracking installments and manual settlements.
                </p>
                {overview.context.canCreateSchedules && (
                  <Link
                    href="/finance/schedules"
                    className="mt-3 inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
                  >
                    Create Payment Schedule
                  </Link>
                )}
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {overview.recentSchedules.map((sch) => (
                  <Link
                    key={sch.id}
                    href={`/finance/schedules?scheduleId=${encodeURIComponent(sch.id)}`}
                    className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/80 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
                          {sch.scheduleReference}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {sch.clientName}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {sch.serviceName} • {sch.installmentsCount} installment
                        {sch.installmentsCount === 1 ? '' : 's'}
                        {sch.nextDueDate ? ` • Next due ${sch.nextDueDate}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-slate-900 tabular-nums">
                        {sch.totalAmountDisplay}
                      </p>
                      <span
                        className={cn(
                          'mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          sch.status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : sch.status === 'PARTIALLY_PAID'
                              ? 'bg-amber-50 text-amber-700'
                              : sch.status === 'CANCELLED'
                                ? 'bg-rose-50 text-rose-700'
                                : sch.status === 'DRAFT'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-indigo-50 text-[#5249C9]'
                        )}
                      >
                        {sch.status.replace('_', ' ')}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
              Workspace Integration Readiness
            </h3>
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Schedules, Milestones, Collections, Contracts &amp; Reports
                </span>
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Active
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                <span className="font-medium text-slate-700">
                  Razorpay Online Gateway
                </span>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                    overview.razorpayStatus.isConfigured
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  )}
                >
                  {overview.razorpayStatus.statusLabel}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                <span className="font-medium text-slate-700">
                  Reminder Dispatch Channels
                </span>
                <Link
                  href="/finance/collections/settings"
                  className="text-[11px] font-semibold text-[#635BDB] hover:underline"
                >
                  Inspect Settings →
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Finance Audit Activity */}
        <div className="lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 h-full">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Activity className="h-4 w-4 text-[#635BDB]" />
                  Recent Finance Governance &amp; Ledger Activity
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Audit log of schedules, installments, manual payments, settings, and access changes.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {overview.recentEvents.length} events
              </span>
            </div>

            {overview.recentEvents.length === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
                <Activity className="h-7 w-7 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  No Finance activity recorded yet
                </p>
                <p className="mt-1 max-w-sm text-[11.5px] text-slate-500">
                  Actions on payment schedules, installments, manual payments, and settings appear here automatically.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {overview.recentEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9]">
                          {evt.action}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-800">
                          {evt.targetLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        By {evt.actorName} ({evt.actorRole})
                      </p>
                    </div>
                    <time className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                      {new Date(evt.createdAt).toLocaleString()}
                    </time>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
