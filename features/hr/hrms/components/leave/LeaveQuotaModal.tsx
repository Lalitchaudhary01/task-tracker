'use client';

import React, { useId, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { updateLeaveBalanceAction } from '../../actions/leave/leave.actions';
import type { LeaveBalanceDTO } from '../../types';

interface LeaveQuotaModalProps {
  open: boolean;
  balance: LeaveBalanceDTO | null;
  onClose: () => void;
  onSaved: () => void;
}

function LeaveQuotaForm({
  balance,
  onClose,
  onSaved,
}: {
  balance: LeaveBalanceDTO;
  onClose: () => void;
  onSaved: () => void;
}) {
  const baseId = useId();
  const [clTotal, setClTotal] = useState(balance.clTotal);
  const [slTotal, setSlTotal] = useState(balance.slTotal);
  const [elTotal, setElTotal] = useState(balance.elTotal);
  const [compOffTotal, setCompOffTotal] = useState(balance.compOffTotal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await updateLeaveBalanceAction({
      userId: balance.userId,
      year: balance.year,
      clTotal,
      slTotal,
      elTotal,
      compOffTotal,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved();
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${baseId}-cl`} className="mb-1 block text-xs font-medium text-slate-700">
            Casual Leave (CL)
          </label>
          <input
            id={`${baseId}-cl`}
            type="number"
            step="0.5"
            min={0}
            value={clTotal}
            onChange={(e) => setClTotal(Number(e.target.value))}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-sl`} className="mb-1 block text-xs font-medium text-slate-700">
            Sick Leave (SL)
          </label>
          <input
            id={`${baseId}-sl`}
            type="number"
            step="0.5"
            min={0}
            value={slTotal}
            onChange={(e) => setSlTotal(Number(e.target.value))}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-el`} className="mb-1 block text-xs font-medium text-slate-700">
            Earned Leave (EL)
          </label>
          <input
            id={`${baseId}-el`}
            type="number"
            step="0.5"
            min={0}
            value={elTotal}
            onChange={(e) => setElTotal(Number(e.target.value))}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-compOff`} className="mb-1 block text-xs font-medium text-slate-700">
            Comp-Off Balance
          </label>
          <input
            id={`${baseId}-compOff`}
            type="number"
            step="0.5"
            min={0}
            value={compOffTotal}
            onChange={(e) => setCompOffTotal(Number(e.target.value))}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="h-9 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
        >
          {saving ? 'Saving...' : 'Save Quotas'}
        </button>
      </div>
    </form>
  );
}

export function LeaveQuotaModal({
  open,
  balance,
  onClose,
  onSaved,
}: LeaveQuotaModalProps) {
  if (!balance) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Update Leave Quotas — ${balance.employeeName}`}
      subtitle={`Year ${balance.year} allocation`}
      maxWidth="max-w-md"
    >
      <LeaveQuotaForm
        key={`${balance.id}-${open ? 'open' : 'closed'}`}
        balance={balance}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
}
