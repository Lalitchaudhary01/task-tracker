'use client';

import React, { useCallback, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { cn } from '@/lib/utils';
import {
  initiateRefundAction,
  listRefundsAction,
  moderateRefundAction,
  requestRefundAction,
} from '../../actions/refunds.actions';
import type { PaymentRefundDTO, RefundsListResponseDTO } from '../../types';

interface RefundsClientProps {
  initialData: RefundsListResponseDTO;
}

export function RefundsClient({ initialData }: RefundsClientProps) {
  const [data, setData] = useState<RefundsListResponseDTO>(initialData);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [requestOpen, setRequestOpen] = useState(false);
  const [selectedTxId, setSelectedTxId] = useState(
    initialData.refundableTransactions[0]?.id ?? ''
  );
  const [amount, setAmount] = useState(
    initialData.refundableTransactions[0]
      ? String(
          (
            initialData.refundableTransactions[0].refundableRemainingPaise / 100
          ).toFixed(2)
        )
      : ''
  );
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<PaymentRefundDTO | null>(
    null
  );
  const [busyRefundId, setBusyRefundId] = useState<string | null>(null);

  const fetchRefunds = useCallback(
    async (overrides?: { search?: string; status?: string }) => {
      setLoading(true);
      const res = await listRefundsAction({
        workspaceId: data.context.workspaceId,
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
      });
      if (res.ok) setData(res.data);
      else setBanner({ type: 'error', text: res.error });
      setLoading(false);
    },
    [data.context.workspaceId, search, status]
  );

  const openRequestModal = () => {
    const first = data.refundableTransactions[0] ?? null;
    setSelectedTxId(first?.id ?? '');
    setAmount(
      first ? (first.refundableRemainingPaise / 100).toFixed(2) : ''
    );
    setReason('');
    setRequestOpen(true);
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxId) return;
    setSubmitting(true);
    setBanner(null);

    const res = await requestRefundAction({
      workspaceId: data.context.workspaceId,
      paymentTransactionId: selectedTxId,
      amount,
      reason,
    });
    if (res.ok) {
      setRequestOpen(false);
      setBanner({
        type: 'success',
        text: `Refund request ${res.data.refundReference} submitted for approval.`,
      });
      await fetchRefunds();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSubmitting(false);
  };

  const handleApprove = async (rfnd: PaymentRefundDTO) => {
    setBusyRefundId(rfnd.id);
    setBanner(null);
    const res = await moderateRefundAction({
      workspaceId: data.context.workspaceId,
      refundId: rfnd.id,
      action: 'APPROVE',
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Approved ${res.data.refundReference}. Ready for Razorpay initiation.`,
      });
      await fetchRefunds();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyRefundId(null);
  };

  const handleRejectConfirm = async (notes?: string) => {
    if (!rejectTarget) return;
    setBusyRefundId(rejectTarget.id);
    const res = await moderateRefundAction({
      workspaceId: data.context.workspaceId,
      refundId: rejectTarget.id,
      action: 'REJECT',
      reason: notes ?? '',
    });
    if (res.ok) {
      setRejectTarget(null);
      setBanner({
        type: 'success',
        text: `Rejected ${res.data.refundReference}.`,
      });
      await fetchRefunds();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyRefundId(null);
  };

  const handleInitiate = async (rfnd: PaymentRefundDTO) => {
    setBusyRefundId(rfnd.id);
    setBanner(null);
    const res = await initiateRefundAction({
      workspaceId: data.context.workspaceId,
      refundId: rfnd.id,
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Initiated Razorpay refund ${res.data.razorpayRefundId} (${res.data.status}).`,
      });
      await fetchRefunds();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setBusyRefundId(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Refund Management"
        subtitle="Request, approve (with requester/approver separation), and initiate server-side Razorpay refunds."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchRefunds()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            {data.context.canRequestRefunds && (
              <button
                type="button"
                onClick={openRequestModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Request Refund
              </button>
            )}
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

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-500">Requested</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {data.summary.pendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-500">Approved</p>
          <p className="mt-1 text-2xl font-bold text-[#5249C9] tabular-nums">
            {data.summary.approvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-500">Processing</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700 tabular-nums">
            {data.summary.processingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-500">Processed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {data.summary.processedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-slate-500">Rejected / Failed</p>
          <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
            {data.summary.failedOrRejectedCount}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            void fetchRefunds({ search: val });
          }}
          placeholder="Search refund ref, pay_ID, rfnd_ID, client..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter refunds by status"
          value={status}
          onChange={(e) => {
            const val = e.target.value;
            setStatus(val);
            void fetchRefunds({ status: val });
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="ALL">Status: All</option>
          <option value="REQUESTED">Requested</option>
          <option value="APPROVED">Approved</option>
          <option value="PROCESSING">Processing</option>
          <option value="PROCESSED">Processed</option>
          <option value="FAILED">Failed</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="h-6 w-6 text-slate-400" />}
            title="No refund requests found"
            description="Refund requests against captured Razorpay payments appear here with full approval and gateway status."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Refund Ref</th>
                  <th className="px-4 py-3">Original Payment</th>
                  <th className="px-4 py-3">Client / Reason</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((rfnd) => (
                  <tr key={rfnd.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-[#5249C9]">
                        {rfnd.refundReference}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {rfnd.razorpayRefundId ?? 'Not initiated'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">
                        {rfnd.transactionReference}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {rfnd.razorpayPaymentId}
                      </p>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="font-semibold text-slate-900">
                        {rfnd.clientName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {rfnd.reason}
                      </p>
                      {rfnd.failureReason && (
                        <p className="text-[11px] text-rose-600">
                          {rfnd.failureReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                      {rfnd.amountDisplay}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                          rfnd.status === 'PROCESSED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : rfnd.status === 'FAILED' ||
                                rfnd.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700'
                              : rfnd.status === 'APPROVED' ||
                                  rfnd.status === 'PROCESSING'
                                ? 'bg-indigo-50 text-[#5249C9]'
                                : 'bg-amber-50 text-amber-800'
                        )}
                      >
                        {rfnd.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {rfnd.status === 'REQUESTED' &&
                        data.context.canApproveRefunds && (
                          <div className="inline-flex items-center gap-1.5">
                            {rfnd.canCurrentUserApprove ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyRefundId === rfnd.id}
                                  onClick={() => handleApprove(rfnd)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyRefundId === rfnd.id}
                                  onClick={() => setRejectTarget(rfnd)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Reject
                                </button>
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Requester cannot approve
                              </span>
                            )}
                          </div>
                        )}

                      {rfnd.canCurrentUserInitiate && (
                        <button
                          type="button"
                          disabled={
                            busyRefundId === rfnd.id ||
                            !data.razorpayStatus.isConfigured
                          }
                          onClick={() => handleInitiate(rfnd)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
                        >
                          <PlayCircle className="h-3 w-3" />
                          {data.razorpayStatus.isConfigured
                            ? 'Initiate Razorpay Refund'
                            : 'Gateway Not Configured'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title="Request Payment Refund"
        subtitle="Refunds can only be requested against captured Razorpay payments up to the remaining refundable balance."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleRequestSubmit} className="space-y-4 text-xs">
          {data.refundableTransactions.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              No refundable captured Razorpay payments exist in this workspace.
            </div>
          ) : (
            <>
              <div>
                <label className="block font-medium text-slate-700">
                  Captured Payment Transaction
                </label>
                <select
                  value={selectedTxId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedTxId(nextId);
                    const match = data.refundableTransactions.find(
                      (t) => t.id === nextId
                    );
                    if (match) {
                      setAmount(
                        (match.refundableRemainingPaise / 100).toFixed(2)
                      );
                    }
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {data.refundableTransactions.map((tx) => (
                    <option key={tx.id} value={tx.id}>
                      {tx.internalReference} ({tx.razorpayPaymentId}) — {tx.clientName} • Max:{' '}
                      {tx.refundableRemainingDisplay}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">
                  Refund Amount
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">
                  Mandatory Refund Reason
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe approval reason for audit trail..."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRequestOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2"
            >
              Cancel
            </button>
            {data.refundableTransactions.length > 0 && (
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white"
              >
                {submitting ? 'Submitting...' : 'Submit Refund Request'}
              </button>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleRejectConfirm}
        title="Reject Refund Request?"
        description="The request will be marked REJECTED without calling Razorpay."
        confirmLabel="Reject Refund"
        variant="danger"
        requireNote
        noteLabel="Mandatory Rejection Reason"
        notePlaceholder="Explain why this refund request was denied..."
      />
    </div>
  );
}
