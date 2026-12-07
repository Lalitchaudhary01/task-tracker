'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertCircle,
  Ban,
  CheckCircle2,
  CreditCard,
  Edit3,
  FileText,
  PlayCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { cn } from '@/lib/utils';
import {
  activatePaymentScheduleAction,
  cancelPaymentScheduleAction,
  getPaymentScheduleDetailAction,
  updatePaymentScheduleAction,
} from '../../actions/schedules.actions';
import {
  rejectManualPaymentAction,
  verifyManualPaymentAction,
} from '../../actions/manual-payments.actions';
import type {
  FinanceAccessContextDTO,
  FinanceEmployeeOptionDTO,
  FinanceProfileDTO,
  FinanceProjectOptionDTO,
  ManualPaymentRecordDTO,
  PaymentInstallmentDTO,
  PaymentScheduleDetailDTO,
} from '../../types';

const RecordManualPaymentModal = dynamic(
  () =>
    import('../payment-records/RecordManualPaymentModal').then(
      (m) => m.RecordManualPaymentModal
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface PaymentScheduleDetailDrawerProps {
  open: boolean;
  scheduleId: string | null;
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  projects: FinanceProjectOptionDTO[];
  employees: FinanceEmployeeOptionDTO[];
  onClose: () => void;
  onUpdated: () => void;
}

export function PaymentScheduleDetailDrawer({
  open,
  scheduleId,
  context,
  profile,
  projects,
  employees,
  onClose,
  onUpdated,
}: PaymentScheduleDetailDrawerProps) {
  const [detail, setDetail] = useState<PaymentScheduleDetailDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [editingMeta, setEditingMeta] = useState(false);
  const [editServiceName, setEditServiceName] = useState('');
  const [editDealRef, setEditDealRef] = useState('');
  const [editProjectId, setEditProjectId] = useState('');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [paymentModalInst, setPaymentModalInst] =
    useState<PaymentInstallmentDTO | null>(null);
  const [rejectTarget, setRejectTarget] =
    useState<ManualPaymentRecordDTO | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadDetail = React.useCallback(async () => {
    if (!scheduleId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getPaymentScheduleDetailAction({
      workspaceId: context.workspaceId,
      scheduleId,
    });
    if (res.ok) {
      setDetail(res.data);
      setEditServiceName(res.data.serviceName);
      setEditDealRef(res.data.dealReference ?? '');
      setEditProjectId(res.data.projectId ?? '');
      setEditEmployeeId(res.data.assignedEmployeeId ?? '');
      setEditNotes(res.data.notes);
    } else {
      setErrorMsg(res.error);
    }
    setLoading(false);
  }, [scheduleId, context.workspaceId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (open && scheduleId) {
        setBanner(null);
        setEditingMeta(false);
        void loadDetail();
      } else if (!open) {
        setDetail(null);
      }
    });
    return () => {
      active = false;
    };
  }, [open, scheduleId, loadDetail]);

  const canEditThisSchedule = Boolean(
    detail &&
      context.canUpdateSchedules &&
      detail.status !== 'CANCELLED' &&
      detail.status !== 'COMPLETED' &&
      (context.effectiveRole !== 'FINANCE_EXECUTIVE' || detail.status === 'DRAFT')
  );

  const canCancelThisSchedule = Boolean(
    detail &&
      context.canCancelSchedules &&
      detail.status !== 'CANCELLED' &&
      detail.status !== 'COMPLETED'
  );

  const handleActivate = async () => {
    if (!detail) return;
    setActionBusy(true);
    setBanner(null);
    const res = await activatePaymentScheduleAction({
      workspaceId: context.workspaceId,
      scheduleId: detail.id,
    });
    if (res.ok) {
      setDetail(res.data);
      setBanner({ type: 'success', text: 'Schedule activated.' });
      onUpdated();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setActionBusy(false);
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingMeta(true);
    setBanner(null);

    const res = await updatePaymentScheduleAction({
      workspaceId: context.workspaceId,
      scheduleId: detail.id,
      serviceName: editServiceName,
      dealReference: editDealRef || null,
      projectId: editProjectId || null,
      assignedEmployeeId: editEmployeeId || null,
      notes: editNotes,
    });

    if (res.ok) {
      setDetail(res.data);
      setEditingMeta(false);
      setBanner({ type: 'success', text: 'Schedule details updated.' });
      onUpdated();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSavingMeta(false);
  };

  const handleCancelConfirm = async (reason?: string) => {
    if (!detail) return;
    setActionBusy(true);
    setBanner(null);
    const res = await cancelPaymentScheduleAction({
      workspaceId: context.workspaceId,
      scheduleId: detail.id,
      reason: reason ?? '',
    });
    if (res.ok) {
      setDetail(res.data);
      setCancelOpen(false);
      setBanner({
        type: 'success',
        text: 'Schedule cancelled. Historical payment records remain preserved.',
      });
      onUpdated();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setActionBusy(false);
  };

  const handleVerifyPayment = async (payment: ManualPaymentRecordDTO) => {
    setActionBusy(true);
    setBanner(null);
    const res = await verifyManualPaymentAction({
      workspaceId: context.workspaceId,
      manualPaymentId: payment.id,
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Verified ${res.data.paymentReference} (${res.data.amountDisplay}).`,
      });
      await loadDetail();
      onUpdated();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setActionBusy(false);
  };

  const handleRejectPayment = async (reason?: string) => {
    if (!rejectTarget) return;
    setActionBusy(true);
    setBanner(null);
    const res = await rejectManualPaymentAction({
      workspaceId: context.workspaceId,
      manualPaymentId: rejectTarget.id,
      reason: reason ?? '',
    });
    if (res.ok) {
      setRejectTarget(null);
      setBanner({
        type: 'success',
        text: `Rejected ${res.data.paymentReference}. Audit log recorded.`,
      });
      await loadDetail();
      onUpdated();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setActionBusy(false);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        variant="drawer"
        title={detail ? `${detail.scheduleReference} • ${detail.clientName}` : 'Payment Schedule'}
        subtitle={
          detail
            ? `${detail.serviceName}${detail.dealReference ? ` • ${detail.dealReference}` : ''}`
            : 'Loading details...'
        }
        maxWidth="max-w-3xl"
      >
        {loading ? (
          <div className="space-y-3 py-8 text-center text-xs text-slate-500">
            Loading schedule details...
          </div>
        ) : errorMsg ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
            {errorMsg}
          </div>
        ) : detail ? (
          <div className="space-y-6">
            {banner && (
              <div
                className={cn(
                  'flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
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

            {/* Header KPI Summary + Actions */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    detail.status === 'COMPLETED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : detail.status === 'PARTIALLY_PAID'
                        ? 'bg-amber-100 text-amber-800'
                        : detail.status === 'CANCELLED'
                          ? 'bg-rose-100 text-rose-800'
                          : detail.status === 'DRAFT'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-indigo-100 text-[#5249C9]'
                  )}
                >
                  {detail.status.replace('_', ' ')}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {detail.status === 'DRAFT' && context.canUpdateSchedules && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleActivate}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      Activate Schedule
                    </button>
                  )}
                  {canEditThisSchedule && (
                    <button
                      type="button"
                      onClick={() => setEditingMeta((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3 w-3" />
                      {editingMeta ? 'Close Edit' : 'Edit Details'}
                    </button>
                  )}
                  {canCancelThisSchedule && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setCancelOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Ban className="h-3 w-3" />
                      Cancel Schedule
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div>
                  <p className="text-[10.5px] text-slate-400">Deal Total</p>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {detail.totalAmountDisplay}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-slate-400">Verified Received</p>
                  <p className="font-bold text-emerald-700 tabular-nums">
                    {detail.verifiedPaidDisplay}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-slate-400">Remaining</p>
                  <p className="font-bold text-[#5249C9] tabular-nums">
                    {detail.remainingDisplay}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-slate-400">Completion</p>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {detail.completionPercent}%
                  </p>
                </div>
              </div>

              {detail.cancellationReason && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <strong>Cancellation Reason:</strong> {detail.cancellationReason}
                </div>
              )}
            </div>

            {editingMeta && (
              <form
                onSubmit={handleSaveMeta}
                className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3 text-xs"
              >
                <p className="font-semibold text-slate-900">
                  Edit Permitted Schedule Metadata
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Service Name
                    </label>
                    <input
                      type="text"
                      value={editServiceName}
                      onChange={(e) => setEditServiceName(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      CRM Deal Reference
                    </label>
                    <input
                      type="text"
                      value={editDealRef}
                      onChange={(e) => setEditDealRef(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Project
                    </label>
                    <select
                      value={editProjectId}
                      onChange={(e) => setEditProjectId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">None</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Assigned Owner
                    </label>
                    <select
                      value={editEmployeeId}
                      onChange={(e) => setEditEmployeeId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Internal Notes
                    </label>
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMeta(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="rounded-lg bg-[#635BDB] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    {savingMeta ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* Installments Breakdown */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <FileText className="h-4 w-4 text-[#635BDB]" />
                Installments ({detail.installments.length})
              </h3>
              <div className="space-y-2">
                {detail.installments.map((inst) => {
                  const canPay =
                    context.canRecordManualPayments &&
                    (detail.status === 'ACTIVE' ||
                      detail.status === 'PARTIALLY_PAID') &&
                    inst.remainingPaise > 0;
                  return (
                    <div
                      key={inst.id}
                      className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
                            {inst.installmentReference}
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            {inst.name}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {inst.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Due {inst.dueDate} • {inst.percentage}% • Paid{' '}
                          {inst.verifiedPaidDisplay} / {inst.amountDisplay} (Remaining{' '}
                          {inst.remainingDisplay})
                        </p>
                      </div>

                      {canPay && (
                        <button
                          type="button"
                          onClick={() => setPaymentModalInst(inst)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Record Payment
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Manual Payments & Verification */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <CreditCard className="h-4 w-4 text-[#635BDB]" />
                Manual Payment Entries ({detail.manualPayments.length})
              </h3>
              {detail.manualPayments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                  No manual payment entries recorded for this schedule yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.manualPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-800">
                            {pay.paymentReference}
                          </span>
                          <span className="font-bold text-slate-900">
                            {pay.amountDisplay}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            MANUAL • {pay.paymentMethod.replace('_', ' ')}
                          </span>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                              pay.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : pay.verificationStatus === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            )}
                          >
                            {pay.verificationStatus.replace('_', ' ')}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {pay.paymentDate}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500">
                        Installment: {pay.installmentReference} • Ref:{' '}
                        {pay.referenceNumber || 'None'} • Recorded by{' '}
                        {pay.recordedByName}
                        {pay.verifiedByName
                          ? ` • Reviewed by ${pay.verifiedByName}`
                          : ''}
                      </p>

                      {pay.rejectionReason && (
                        <p className="text-[11px] text-rose-700">
                          Rejection reason: {pay.rejectionReason}
                        </p>
                      )}

                      {pay.verificationStatus === 'PENDING_VERIFICATION' &&
                        context.canVerifyManualPayments && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            {pay.canCurrentUserVerify ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleVerifyPayment(pay)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Verify Receipt
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => setRejectTarget(pay)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Segregation of duties: Another verifier must confirm your own entry.
                              </span>
                            )}
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Audit History */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Activity className="h-4 w-4 text-[#635BDB]" />
                Audit &amp; Financial History ({detail.auditHistory.length})
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3">
                {detail.auditHistory.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] font-semibold text-[#5249C9]">
                        {evt.action}
                      </span>{' '}
                      <span className="text-[11.5px] font-medium text-slate-800">
                        {evt.targetLabel}
                      </span>
                      <p className="text-[10.5px] text-slate-400">
                        By {evt.actorName} ({evt.actorRole})
                      </p>
                    </div>
                    <time className="text-[10.5px] text-slate-400 tabular-nums">
                      {new Date(evt.createdAt).toLocaleString()}
                    </time>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {Boolean(paymentModalInst) && (
        <RecordManualPaymentModal
          open={Boolean(paymentModalInst)}
          installment={paymentModalInst}
          proofDocs={detail?.availableProofDocs ?? []}
          timezone={profile.timezone}
          onClose={() => setPaymentModalInst(null)}
          onSuccess={() => {
            setBanner({
              type: 'success',
              text: 'Manual payment entry submitted for verification.',
            });
            void loadDetail();
            onUpdated();
          }}
        />
      )}

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancelConfirm}
        title="Cancel Payment Schedule?"
        description="Unpaid installments will be marked CANCELLED while preserving all historical payment and audit records."
        confirmLabel="Cancel Schedule"
        variant="danger"
        requireNote
        noteLabel="Mandatory Cancellation Reason"
        notePlaceholder="Explain why this schedule is being cancelled..."
      />

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleRejectPayment}
        title="Reject Manual Payment Entry?"
        description={
          rejectTarget
            ? `${rejectTarget.paymentReference} (${rejectTarget.amountDisplay}) will be marked REJECTED without deleting its audit record.`
            : ''
        }
        confirmLabel="Reject Payment"
        variant="danger"
        requireNote
        noteLabel="Mandatory Rejection Reason"
        notePlaceholder="e.g., UTR not matched in bank statement..."
      />
    </>
  );
}
