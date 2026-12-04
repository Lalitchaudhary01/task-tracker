'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, CreditCard, ShieldAlert } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { MANUAL_PAYMENT_METHODS_META } from '../../constants/navigation';
import { recordManualPaymentAction } from '../../actions/manual-payments.actions';
import type {
  FinanceProofDocOptionDTO,
  ManualPaymentMethodType,
  ManualPaymentRecordDTO,
  PaymentInstallmentDTO,
} from '../../types';
import { getTodayIsoDateInTimezone } from '../../services/payment-calculation.service';

interface RecordManualPaymentModalProps {
  open: boolean;
  installment: PaymentInstallmentDTO | null;
  proofDocs: FinanceProofDocOptionDTO[];
  timezone?: string;
  onClose: () => void;
  onSuccess: (created: ManualPaymentRecordDTO) => void;
}

export function RecordManualPaymentModal({
  open,
  installment,
  proofDocs,
  timezone = 'Asia/Kolkata',
  onClose,
  onSuccess,
}: RecordManualPaymentModalProps) {
  const defaultRemaining = installment?.remainingAmount ?? '0.00';

  const [amount, setAmount] = useState(defaultRemaining);
  const [paymentMethod, setPaymentMethod] =
    useState<ManualPaymentMethodType>('BANK_TRANSFER');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [paymentDate, setPaymentDate] = useState(() =>
    getTodayIsoDateInTimezone(timezone)
  );
  const [proofDocumentId, setProofDocumentId] = useState('');
  const [proofLabel, setProofLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clientProofDocs = useMemo(() => {
    if (!installment) return [];
    return proofDocs.filter((d) => d.clientId === installment.clientId);
  }, [proofDocs, installment]);

  React.useEffect(() => {
    if (!open || !installment) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setAmount(installment.remainingAmount);
      setPaymentMethod('BANK_TRANSFER');
      setReferenceNumber('');
      setPaymentDate(getTodayIsoDateInTimezone(timezone));
      setProofDocumentId('');
      setProofLabel('');
      setNotes('');
      setErrorMsg(null);
    });
    return () => {
      active = false;
    };
  }, [open, installment, timezone]);

  if (!installment) return null;

  const methodMeta = MANUAL_PAYMENT_METHODS_META[paymentMethod];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const res = await recordManualPaymentAction({
      workspaceId: installment.workspaceId,
      paymentInstallmentId: installment.id,
      amount,
      paymentMethod,
      referenceNumber,
      paymentDate,
      proofDocumentId: proofDocumentId || null,
      proofLabel,
      notes,
    });

    if (res.ok) {
      onSuccess(res.data);
      onClose();
    } else {
      setErrorMsg(res.error);
    }
    setSubmitting(false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Manual Payment"
      subtitle={`${installment.installmentReference} • ${installment.clientName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">
              {installment.name}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Due {installment.dueDate}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2 text-[11px]">
            <div>
              <p className="text-slate-400">Scheduled</p>
              <p className="font-semibold text-slate-900">
                {installment.amountDisplay}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Verified Paid</p>
              <p className="font-semibold text-emerald-700">
                {installment.verifiedPaidDisplay}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Remaining</p>
              <p className="font-semibold text-[#5249C9]">
                {installment.remainingDisplay}
              </p>
            </div>
          </div>
          {installment.pendingVerificationPaise > 0 && (
            <p className="mt-2 text-[11px] font-medium text-amber-700">
              Pending verification entries: {installment.pendingVerificationDisplay}
            </p>
          )}
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            Manual entries are saved as <strong>Pending Verification</strong> and require
            verification by another authorized Finance Admin / Main Admin before updating paid totals.
          </span>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Payment Amount ({installment.currency})
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g., 10000.00"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Payment Date
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as ManualPaymentMethodType)
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            >
              {Object.entries(MANUAL_PAYMENT_METHODS_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Transaction / Reference Number{' '}
              {methodMeta.requiresReference && (
                <span className="text-rose-500">*</span>
              )}
            </label>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              required={methodMeta.requiresReference}
              placeholder={methodMeta.referenceHint}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Client Drive Proof Document (Optional)
            </label>
            <select
              value={proofDocumentId}
              onChange={(e) => setProofDocumentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            >
              <option value="">No attached Drive document</option>
              {clientProofDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name} ({doc.folderPath})
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10.5px] text-slate-400">
              Screenshots/receipts stored in Drive help verification but do not replace bank settlement checks.
            </p>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Receipt Reference / Proof Label (Optional)
            </label>
            <input
              type="text"
              value={proofLabel}
              onChange={(e) => setProofLabel(e.target.value)}
              maxLength={200}
              placeholder="e.g., HDFC NEFT Screenshot #14"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Internal Notes{' '}
              {(paymentMethod === 'CASH' || paymentMethod === 'OTHER') && (
                <span className="text-slate-400">(explanation recommended)</span>
              )}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              placeholder="Any settlement context for the verifier..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <CreditCard className="h-3.5 w-3.5" />
            {submitting ? 'Submitting...' : 'Submit for Verification'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
