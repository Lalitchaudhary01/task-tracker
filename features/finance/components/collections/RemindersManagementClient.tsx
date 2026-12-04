'use client';

import React, { useState } from 'react';
import {
  BellRing,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  initializeRecommendedRulesAction,
  listRemindersDataAction,
  runReminderJobActionAction,
  runReminderSchedulerNowAction,
  saveReminderRuleAction,
  toggleReminderRuleAction,
} from '../../actions/reminder.actions';
import type {
  CollectionChannelType,
  ReminderJobStatus,
  ReminderRuleTriggerType,
  RemindersManagementResponseDTO,
} from '../../types';
import { CollectionsSubnav } from './CollectionsSubnav';

function jobStatusBadge(status: ReminderJobStatus) {
  switch (status) {
    case 'DELIVERED':
    case 'READ':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'SENT':
    case 'ACCEPTED':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'FAILED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'CANCELLED':
    case 'SKIPPED':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'SCHEDULED':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

export function RemindersManagementClient({
  initialData,
}: {
  initialData: RemindersManagementResponseDTO;
}) {
  const [data, setData] = useState<RemindersManagementResponseDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'EMAIL' | 'WHATSAPP'>('ALL');
  const [page, setPage] = useState(1);

  // Rule Create Modal State
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] =
    useState<ReminderRuleTriggerType>('BEFORE_DUE');
  const [dayOffset, setDayOffset] = useState(3);
  const [repeatIntervalDays, setRepeatIntervalDays] = useState(7);
  const [maxOccurrences, setMaxOccurrences] = useState(1);
  const [ruleChannels, setRuleChannels] = useState<CollectionChannelType[]>([
    'EMAIL',
  ]);
  const [waTemplateName, setWaTemplateName] = useState('');
  const [waTemplateApproved, setWaTemplateApproved] = useState(false);
  const [subjectTemplate, setSubjectTemplate] = useState(
    'Payment Reminder: {{installmentReference}} due {{dueDate}}'
  );
  const [savingRule, setSavingRule] = useState(false);

  const reload = async (nextPage = page) => {
    setLoading(true);
    const res = await listRemindersDataAction({
      workspaceId: data.context.workspaceId,
      search,
      status: statusFilter,
      channel: channelFilter,
      page: nextPage,
      pageSize: 15,
    });
    if (res.ok) {
      setData(res.data);
      setPage(res.data.page);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
    setLoading(false);
  };

  const handleLoadDefaults = async () => {
    setFeedback(null);
    const res = await initializeRecommendedRulesAction(data.context.workspaceId);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Loaded ${res.data.createdCount} recommended reminder rule(s).`,
      });
      await reload(1);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleToggleRule = async (ruleId: string, isEnabled: boolean) => {
    const res = await toggleReminderRuleAction({
      workspaceId: data.context.workspaceId,
      ruleId,
      isEnabled,
    });
    if (res.ok) {
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRule(true);
    setFeedback(null);
    const res = await saveReminderRuleAction({
      workspaceId: data.context.workspaceId,
      name: ruleName,
      triggerType,
      dayOffset: triggerType === 'ON_DUE' ? 0 : dayOffset,
      repeatIntervalDays:
        triggerType === 'RECURRING_OVERDUE' ? repeatIntervalDays : null,
      maxOccurrences: triggerType === 'RECURRING_OVERDUE' ? maxOccurrences : 1,
      channels: ruleChannels,
      isEnabled: true,
      whatsappTemplateName: waTemplateName,
      whatsappTemplateLanguage: 'en',
      whatsappTemplateApproved: waTemplateApproved,
      emailSubjectTemplate: subjectTemplate,
      priorityOrder: data.rules.length + 1,
    });
    setSavingRule(false);
    if (res.ok) {
      setRuleModalOpen(false);
      setRuleName('');
      setFeedback({ type: 'success', text: `Reminder rule "${res.data.name}" saved.` });
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleRunSchedulerNow = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await runReminderSchedulerNowAction({
      workspaceId: data.context.workspaceId,
      dryRun: false,
    });
    setLoading(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.data.summaryMessage });
      await reload(1);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleJobAction = async (
    jobId: string,
    action: 'RETRY' | 'CANCEL'
  ) => {
    setFeedback(null);
    const res = await runReminderJobActionAction({
      workspaceId: data.context.workspaceId,
      jobId,
      action,
      reason:
        action === 'CANCEL' ? 'Cancelled by authorized Finance Admin.' : '',
    });
    if (res.ok) {
      setFeedback({ type: 'success', text: res.data.message });
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const toggleChannelSelection = (ch: CollectionChannelType) => {
    setRuleChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  };

  const totalPages = Math.max(1, Math.ceil(data.totalJobsCount / data.pageSize));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Reminder Rules & Dispatch Queue"
        subtitle="Configure automated timing rules, review WhatsApp template approvals, and retry/inspect scheduled dispatches."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reload()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>
            {data.context.canConfigureReminders && (
              <>
                <button
                  type="button"
                  onClick={handleRunSchedulerNow}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100"
                >
                  <Play className="h-3.5 w-3.5" />
                  Run Batch Evaluation
                </button>
                <button
                  type="button"
                  onClick={() => setRuleModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Reminder Rule
                </button>
              </>
            )}
          </div>
        }
      />

      <CollectionsSubnav />

      {!data.settings.isEnabled && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <strong>Automated background scheduler is currently paused.</strong>{' '}
            Enable it in Reminder Settings after configuring provider keys and `CRON_SECRET`.
            Last batch status: {data.settings.lastSchedulerRunSummary || data.settings.lastSchedulerRunStatus}.
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Configurable Rules Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Configured Reminder Rules ({data.rules.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              WhatsApp dispatch is blocked unless the rule or workspace template is verified as APPROVED.
            </p>
          </div>
          {data.rules.length === 0 && data.context.canConfigureReminders && (
            <button
              type="button"
              onClick={handleLoadDefaults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Recommended Rules (-3d, Due, +3d, +7d, Recurring)
            </button>
          )}
        </div>

        {data.rules.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            No reminder rules configured yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {rule.name}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      {rule.triggerType}
                      {rule.dayOffset > 0 ? ` (${rule.dayOffset}d)` : ''}
                    </span>
                    {rule.channels.map((ch) => (
                      <span
                        key={ch}
                        className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-[#5249C9]"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Subject: {rule.emailSubjectTemplate}
                    {rule.channels.includes('WHATSAPP') && (
                      <>
                        {' '}
                        • WhatsApp template:{' '}
                        <strong>{rule.whatsappTemplateName || 'None'}</strong> (
                        {rule.whatsappTemplateApproved
                          ? 'APPROVED'
                          : 'NOT APPROVED — Blocked'}
                        )
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {data.context.canConfigureReminders ? (
                    <button
                      type="button"
                      onClick={() => handleToggleRule(rule.id, !rule.isEnabled)}
                      className={cn(
                        'rounded-full px-3 py-1 text-[11px] font-semibold border',
                        rule.isEnabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      )}
                    >
                      {rule.isEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {rule.isEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dispatch Queue & Delivery History Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Reminder Dispatch Queue &amp; Delivery History ({data.totalJobsCount})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, client, installment..."
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="ACCEPTED">Provider Accepted</option>
              <option value="SENT">Sent</option>
              <option value="DELIVERED">Delivered</option>
              <option value="READ">Read</option>
              <option value="FAILED">Failed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="SKIPPED">Skipped</option>
            </select>
            <select
              value={channelFilter}
              onChange={(e) =>
                setChannelFilter(e.target.value as 'ALL' | 'EMAIL' | 'WHATSAPP')
              }
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Channels</option>
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>
            <button
              type="button"
              onClick={() => reload(1)}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Filter
            </button>
          </div>
        </div>

        {data.jobs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <BellRing className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-xs font-semibold text-slate-700">
              No reminder dispatch jobs yet
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Job &amp; Installment</th>
                  <th className="px-4 py-3">Channel / Rule</th>
                  <th className="px-4 py-3">Status &amp; Attempts</th>
                  <th className="px-4 py-3">Provider Ref / Error</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-[11px] font-semibold text-[#5249C9]">
                        {job.jobReference}
                      </p>
                      <p className="font-semibold text-slate-900">
                        {job.clientName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {job.installmentReference} • Due {job.dueDate} •{' '}
                        {job.outstandingSnapshotDisplay}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                        {job.channel}
                      </span>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {job.ruleName || job.triggerKind}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          jobStatusBadge(job.status)
                        )}
                      >
                        {job.status}
                      </span>
                      <p className="mt-1 text-[10px] text-slate-500">
                        Attempts: {job.attemptCount}/{job.maxAttempts}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top max-w-xs">
                      {job.latestDelivery?.providerMessageId && (
                        <p className="font-mono text-[10px] text-slate-600 truncate">
                          ID: {job.latestDelivery.providerMessageId}
                        </p>
                      )}
                      {(job.lastError || job.skipOrCancelReason) && (
                        <p className="mt-0.5 text-[11px] text-rose-700">
                          {job.lastError || job.skipOrCancelReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <div className="flex justify-end gap-1.5">
                        {job.canRetry && data.context.canRetryReminders && (
                          <button
                            type="button"
                            onClick={() => handleJobAction(job.id, 'RETRY')}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                        {job.canCancel && data.context.canCancelReminders && (
                          <button
                            type="button"
                            onClick={() => handleJobAction(job.id, 'CANCEL')}
                            className="inline-flex items-center rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
            <span>
              Page {data.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => reload(data.page - 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= totalPages}
                onClick={() => reload(data.page + 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Reminder Rule Modal */}
      {ruleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleCreateRule}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Create Reminder Schedule Rule
              </h3>
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rule Name
              </label>
              <input
                type="text"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g., 5 Days After Due Escalation"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Timing Trigger
                </label>
                <select
                  value={triggerType}
                  onChange={(e) =>
                    setTriggerType(e.target.value as ReminderRuleTriggerType)
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="BEFORE_DUE">Before Due Date</option>
                  <option value="ON_DUE">On Due Date</option>
                  <option value="AFTER_DUE">After Due Date</option>
                  <option value="RECURRING_OVERDUE">Recurring Overdue</option>
                </select>
              </div>
              {triggerType !== 'ON_DUE' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Offset (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={dayOffset}
                    onChange={(e) => setDayOffset(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              )}
            </div>

            {triggerType === 'RECURRING_OVERDUE' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Repeat Every (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={repeatIntervalDays}
                    onChange={(e) => setRepeatIntervalDays(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Occurrences
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={maxOccurrences}
                    onChange={(e) => setMaxOccurrences(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Channels
              </label>
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={ruleChannels.includes('EMAIL')}
                    onChange={() => toggleChannelSelection('EMAIL')}
                  />
                  Email
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={ruleChannels.includes('WHATSAPP')}
                    onChange={() => toggleChannelSelection('WHATSAPP')}
                  />
                  WhatsApp Template
                </label>
              </div>
            </div>

            {ruleChannels.includes('WHATSAPP') && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <input
                  type="text"
                  value={waTemplateName}
                  onChange={(e) => setWaTemplateName(e.target.value)}
                  placeholder="Exact Meta approved template name (e.g. payment_due_notice)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={waTemplateApproved}
                    onChange={(e) => setWaTemplateApproved(e.target.checked)}
                  />
                  Confirm Meta Business Manager status is APPROVED
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Subject Template
              </label>
              <input
                type="text"
                required
                value={subjectTemplate}
                onChange={(e) => setSubjectTemplate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRule || ruleChannels.length === 0}
                className="rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {savingRule ? 'Saving...' : 'Save Rule'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
