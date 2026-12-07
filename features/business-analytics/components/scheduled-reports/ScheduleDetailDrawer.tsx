'use client';

import React, { useEffect, useState, useTransition } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Edit3,
  PauseCircle,
  Play,
  RotateCcw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  cancelScheduledReportAction,
  getScheduledReportDetailAction,
  pauseScheduledReportAction,
  resumeScheduledReportAction,
  retryScheduledExecutionAction,
  runScheduledReportNowAction,
} from '../../actions';
import type {
  AnalyticsScheduledReportDTO,
  ScheduledReportDetailDTO,
  ScheduledReportExecutionStatus,
} from '../../types';

interface ScheduleDetailDrawerProps {
  workspaceId: string;
  scheduleId: string;
  canManageSchedules: boolean;
  canExecuteSchedules: boolean;
  onClose: () => void;
  onEdit: (schedule: AnalyticsScheduledReportDTO) => void;
  onChanged: () => void;
}

const EXEC_STATUS_BADGE: Record<ScheduledReportExecutionStatus, string> = {
  PENDING: 'bg-slate-100 text-slate-700',
  RUNNING: 'bg-indigo-100 text-indigo-700',
  COMPLETED: 'bg-emerald-100 text-emerald-700',
  PARTIALLY_FAILED: 'bg-amber-100 text-amber-800',
  FAILED: 'bg-rose-100 text-rose-700',
  SKIPPED: 'bg-slate-200 text-slate-700',
};

