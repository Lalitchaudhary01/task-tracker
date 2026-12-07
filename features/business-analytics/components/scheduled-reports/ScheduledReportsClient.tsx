'use client';

import React, { useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Mail,
  MessageSquareOff,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ServerCog,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { PageHeader } from '@/components/common/PageHeader';
import {
  getScheduledReportsDashboardAction,
  pauseScheduledReportAction,
  resumeScheduledReportAction,
  retryScheduledExecutionAction,
  runScheduledReportNowAction,
} from '../../actions';
import type {
  AnalyticsPortalAccessContextDTO,
  AnalyticsScheduledReportDTO,
  ScheduledReportDeliveryChannel,
  ScheduledReportExecutionStatus,
  ScheduledReportFrequency,
  ScheduledReportsDashboardDTO,
  ScheduledReportStatus,
} from '../../types';

const CreateScheduleWizardModal = dynamic(
  () => import('./CreateScheduleWizardModal').then((m) => m.CreateScheduleWizardModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const ScheduleDetailDrawer = dynamic(
  () => import('./ScheduleDetailDrawer').then((m) => m.ScheduleDetailDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface ScheduledReportsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: ScheduledReportsDashboardDTO;
}

const SCHEDULE_STATUS_BADGE: Record<ScheduledReportStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-800 border-amber-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
  COMPLETED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const EXEC_STATUS_BADGE: Record<ScheduledReportExecutionStatus, string> = {
  PENDING: 'bg-slate-100 text-slate-700',
  RUNNING: 'bg-indigo-100 text-indigo-700',
  COMPLETED: 'bg-emerald-100 text-emerald-700',
  PARTIALLY_FAILED: 'bg-amber-100 text-amber-800',
  FAILED: 'bg-rose-100 text-rose-700',
  SKIPPED: 'bg-slate-200 text-slate-700',
};

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function describeCadence(s: AnalyticsScheduledReportDTO): string {
  if (s.frequency === 'DAILY') return `Daily at ${s.runTime}`;
  if (s.frequency === 'WEEKLY') {
    const dow =
      typeof s.dayOfWeek === 'number' ? WEEKDAY_SHORT[s.dayOfWeek] ?? 'Mon' : 'Mon';
    return `Every ${dow} at ${s.runTime}`;
  }
  if (s.frequency === 'MONTHLY') {
    return `Monthly Day ${s.dayOfMonth ?? 1} at ${s.runTime}`;
  }
  return s.quarterTiming === 'QUARTER_END'
    ? `Quarter-End at ${s.runTime}`
    : `Quarter-Start at ${s.runTime}`;
}

export function ScheduledReportsClient({
  context,
  initialData,
}: ScheduledReportsClientProps) {
  const [data, setData] = useState<ScheduledReportsDashboardDTO>(initialData);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ScheduledReportStatus>(
    'ALL'
  );
  const [frequencyFilter, setFrequencyFilter] = useState<
    'ALL' | ScheduledReportFrequency
  >('ALL');
  const [channelFilter, setChannelFilter] = useState<
    'ALL' | ScheduledReportDeliveryChannel
  >('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(initialData.page);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] =
    useState<AnalyticsScheduledReportDTO | null>(null);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(
    null
  );
  const [bannerMsg, setBannerMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const refresh = (overrides?: {
    nextStatus?: 'ALL' | ScheduledReportStatus;
    nextFreq?: 'ALL' | ScheduledReportFrequency;
    nextChannel?: 'ALL' | ScheduledReportDeliveryChannel;
    nextSearch?: string;
    nextPage?: number;
  }) => {
    const st = overrides?.nextStatus ?? statusFilter;
    const fq = overrides?.nextFreq ?? frequencyFilter;
    const ch = overrides?.nextChannel ?? channelFilter;
    const sr = overrides?.nextSearch ?? search;
    const pg = overrides?.nextPage ?? page;

    startTransition(async () => {
      const res = await getScheduledReportsDashboardAction({
        workspaceId: context.workspaceId,
        status: st,
        frequency: fq,
        deliveryChannel: ch,
        search: sr.trim() ? sr.trim() : undefined,
        page: pg,
        pageSize: data.pageSize,
      });
      if (!res.success) {
        setBannerMsg({ type: 'error', text: res.error });
        return;
      }
      setData(res.data);
      setPage(res.data.page);
    });
  };

  const handleQuickRun = (scheduleId: string) => {
    setBannerMsg(null);
    startTransition(async () => {
      const res = await runScheduledReportNowAction({
        workspaceId: context.workspaceId,
        scheduleId,
      });
      if (!res.success) {
        setBannerMsg({ type: 'error', text: res.error });
        return;
      }
      const exStatus = res.data.execution?.status ?? 'COMPLETED';
      setBannerMsg({
        type: exStatus === 'COMPLETED' ? 'success' : 'error',
        text:
          exStatus === 'COMPLETED'
            ? `"${res.data.schedule.name}" executed and delivered (${res.data.execution?.deliveredCount ?? 0} recipient(s)).`
            : `"${res.data.schedule.name}" finished with status ${exStatus}: ${res.data.execution?.errorSummary || 'See execution details.'}`,
      });
      refresh();
    });
  };

  const handleQuickPauseResume = (s: AnalyticsScheduledReportDTO) => {
    setBannerMsg(null);
    startTransition(async () => {
      const res =
        s.status === 'ACTIVE'
          ? await pauseScheduledReportAction({
              workspaceId: context.workspaceId,
              scheduleId: s.id,
            })
          : await resumeScheduledReportAction({
              workspaceId: context.workspaceId,
              scheduleId: s.id,
            });
      if (!res.success) {
        setBannerMsg({ type: 'error', text: res.error });
        return;
      }
      setBannerMsg({
        type: 'success',
        text: `Schedule "${res.data.name}" is now ${res.data.status}.`,
      });
      refresh();
    });
  };

  const handleRetryExecution = (executionId: string) => {
    setBannerMsg(null);
    startTransition(async () => {
      const res = await retryScheduledExecutionAction({
        workspaceId: context.workspaceId,
        executionId,
      });
      if (!res.success) {
        setBannerMsg({ type: 'error', text: res.error });
        return;
      }
      setBannerMsg({
        type: res.data.execution?.status === 'COMPLETED' ? 'success' : 'error',
        text: `Retry finished with status ${res.data.execution?.status ?? 'COMPLETED'}.`,
      });
      refresh();
    });
  };

  const totalPages = Math.max(
    1,
    Math.ceil(data.totalScheduleCount / Math.max(1, data.pageSize))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled Reports & Automation"
        subtitle="Configure automated recurring MIS & custom report deliveries with RBAC revalidation and audit logs."
        badge={
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            Phase 9 · {data.timezone}
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => refresh()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            {data.canManageSchedules && (
              <button
                type="button"
                onClick={() => {
                  setEditingSchedule(null);
                  setWizardOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Schedule
              </button>
            )}
          </div>
        }
      />

      {bannerMsg && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs ${
            bannerMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {bannerMsg.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-current/70 hover:text-current"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Integration & Automation Readiness Disclosure */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
            <Bell className="h-4 w-4 text-emerald-600" />
            In-App Notifications: Ready
          </div>
          <p className="mt-1 text-emerald-800/80">
            Active DB delivery for authorized workspace recipients with live RBAC verification.
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 text-xs ${
            data.integrations.emailConfigured
              ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900'
              : 'border-amber-200 bg-amber-50/60 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <Mail className="h-4 w-4" />
            Email Relay:{' '}
            {data.integrations.emailConfigured
              ? `Ready (${data.integrations.emailProvider})`
              : 'Not Configured'}
          </div>
          <p className="mt-1 opacity-85">{data.integrations.emailMessage}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <MessageSquareOff className="h-4 w-4 text-slate-500" />
            WhatsApp Analytics: Blocked
          </div>
          <p className="mt-1 text-slate-600">
            Only Finance installment templates exist; analytics digests cannot dispatch via WhatsApp yet.
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 text-xs ${
            data.integrations.cronSecretConfigured
              ? 'border-indigo-200 bg-indigo-50/50 text-indigo-950'
              : 'border-amber-200 bg-amber-50/60 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <ServerCog className="h-4 w-4" />
            Cron Endpoint:{' '}
            {data.integrations.cronSecretConfigured
              ? 'Secret Configured'
              : 'CRON_SECRET Unset'}
          </div>
          <p className="mt-1 opacity-85">{data.integrations.cronMessage}</p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Scheduled Reports
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {data.summary.totalSchedules}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {data.summary.cancelledSchedules} cancelled
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Active Schedules
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700">
            {data.summary.activeSchedules}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Eligible for cron dispatch
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Paused Schedules
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700">
            {data.summary.pausedSchedules}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Awaiting manual resume
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Successful Executions
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {data.summary.successfulExecutions}
          </div>
          <div className="mt-1 text-[11px] text-emerald-600">
            All recipients delivered
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Failed Executions
          </div>
          <div className="mt-1.5 text-2xl font-bold text-rose-700">
            {data.summary.failedExecutions}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {data.summary.partiallyFailedExecutions} partial failure(s)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Next Scheduled Execution
          </div>
          <div className="mt-1.5 text-sm font-semibold text-slate-900">
            {data.summary.nextScheduledExecutionAt
              ? new Date(data.summary.nextScheduledExecutionAt).toLocaleString()
              : 'None queued'}
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-500">
            {data.summary.nextScheduledReportName ?? 'No active future runs'}
          </div>
        </div>
      </div>

      {/* Filters + Schedules Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearch(val);
                  refresh({ nextSearch: val, nextPage: 1 });
                }}
                placeholder="Search schedules or report key..."
                className="w-60 rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-hidden"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value as 'ALL' | ScheduledReportStatus;
                setStatusFilter(nextStatus);
                refresh({ nextStatus, nextPage: 1 });
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <select
              value={frequencyFilter}
              onChange={(e) => {
                const nextFreq = e.target.value as 'ALL' | ScheduledReportFrequency;
                setFrequencyFilter(nextFreq);
                refresh({ nextFreq, nextPage: 1 });
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Frequencies</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
            </select>

            <select
              value={channelFilter}
              onChange={(e) => {
                const nextChannel = e.target.value as
                  | 'ALL'
                  | ScheduledReportDeliveryChannel;
                setChannelFilter(nextChannel);
                refresh({ nextChannel, nextPage: 1 });
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Channels</option>
              <option value="IN_APP">In-App</option>
              <option value="EMAIL">Email</option>
            </select>
          </div>

          <span className="text-xs text-slate-500">
            Showing {data.schedules.length} of {data.totalScheduleCount}{' '}
            schedule(s)
          </span>
        </div>

        {data.schedules.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No scheduled reports match your filters"
              description="Create a recurring MIS or custom report automation with timezone-aware delivery and permission revalidation."
              action={
                data.canManageSchedules ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSchedule(null);
                      setWizardOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create First Schedule
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Report & Source</th>
                  <th className="px-4 py-3">Cadence & TZ</th>
                  <th className="px-4 py-3">Delivery</th>
                  <th className="px-4 py-3">Recipients</th>
                  <th className="px-4 py-3">Last Execution</th>
                  <th className="px-4 py-3">Next Execution</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.schedules.map((s) => (
                  <tr
                    key={s.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedScheduleId(s.id)}
                        className="text-left font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {s.name}
                      </button>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {s.reportLabel} · {s.reportCategoryLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <div className="font-medium">{describeCadence(s)}</div>
                      <div className="text-[11px] text-slate-500">
                        {s.timezone} · {s.dateRangePreset}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        {s.deliveryChannel} · {s.exportFormat}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {s.recipients.length} recipient(s)
                    </td>
                    <td className="px-4 py-3.5">
                      {s.lastRunAt ? (
                        <div>
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              s.lastRunStatus
                                ? EXEC_STATUS_BADGE[s.lastRunStatus]
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.lastRunStatus ?? 'RAN'}
                          </span>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {new Date(s.lastRunAt).toLocaleString()}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Never run</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {s.nextRunAt
                        ? new Date(s.nextRunAt).toLocaleString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${SCHEDULE_STATUS_BADGE[s.status]}`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {data.canExecuteSchedules &&
                          s.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleQuickRun(s.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                              title="Execute schedule immediately"
                            >
                              <Play className="h-3 w-3" />
                              Run Now
                            </button>
                          )}
                        {data.canManageSchedules &&
                          (s.status === 'ACTIVE' || s.status === 'PAUSED') && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleQuickPauseResume(s)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <PauseCircle className="h-3 w-3" />
                              {s.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setSelectedScheduleId(s.id)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || isPending}
                onClick={() => refresh({ nextPage: page - 1 })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages || isPending}
                onClick={() => refresh({ nextPage: page + 1 })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent Execution History */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Execution History
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Info className="h-3.5 w-3.5" />
            Secrets and raw report contents are never logged
          </span>
        </div>

        {data.recentExecutions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No report executions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Schedule</th>
                  <th className="px-4 py-3">Trigger & Actor</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3">Format / Rows</th>
                  <th className="px-4 py-3">Delivery Counts</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentExecutions.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedScheduleId(ex.scheduleId)}
                        className="font-medium text-slate-900 hover:text-indigo-600"
                      >
                        {ex.scheduleName}
                      </button>
                      {ex.errorSummary && (
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-rose-600">
                          <XCircle className="h-3 w-3 shrink-0" />
                          <span className="max-w-xs truncate">
                            {ex.errorSummary}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {ex.triggerType}
                        {ex.retryCount > 0 ? ` #${ex.retryCount}` : ''}
                      </span>{' '}
                      <span className="text-slate-600">
                        · {ex.triggeredByName}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {new Date(ex.startedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {ex.exportFormat} · {ex.rowCount} rows
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {ex.deliveredCount} ok · {ex.failedCount} fail ·{' '}
                      {ex.skippedCount} skip
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${EXEC_STATUS_BADGE[ex.status]}`}
                      >
                        {ex.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {data.canExecuteSchedules &&
                      (ex.status === 'FAILED' ||
                        ex.status === 'PARTIALLY_FAILED') ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRetryExecution(ex.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Retry
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {wizardOpen && (
        <CreateScheduleWizardModal
          key={editingSchedule?.id ?? 'new-schedule'}
          workspaceId={context.workspaceId}
          defaultTimezone={data.timezone}
          integrations={data.integrations}
          availableSources={data.availableSources}
          workspaceUsers={data.workspaceUsers}
          initialSchedule={editingSchedule}
          onClose={() => {
            setWizardOpen(false);
            setEditingSchedule(null);
          }}
          onSaved={() => {
            setWizardOpen(false);
            setEditingSchedule(null);
            setBannerMsg({
              type: 'success',
              text: 'Scheduled report saved successfully.',
            });
            refresh();
          }}
        />
      )}

      {selectedScheduleId && (
        <ScheduleDetailDrawer
          key={selectedScheduleId}
          workspaceId={context.workspaceId}
          scheduleId={selectedScheduleId}
          canManageSchedules={data.canManageSchedules}
          canExecuteSchedules={data.canExecuteSchedules}
          onClose={() => setSelectedScheduleId(null)}
          onEdit={(schedule) => {
            setSelectedScheduleId(null);
            setEditingSchedule(schedule);
            setWizardOpen(true);
          }}
          onChanged={() => refresh()}
        />
      )}
    </div>
  );
}
