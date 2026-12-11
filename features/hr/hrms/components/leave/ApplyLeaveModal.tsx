'use client';

import React, { useId, useMemo, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { applyLeaveAction } from '../../actions/leave/leave.actions';
import { LEAVE_TYPE_META } from '../../constants';
import {
  calculateInclusiveLeaveDays,
  formatDateKeyInTimezone,
} from '../../utils/dateTime';
import type { LeaveBalanceDTO, LeaveType } from '../../types';

interface ApplyLeaveModalProps {
  open: boolean;
  balance: LeaveBalanceDTO | null;
  onClose: () => void;
  onApplied: () => void;
}

export function ApplyLeaveModal({
  open,
  balance,
  onClose,
  onApplied,
}: ApplyLeaveModalProps) {
  const baseId = useId();
  const todayKey = useMemo(() => formatDateKeyInTimezone(), []);
  const [leaveType, setLeaveType] = useState<LeaveType>('CL');
  const [fromDateKey, setFromDateKey] = useState(todayKey);
  const [toDateKey, setToDateKey] = useState(todayKey);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const estimatedDays = useMemo(
    () =>
      calculateInclusiveLeaveDays({
        fromDateKey,
        toDateKey,
        isHalfDay: isHalfDay && fromDateKey === toDateKey,
      }),
    [fromDateKey, toDateKey, isHalfDay]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await applyLeaveAction({
      leaveType,
      fromDateKey,
      toDateKey,
      isHalfDay: isHalfDay && fromDateKey === toDateKey,
      reason,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReason('');
    onApplied();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Apply for Leave"
      subtitle="Submit a leave request to your reporting manager and HR."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div>
          <label htmlFor={`${baseId}-leaveType`} className="mb-1 block text-xs font-medium text-slate-700">
            Leave Type
          </label>
          <select
            id={`${baseId}-leaveType`}
            value={leaveType}
            onChange={(e) => setLeaveType(e.target.value as LeaveType)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
          >
            {(Object.keys(LEAVE_TYPE_META) as LeaveType[]).map((key) => {
              const remaining =
                key === 'CL'
                  ? balance?.clRemaining
                  : key === 'SL'
                    ? balance?.slRemaining
                    : key === 'EL'
                      ? balance?.elRemaining
                      : key === 'COMP_OFF'
                        ? balance?.compOffRemaining
                        : null;
              return (
                <option key={key} value={key}>
                  {LEAVE_TYPE_META[key].label}
                  {remaining !== null && remaining !== undefined
                    ? ` — ${remaining}d left`
                    : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${baseId}-fromDate`} className="mb-1 block text-xs font-medium text-slate-700">
              From Date
            </label>
            <input
              id={`${baseId}-fromDate`}
              type="date"
              required
              value={fromDateKey}
              onChange={(e) => {
                setFromDateKey(e.target.value);
                if (e.target.value > toDateKey) setToDateKey(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-toDate`} className="mb-1 block text-xs font-medium text-slate-700">
              To Date
            </label>
            <input
              id={`${baseId}-toDate`}
              type="date"
              required
              min={fromDateKey}
              value={toDateKey}
              onChange={(e) => setToDateKey(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
        </div>

        {fromDateKey === toDateKey && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isHalfDay}
              onChange={(e) => setIsHalfDay(e.target.checked)}
              className="rounded border-slate-300 text-[#635BDB]"
            />
            Half-Day Leave (0.5 day)
          </label>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Estimated leave duration:{' '}
          <strong className="text-slate-900 tabular-nums">{estimatedDays} day(s)</strong>
        </div>

        <div>
          <label htmlFor={`${baseId}-reason`} className="mb-1 block text-xs font-medium text-slate-700">
            Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            id={`${baseId}-reason`}
            rows={3}
            required
            minLength={5}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for leave and handover note..."
            className="w-full rounded-lg border border-slate-200 p-2.5 text-sm"
          />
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
            disabled={submitting}
            className="h-9 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Leave'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
