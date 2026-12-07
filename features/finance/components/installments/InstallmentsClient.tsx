'use client';

import React, { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  History,
  Layers,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { cn } from '@/lib/utils';
import {
  listInstallmentsAction,
  updateInstallmentDetailsAction,
} from '../../actions/installments.actions';
import {
  rejectManualPaymentAction,
  verifyManualPaymentAction,
} from '../../actions/manual-payments.actions';
import type {
  InstallmentsListResponseDTO,
  ManualPaymentRecordDTO,
  PaymentInstallmentDTO,
} from '../../types';

const RecordManualPaymentModal = dynamic(
  () =>
    import('../payment-records/RecordManualPaymentModal').then(
      (m) => m.RecordManualPaymentModal
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface InstallmentsClientProps {
  initialData: InstallmentsListResponseDTO;
}

export function InstallmentsClient({ initialData }: InstallmentsClientProps) {
  const [data, setData] = useState<InstallmentsListResponseDTO>(initialData);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [clientId, setClientId] = useState('ALL');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [sortBy, setSortBy] = useState<'dueDate' | 'amount' | 'remainingAmount'>(
    'dueDate'
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [payTarget, setPayTarget] = useState<PaymentInstallmentDTO | null>(null);
  const [historyTarget, setHistoryTarget] =
    useState<PaymentInstallmentDTO | null>(null);
  const [editTarget, setEditTarget] = useState<PaymentInstallmentDTO | null>(
    null
  );
  const [editName, setEditName] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editMilestone, setEditMilestone] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [rejectTarget, setRejectTarget] =
    useState<ManualPaymentRecordDTO | null>(null);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  const fetchInstallments = useCallback(
    async (overrides?: {
      search?: string;
      status?: string;
      clientId?: string;
      dueFrom?: string;
      dueTo?: string;
      sortBy?: 'dueDate' | 'amount' | 'remainingAmount';
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    }) => {
      setLoading(true);
      const res = await listInstallmentsAction({
        workspaceId: data.context.workspaceId,
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
        clientId: overrides?.clientId ?? clientId,
        dueFrom: overrides?.dueFrom ?? dueFrom,
        dueTo: overrides?.dueTo ?? dueTo,
        sortBy: overrides?.sortBy ?? sortBy,
        sortDir: overrides?.sortDir ?? sortDir,
        page: overrides?.page ?? page,
        pageSize: overrides?.pageSize ?? pageSize,
      });
      if (res.ok) {
        setData(res.data);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
      setLoading(false);
    },
    [
      data.context.workspaceId,
      search,
      status,
      clientId,
      dueFrom,
      dueTo,
      sortBy,
      sortDir,
      page,
      pageSize,
    ]
  );

  const openEditModal = (inst: PaymentInstallmentDTO) => {
    setEditTarget(inst);
    setEditName(inst.name);
    setEditDueDate(inst.dueDate);
    setEditMilestone(inst.milestoneReference ?? '');
    setEditDescription(inst.description);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    const res = await updateInstallmentDetailsAction({
      workspaceId: data.context.workspaceId,
      installmentId: editTarget.id,
      name: editName,
      dueDate: editDueDate,
      milestoneReference: editMilestone || null,
      description: editDescription,
    });
    if (res.ok) {
      setEditTarget(null);
      setBanner({
        type: 'success',
        text: `Updated installment ${res.data.installmentReference}.`,
      });
      await fetchInstallments();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSavingEdit(false);
  };

  const handleVerifyPayment = async (pay: ManualPaymentRecordDTO) => {
    setBusyPaymentId(pay.id);
    const res = await verifyManualPaymentAction({
      workspaceId: data.context.workspaceId,
      manualPaymentId: pay.id,
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Verified ${res.data.paymentReference} (${res.data.amountDisplay}). Installment & schedule balances recalculated.`,
      });
      await fetchInstallments();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyPaymentId(null);
  };

  const handleRejectConfirm = async (reason?: string) => {
    if (!rejectTarget) return;
    setBusyPaymentId(rejectTarget.id);
    const res = await rejectManualPaymentAction({
      workspaceId: data.context.workspaceId,
      manualPaymentId: rejectTarget.id,
      reason: reason ?? '',
    });
    if (res.ok) {
      setRejectTarget(null);
      setBanner({
        type: 'success',
        text: `Rejected ${res.data.paymentReference}. Payment history retained.`,
      });
      await fetchInstallments();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyPaymentId(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Installments"
        subtitle="Track scheduled due dates, record partial or full manual settlements, and verify pending receipts."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchInstallments()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            <Link
              href="/finance/schedules"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              View Payment Schedules
            </Link>
          </div>
        }
      />

      {banner && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Pending Verification Queue */}
      {data.pendingPayments.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-amber-900">
              <ShieldAlert className="h-4 w-4 text-amber-700" />
              Pending Manual Payment Verification ({data.pendingPayments.length})
            </h2>
            <span className="text-[11px] text-amber-800">
              Verified receipts atomically update paid balances &amp; installment status.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {data.pendingPayments.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-amber-200/80 bg-white p-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#5249C9]">
                        {pay.paymentReference}
                      </span>
                      <span className="font-bold text-slate-900">
                        {pay.amountDisplay}
                      </span>
                    </div>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {pay.paymentMethod.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {pay.clientName} • {pay.installmentReference} ({pay.installmentName})
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Ref: {pay.referenceNumber || 'None'} • Date: {pay.paymentDate} •
                    Entered by {pay.recordedByName}
                  </p>
                </div>

                {data.context.canVerifyManualPayments && (
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                    {pay.canCurrentUserVerify ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyPaymentId === pay.id}
                          onClick={() => handleVerifyPayment(pay)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyPaymentId === pay.id}
                          onClick={() => setRejectTarget(pay)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle className="h-3 w-3" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-medium text-amber-700">
                        Entered by you — awaiting another Finance Admin / Main Admin to verify.
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
              void fetchInstallments({ search: val, page: 1 });
            }}
            placeholder="Search installment ref, schedule, client..."
            className="w-full sm:w-72"
          />

          <select
            aria-label="Filter by installment status"
            value={status}
            onChange={(e) => {
              const val = e.target.value;
              setStatus(val);
              setPage(1);
              void fetchInstallments({ status: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Status: All</option>
            <option value="UPCOMING">Upcoming</option>
            <option value="DUE">Due Today</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            aria-label="Filter by client"
            value={clientId}
            onChange={(e) => {
              const val = e.target.value;
              setClientId(val);
              setPage(1);
              void fetchInstallments({ clientId: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Client: All</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Due date from"
            value={dueFrom}
            onChange={(e) => {
              const val = e.target.value;
              setDueFrom(val);
              setPage(1);
              void fetchInstallments({ dueFrom: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          />

          <input
            type="date"
            aria-label="Due date to"
            value={dueTo}
            onChange={(e) => {
              const val = e.target.value;
              setDueTo(val);
              setPage(1);
              void fetchInstallments({ dueTo: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          />

          <select
            aria-label="Sort installments"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':') as [
                'dueDate' | 'amount' | 'remainingAmount',
                'asc' | 'desc',
              ];
              setSortBy(sb);
              setSortDir(sd);
              void fetchInstallments({ sortBy: sb, sortDir: sd });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="dueDate:asc">Sort: Due Date (Soonest)</option>
            <option value="dueDate:desc">Sort: Due Date (Latest)</option>
            <option value="remainingAmount:desc">Sort: Highest Remaining</option>
            <option value="amount:desc">Sort: Highest Amount</option>
          </select>
        </div>
      </div>

      {/* Installments Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-6 w-6 text-slate-400" />}
            title="No payment installments found"
            description="Installments appear automatically when a client payment schedule is created."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Installment</th>
                    <th className="px-4 py-3">Client &amp; Schedule</th>
                    <th className="px-4 py-3 text-right">Amount Due</th>
                    <th className="px-4 py-3 text-right">Received</th>
                    <th className="px-4 py-3 text-right">Remaining</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((inst) => {
                    const canPay =
                      data.context.canRecordManualPayments &&
                      (inst.scheduleStatus === 'ACTIVE' ||
                        inst.scheduleStatus === 'PARTIALLY_PAID') &&
                      inst.remainingPaise > 0;
                    return (
                      <tr
                        key={inst.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-[#5249C9]">
                            {inst.installmentReference}
                          </p>
                          <p className="font-semibold text-slate-900">
                            {inst.name}
                          </p>
                          {inst.milestoneReference && (
                            <p className="text-[11px] text-slate-400">
                              Milestone: {inst.milestoneReference}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {inst.clientName}
                          </p>
                          <Link
                            href={`/finance/schedules?scheduleId=${encodeURIComponent(inst.paymentScheduleId)}`}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB] hover:underline"
                          >
                            {inst.scheduleReference}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                          {inst.amountDisplay}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <p className="font-semibold text-emerald-700">
                            {inst.verifiedPaidDisplay}
                          </p>
                          {inst.pendingVerificationPaise > 0 && (
                            <p className="text-[10.5px] text-amber-700">
                              +{inst.pendingVerificationDisplay} pending
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <p className="font-bold text-slate-900">
                            {inst.remainingDisplay}
                          </p>
                          <p className="text-[10.5px] text-slate-400">
                            {inst.completionPercent}% settled
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                          {inst.dueDate}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                              inst.status === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700'
                                : inst.status === 'PARTIALLY_PAID'
                                  ? 'bg-amber-50 text-amber-800'
                                  : inst.status === 'OVERDUE'
                                    ? 'bg-rose-50 text-rose-700'
                                    : inst.status === 'DUE'
                                      ? 'bg-indigo-50 text-[#5249C9]'
                                      : inst.status === 'CANCELLED'
                                        ? 'bg-slate-100 text-slate-500'
                                        : 'bg-slate-100 text-slate-700'
                            )}
                          >
                            {inst.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canPay && (
                              <button
                                type="button"
                                onClick={() => setPayTarget(inst)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#5249C9]"
                              >
                                <CreditCard className="h-3 w-3" />
                                Record Payment
                              </button>
                            )}
                            {data.context.canManageInstallments &&
                              inst.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  title="Edit metadata"
                                  onClick={() => openEditModal(inst)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            <button
                              type="button"
                              title="View installment payment history"
                              onClick={() => setHistoryTarget(inst)}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.totalCount}
              itemLabel="installments"
              onPageChange={(nextPage) => {
                setPage(nextPage);
                void fetchInstallments({ page: nextPage });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
                void fetchInstallments({ pageSize: nextSize, page: 1 });
              }}
            />
          </>
        )}
      </div>

      {Boolean(payTarget) && (
        <RecordManualPaymentModal
          open={Boolean(payTarget)}
          installment={payTarget}
          proofDocs={data.proofDocs}
          timezone={data.profile.timezone}
          onClose={() => setPayTarget(null)}
          onSuccess={(created) => {
            setBanner({
              type: 'success',
              text: `Recorded ${created.paymentReference} (${created.amountDisplay}) — awaiting verification.`,
            });
            void fetchInstallments();
          }}
        />
      )}

      {/* Installment History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={
          historyTarget
            ? `${historyTarget.installmentReference} • ${historyTarget.name}`
            : 'Installment History'
        }
        subtitle={
          historyTarget
            ? `${historyTarget.clientName} • Schedule ${historyTarget.scheduleReference}`
            : undefined
        }
        maxWidth="max-w-xl"
      >
        {historyTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-slate-400">Scheduled</p>
                <p className="font-bold text-slate-900">
                  {historyTarget.amountDisplay}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Verified Received</p>
                <p className="font-bold text-emerald-700">
                  {historyTarget.verifiedPaidDisplay}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Remaining</p>
                <p className="font-bold text-[#5249C9]">
                  {historyTarget.remainingDisplay}
                </p>
              </div>
            </div>

            {(historyTarget.manualPayments ?? []).length === 0 ? (
              <p className="py-6 text-center text-slate-500">
                No payment records logged for this installment yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(historyTarget.manualPayments ?? []).map((pay) => (
                  <div
                    key={pay.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-800">
                        {pay.paymentReference} — {pay.amountDisplay}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                        {pay.verificationStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Method: {pay.paymentMethod} • Ref: {pay.referenceNumber || 'None'} •
                      Entered by {pay.recordedByName} on {pay.paymentDate}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Installment Metadata Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit Installment Metadata"
        subtitle="Update label, due date, milestone reference, or description. Installment status cannot be forced PAID manually."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700">
              Installment Name
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Due Date</label>
            <input
              type="date"
              required
              value={editDueDate}
              onChange={(e) => setEditDueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">
              Milestone Reference (Optional)
            </label>
            <input
              type="text"
              value={editMilestone}
              onChange={(e) => setEditMilestone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">
              Description (Optional)
            </label>
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white"
            >
              {savingEdit ? 'Saving...' : 'Save Metadata'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleRejectConfirm}
        title="Reject Manual Payment Entry?"
        description={
          rejectTarget
            ? `${rejectTarget.paymentReference} (${rejectTarget.amountDisplay}) will remain in audit history as REJECTED.`
            : ''
        }
        confirmLabel="Reject Payment"
        variant="danger"
        requireNote
        noteLabel="Mandatory Rejection Reason"
        notePlaceholder="Explain why verification failed..."
      />
    </div>
  );
}
