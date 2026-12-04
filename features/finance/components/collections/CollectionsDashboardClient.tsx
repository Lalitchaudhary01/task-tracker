'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  assignCollectionEmployeeAction,
  loadCollectionsDashboardAction,
  toggleInstallmentDisputeAction,
} from '../../actions/collections.actions';
import { sendManualReminderAction } from '../../actions/reminder.actions';
import type {
  CollectionChannelType,
  CollectionInstallmentItemDTO,
  CollectionPriority,
  CollectionsDashboardResponseDTO,
} from '../../types';
import { CollectionsSubnav } from './CollectionsSubnav';

function priorityBadgeClass(priority: CollectionPriority) {
  switch (priority) {
    case 'CRITICAL':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'HIGH':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'MEDIUM':
      return 'border-indigo-200 bg-indigo-50 text-[#5249C9]';
    case 'LOW':
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

export function CollectionsDashboardClient({
  initialData,
}: {
  initialData: CollectionsDashboardResponseDTO;
}) {
  const [data, setData] = useState<CollectionsDashboardResponseDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [bucket, setBucket] = useState<
    'ALL' | 'OVERDUE' | 'DUE_TODAY' | 'NEXT_7_DAYS' | 'PARTIALLY_PAID' | 'PENDING_VERIFICATION'
  >('ALL');
  const [paymentStatus, setPaymentStatus] = useState('ALL');
  const [clientId, setClientId] = useState('ALL');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('ALL');
  const [sortBy, setSortBy] = useState<
    'OVERDUE_DAYS_DESC' | 'DUE_DATE_ASC' | 'OUTSTANDING_DESC' | 'CLIENT_ASC'
  >('OVERDUE_DAYS_DESC');
  const [page, setPage] = useState(1);

  // Manual Reminder Modal State
  const [reminderTarget, setReminderTarget] =
    useState<CollectionInstallmentItemDTO | null>(null);
  const [manualChannels, setManualChannels] = useState<CollectionChannelType[]>([
    'EMAIL',
  ]);
  const [attachLink, setAttachLink] = useState(true);
  const [customNote, setCustomNote] = useState('');
  const [whatsappTemplateName, setWhatsappTemplateName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchDashboard = async (overrides?: { page?: number; bucket?: typeof bucket }) => {
    setLoading(true);
    setFeedback(null);
    const nextPage = overrides?.page ?? page;
    const nextBucket = overrides?.bucket ?? bucket;
    const res = await loadCollectionsDashboardAction({
      workspaceId: data.context.workspaceId,
      search,
      bucket: nextBucket,
      paymentStatus,
      clientId,
      assignedEmployeeId,
      sortBy,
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

  const handleAssignEmployee = async (
    installmentId: string,
    employeeId: string
  ) => {
    setFeedback(null);
    const res = await assignCollectionEmployeeAction({
      workspaceId: data.context.workspaceId,
      installmentId,
      employeeId: employeeId || null,
    });
    if (res.ok) {
      setFeedback({ type: 'success', text: res.data.message });
      await fetchDashboard();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleToggleDispute = async (item: CollectionInstallmentItemDTO) => {
    setFeedback(null);
    const res = await toggleInstallmentDisputeAction({
      workspaceId: data.context.workspaceId,
      installmentId: item.installmentId,
      activeDispute: !item.activeDispute,
      disputeNotes: !item.activeDispute
        ? 'Flagged from Collections workbench'
        : 'Dispute resolved from Collections workbench',
    });
    if (res.ok) {
      setFeedback({ type: 'success', text: res.data.message });
      await fetchDashboard();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleSendManualReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget || manualChannels.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await sendManualReminderAction({
      workspaceId: data.context.workspaceId,
      installmentId: reminderTarget.installmentId,
      channels: manualChannels,
      attachPaymentLink: attachLink,
      customNote,
      whatsappTemplateName: whatsappTemplateName.trim() || undefined,
    });
    setSubmitting(false);
    if (res.ok) {
      const summary = res.data.results
        .map((r) => `${r.channel}: ${r.outcome} (${r.message})`)
        .join(' | ');
      setFeedback({ type: 'success', text: summary });
      setReminderTarget(null);
      setCustomNote('');
      await fetchDashboard();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const toggleManualChannel = (ch: CollectionChannelType) => {
    setManualChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  };

  const totalPages = Math.max(1, Math.ceil(data.totalCount / data.pageSize));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Collections & Payment Reminders"
        subtitle="Track overdue receivables, client balances, channel readiness, and authorized payment follow-ups."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchDashboard()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>
            <Link
              href="/finance/collections/reminders"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              <BellRing className="h-3.5 w-3.5" />
              Reminder Rules & Queue
            </Link>
          </div>
        }
      />

      <CollectionsSubnav />

      {/* Channel Configuration Readiness Bar */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <div>
              <p className="font-semibold text-slate-900">WhatsApp Cloud API</p>
              <p className="text-[11px] text-slate-500">
                {data.whatsappStatus.statusLabel}
              </p>
            </div>
          </div>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
              data.whatsappStatus.isConfigured
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            )}
          >
            {data.whatsappStatus.status}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-indigo-600" />
            <div>
              <p className="font-semibold text-slate-900">Transactional Email</p>
              <p className="text-[11px] text-slate-500">
                {data.emailStatus.provider !== 'NONE'
                  ? `${data.emailStatus.provider} (${data.emailStatus.statusLabel})`
                  : data.emailStatus.statusLabel}
              </p>
            </div>
          </div>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
              data.emailStatus.isConfigured
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            )}
          >
            {data.emailStatus.status}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#635BDB]" />
            <div>
              <p className="font-semibold text-slate-900">Razorpay Links</p>
              <p className="text-[11px] text-slate-500">
                {data.razorpayStatus.statusLabel}
              </p>
            </div>
          </div>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
              data.razorpayStatus.isConfigured
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            )}
          >
            {data.razorpayStatus.status}
          </span>
        </div>
      </div>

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

      {/* 8 Database-Backed Collection KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Outstanding
          </p>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {data.metrics.totalOutstandingDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Open balances across active schedules
          </p>
        </div>

        <div className="rounded-xl border border-rose-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Total Overdue
          </p>
          <p className="mt-1.5 text-xl font-bold text-rose-700 tabular-nums">
            {data.metrics.totalOverdueDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Past due date &amp; awaiting collection
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Due Today / Next 7 Days
          </p>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {data.metrics.dueTodayDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.metrics.dueTodayCount} today • {data.metrics.dueNext7DaysCount} in next 7d ({data.metrics.dueNext7DaysDisplay})
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Partial &amp; Pending Verify
          </p>
          <p className="mt-1.5 text-xl font-bold text-amber-700 tabular-nums">
            {data.metrics.pendingVerificationDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.metrics.partiallyPaidCount} partial ({data.metrics.partiallyPaidRemainingDisplay} left)
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-white p-4 sm:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Verified Collections Received This Month
          </p>
          <p className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums">
            {data.metrics.collectedThisMonthDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Authoritative manual verified + Razorpay captured minus processed refunds
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Reminder Dispatch Performance
          </p>
          <div className="mt-1.5 flex items-baseline gap-4">
            <span className="text-xl font-bold text-slate-900 tabular-nums">
              {data.metrics.remindersSentCount} sent/accepted
            </span>
            <span className="text-xs font-semibold text-emerald-700">
              {data.metrics.remindersDeliveredCount} confirmed delivered
            </span>
            <span className="text-xs font-semibold text-rose-700">
              {data.metrics.remindersFailedCount} failed
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Webhook delivery updates track accepted, delivered, read, and failed states
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, project, schedule/installment ref, email, phone..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#635BDB] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value as typeof bucket)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="ALL">All Open Receivables</option>
            <option value="OVERDUE">Overdue Only</option>
            <option value="DUE_TODAY">Due Today</option>
            <option value="NEXT_7_DAYS">Due Next 7 Days</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
          </select>

          <select
            aria-label="Filter by payment status"
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="OVERDUE">Overdue</option>
            <option value="DUE">Due</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="UPCOMING">Upcoming</option>
          </select>

          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="ALL">All Clients</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={assignedEmployeeId}
            onChange={(e) => setAssignedEmployeeId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="ALL">All Assignees</option>
            {data.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="OVERDUE_DAYS_DESC">Most Overdue First</option>
            <option value="DUE_DATE_ASC">Soonest Due Date</option>
            <option value="OUTSTANDING_DESC">Highest Balance</option>
            <option value="CLIENT_ASC">Client A–Z</option>
          </select>

          <button
            type="button"
            onClick={() => fetchDashboard({ page: 1 })}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Apply Filters
          </button>
        </div>
      </div>

      {/* Installments Collections Workbench Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Open &amp; Overdue Installments ({data.totalCount})
          </h2>
          <span className="text-[11px] text-slate-500">
            Failed payments and unverified manual proofs are never counted as settled
          </span>
        </div>

        {data.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Clock className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No matching open receivables found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Active schedules with unpaid or overdue installments will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Client / Installment</th>
                  <th className="px-4 py-3">Due &amp; Aging</th>
                  <th className="px-4 py-3">Outstanding Balance</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Controls &amp; Link</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.items.map((item) => (
                  <tr key={item.installmentId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">
                          {item.clientName}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                            priorityBadgeClass(item.priority)
                          )}
                        >
                          {item.priority}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#5249C9]">
                        {item.installmentReference} • {item.scheduleReference}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {item.name}
                        {item.projectName ? ` • ${item.projectName}` : ''}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {item.clientEmail || 'No email'} • {item.clientPhone || 'No phone'}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-slate-900">{item.dueDate}</p>
                      {item.daysOverdue > 0 ? (
                        <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3" />
                          {item.daysOverdue}d overdue
                        </p>
                      ) : item.daysUntilDue === 0 ? (
                        <p className="mt-0.5 font-semibold text-amber-700">
                          Due today
                        </p>
                      ) : (
                        <p className="mt-0.5 text-slate-500">
                          In {item.daysUntilDue}d
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-slate-400">
                        {item.totalRemindersSent} sent
                        {item.lastReminderStatus ? ` (${item.lastReminderStatus})` : ''}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top tabular-nums">
                      <p className="font-bold text-slate-900">
                        {item.outstandingDisplay}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        of {item.scheduledDisplay}
                      </p>
                      {item.pendingVerificationPaise > 0 && (
                        <p className="mt-0.5 text-[10px] font-medium text-amber-700">
                          Pending verify: {item.pendingVerificationDisplay}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {data.context.canAssignCollections ? (
                        <select
                          aria-label={`Assign owner for ${item.installmentReference}`}
                          value={item.assignedEmployeeId ?? ''}
                          onChange={(e) =>
                            handleAssignEmployee(item.installmentId, e.target.value)
                          }
                          className="w-40 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                        >
                          <option value="">Unassigned</option>
                          {data.employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <UserCheck className="h-3 w-3 text-slate-400" />
                          {item.assignedEmployeeName || 'Unassigned'}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top space-y-1">
                      {item.optedOut && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Opted Out
                        </span>
                      )}
                      {item.activeDispute && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          <ShieldAlert className="h-3 w-3" />
                          Dispute Hold
                        </span>
                      )}
                      {item.activePaymentLinkUrl ? (
                        <a
                          href={item.activePaymentLinkUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB] hover:underline"
                        >
                          Active Link <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="block text-[10px] text-slate-400">
                          No active link
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {data.context.canSendReminders && (
                          <button
                            type="button"
                            disabled={item.optedOut || item.activeDispute}
                            onClick={() => {
                              setReminderTarget(item);
                              setManualChannels(
                                item.preferredChannel === 'WHATSAPP'
                                  ? ['WHATSAPP']
                                  : item.preferredChannel === 'BOTH'
                                    ? ['EMAIL', 'WHATSAPP']
                                    : ['EMAIL']
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-[#635BDB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5249C9] disabled:opacity-45"
                          >
                            <BellRing className="h-3 w-3" />
                            Send Reminder
                          </button>
                        )}
                        {data.context.canManageCollections && (
                          <button
                            type="button"
                            onClick={() => handleToggleDispute(item)}
                            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {item.activeDispute ? 'Clear Dispute' : 'Flag Dispute'}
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
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
            <span>
              Page {data.page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1 || loading}
                onClick={() => fetchDashboard({ page: data.page - 1 })}
                className="rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= totalPages || loading}
                onClick={() => fetchDashboard({ page: data.page + 1 })}
                className="rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Client-wise Outstanding Balance Summary */}
      {data.clientSummaries.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Client-Wise Outstanding Balances
          </h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data.clientSummaries.map((c) => (
              <div
                key={c.clientId}
                className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{c.clientName}</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {c.clientCode}
                  </span>
                </div>
                <p className="mt-1.5 text-base font-bold text-slate-900 tabular-nums">
                  {c.totalOutstandingDisplay}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Overdue: <strong className="text-rose-700">{c.overdueDisplay}</strong> ({c.overdueInstallmentsCount}/{c.openInstallmentsCount} open)
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Send Manual Reminder Modal */}
      {reminderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSendManualReminder}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Send Manual Payment Reminder
                </h3>
                <p className="text-xs text-slate-500">
                  {reminderTarget.clientName} • {reminderTarget.installmentReference} ({reminderTarget.outstandingDisplay})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Dispatch Channels
              </label>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={manualChannels.includes('EMAIL')}
                    onChange={() => toggleManualChannel('EMAIL')}
                  />
                  Email ({reminderTarget.clientEmail || 'Missing email'})
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={manualChannels.includes('WHATSAPP')}
                    onChange={() => toggleManualChannel('WHATSAPP')}
                  />
                  WhatsApp ({reminderTarget.clientPhone || 'Missing phone'})
                </label>
              </div>
            </div>

            {manualChannels.includes('WHATSAPP') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Approved Meta Template Name (optional override)
                </label>
                <input
                  type="text"
                  value={whatsappTemplateName}
                  onChange={(e) => setWhatsappTemplateName(e.target.value)}
                  placeholder="Uses workspace default approved template if blank"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={attachLink}
                onChange={(e) => setAttachLink(e.target.checked)}
              />
              Reuse existing active Razorpay link or generate if configured
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Internal / Reminder Note (optional)
              </label>
              <textarea
                rows={3}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Context for this follow-up..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || manualChannels.length === 0}
                className="rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                {submitting ? 'Dispatching...' : 'Dispatch Reminder Now'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