export function ScheduleDetailDrawer({
  workspaceId,
  scheduleId,
  canManageSchedules,
  canExecuteSchedules,
  onClose,
  onEdit,
  onChanged,
}: ScheduleDetailDrawerProps) {
  const [detail, setDetail] = useState<ScheduledReportDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isPending, startTransition] = useTransition();

  const reloadDetail = async () => {
    const res = await getScheduledReportDetailAction({
      workspaceId,
      scheduleId,
    });
    if (!res.success) {
      setErrorMsg(res.error);
      setLoading(false);
      return;
    }
    setDetail(res.data);
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    getScheduledReportDetailAction({ workspaceId, scheduleId }).then((res) => {
      if (!active) return;
      if (!res.success) {
        setErrorMsg(res.error);
      } else {
        setDetail(res.data);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [workspaceId, scheduleId]);

  const handlePauseOrResume = () => {
    if (!detail) return;
    setErrorMsg(null);
    setActionMsg(null);
    startTransition(async () => {
      const res =
        detail.schedule.status === 'ACTIVE'
          ? await pauseScheduledReportAction({
              workspaceId,
              scheduleId: detail.schedule.id,
            })
          : await resumeScheduledReportAction({
              workspaceId,
              scheduleId: detail.schedule.id,
            });
      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }
      setActionMsg(
        res.data.status === 'PAUSED'
          ? 'Schedule paused cleanly.'
          : 'Schedule resumed and next run recalculated.'
      );
      await reloadDetail();
      onChanged();
    });
  };

  const handleRunNow = () => {
    if (!detail) return;
    setErrorMsg(null);
    setActionMsg(null);
    startTransition(async () => {
      const res = await runScheduledReportNowAction({
        workspaceId,
        scheduleId: detail.schedule.id,
      });
      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }
      setActionMsg(
        `Manual run finished with status: ${res.data.execution?.status ?? 'COMPLETED'}.`
      );
      await reloadDetail();
      onChanged();
    });
  };

  const handleRetry = (executionId: string) => {
    setErrorMsg(null);
    setActionMsg(null);
    startTransition(async () => {
      const res = await retryScheduledExecutionAction({
        workspaceId,
        executionId,
      });
      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }
      setActionMsg(
        `Retry finished with status: ${res.data.execution?.status ?? 'COMPLETED'}.`
      );
      await reloadDetail();
      onChanged();
    });
  };

  const handleCancel = () => {
    if (!detail) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelScheduledReportAction({
        workspaceId,
        scheduleId: detail.schedule.id,
        reason: cancelReason.trim(),
      });
      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }
      setCancelling(false);
      setActionMsg('Schedule cancelled and audit history preserved.');
      await reloadDetail();
      onChanged();
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scheduled Report Details"
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {detail?.schedule.name ?? 'Schedule Details'}
            </h2>
            <p className="text-xs text-slate-500">
              {detail
                ? `${detail.schedule.reportLabel} · ${detail.schedule.frequency} @ ${detail.schedule.runTime} (${detail.schedule.timezone})`
                : 'Loading schedule governance telemetry...'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {actionMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : detail ? (
            <>
              {/* Action Controls */}
              <div className="flex flex-wrap gap-2">
                {canExecuteSchedules && detail.schedule.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleRunNow}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Now
                  </button>
                )}

                {canManageSchedules && detail.schedule.status !== 'CANCELLED' && (
                  <>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => onEdit(detail.schedule)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit Schedule
                    </button>

                    {(detail.schedule.status === 'ACTIVE' ||
                      detail.schedule.status === 'PAUSED') && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handlePauseOrResume}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        {detail.schedule.status === 'ACTIVE'
                          ? 'Pause'
                          : 'Resume'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setCancelling((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Cancel Schedule
                    </button>
                  </>
                )}
              </div>

              {cancelling && (
                <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-4">
                  <label className="block text-xs font-semibold text-rose-900">
                    Cancellation Reason (optional audit note)
                  </label>
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Replaced by consolidated monthly finance pack..."
                    className="w-full rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCancelling(false)}
                      className="rounded-lg px-3 py-1 text-xs text-slate-600 hover:bg-white"
                    >
                      Keep Active
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleCancel}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Metadata */}
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Status</span>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {detail.schedule.status}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Next Execution</span>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {detail.schedule.nextRunAt
                      ? new Date(detail.schedule.nextRunAt).toLocaleString()
                      : 'None scheduled'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Delivery & Format</span>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {detail.schedule.deliveryChannel} ·{' '}
                    {detail.schedule.exportFormat}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Created By</span>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {detail.schedule.createdByName}
                  </div>
                </div>
              </div>

              {/* Recipients */}
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Users className="h-3.5 w-3.5" />
                  Configured Recipients ({detail.schedule.recipients.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {detail.schedule.recipients.map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                    >
                      <span className="font-medium">{r.displayName}</span>
                      <span className="text-slate-400">
                        ({r.recipientType === 'EXTERNAL_EMAIL' ? 'External' : r.roleName ?? 'User'})
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Execution History */}
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  Execution & Delivery History ({detail.executions.length})
                </h3>
                {detail.executions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                    No executions recorded yet. Use &ldquo;Run Now&rdquo; to test this schedule immediately.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {detail.executions.map((ex) => {
                      const canRetry =
                        canExecuteSchedules &&
                        (ex.status === 'FAILED' ||
                          ex.status === 'PARTIALLY_FAILED') &&
                        ex.retryCount < detail.schedule.maxRetries &&
                        detail.schedule.status !== 'CANCELLED';
                      return (
                        <div
                          key={ex.id}
                          className="rounded-xl border border-slate-200 p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${EXEC_STATUS_BADGE[ex.status]}`}
                              >
                                {ex.status}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {ex.triggerType}
                                {ex.retryCount > 0 ? ` #${ex.retryCount}` : ''}
                              </span>
                              <span className="text-slate-500">
                                {new Date(ex.startedAt).toLocaleString()}
                              </span>
                            </div>

                            {canRetry && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleRetry(ex.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Retry
                              </button>
                            )}
                          </div>

                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                            <span>Actor: {ex.triggeredByName}</span>
                            <span>Rows: {ex.rowCount}</span>
                            <span>
                              Delivered: {ex.deliveredCount} / Failed:{' '}
                              {ex.failedCount} / Skipped: {ex.skippedCount}
                            </span>
                            {ex.artifactName && (
                              <span>
                                Artifact: {ex.artifactName} (
                                {ex.artifactSizeBytes ?? 0} B)
                              </span>
                            )}
                          </div>

                          {ex.errorSummary && (
                            <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                              {ex.errorSummary}
                            </p>
                          )}

                          {ex.deliveryDetails.length > 0 && (
                            <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                              {ex.deliveryDetails.map((d, idx) => (
                                <div
                                  key={`${ex.id}-${idx}`}
                                  className="flex items-center justify-between text-[11px]"
                                >
                                  <span className="font-medium text-slate-700">
                                    {d.recipientLabel}
                                  </span>
                                  <span
                                    className={
                                      d.status === 'DELIVERED'
                                        ? 'text-emerald-700'
                                        : d.status === 'SKIPPED'
                                          ? 'text-amber-700'
                                          : 'text-rose-700'
                                    }
                                  >
                                    {d.status}: {d.reason}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <span>{detail.auditNote}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
