'use client';

import React, { useId, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { adminMarkAttendanceAction } from '../../actions/attendance/attendance.actions';
import {
  formatDateKeyInTimezone,
  formatTimeHhMmInTimezone,
} from '../../utils/dateTime';
import type { AttendanceStatus, HrmsEmployeeLiteDTO } from '../../types';

interface AdminMarkAttendanceModalProps {
  open: boolean;
  employees: HrmsEmployeeLiteDTO[];
  onClose: () => void;
  onSaved: () => void;
}

function AdminMarkAttendanceForm({
  employees,
  onClose,
  onSaved,
}: {
  employees: HrmsEmployeeLiteDTO[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const employeeFieldId = useId();
  const dateFieldId = useId();
  const statusFieldId = useId();
  const checkInFieldId = useId();
  const checkOutFieldId = useId();
  const notesFieldId = useId();

  const todayDateKey = formatDateKeyInTimezone();
  const [userId, setUserId] = useState(employees[0]?.id ?? '');
  const [dateKey, setDateKey] = useState(todayDateKey);
  const [status, setStatus] = useState<AttendanceStatus>('PRESENT');
  const [checkInTime, setCheckInTime] = useState(() =>
    formatTimeHhMmInTimezone(new Date())
  );
  const [checkOutTime, setCheckOutTime] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requiresCheckIn = status === 'PRESENT' || status === 'LATE' || status === 'HALF_DAY';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requiresCheckIn && !checkInTime.trim()) {
      setError(`Check-in time is required when status is ${status}.`);
      return;
    }
    if (checkInTime && checkOutTime && checkOutTime <= checkInTime) {
      setError('Check-out time must be later than check-in time.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await adminMarkAttendanceAction({
      userId: userId || employees[0]?.id,
      dateKey,
      status,
      checkInTime: checkInTime || null,
      checkOutTime: checkOutTime || null,
      notes,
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
      <div>
        <label htmlFor={employeeFieldId} className="mb-1 block text-xs font-medium text-slate-700">
          Employee
        </label>
        <select
          id={employeeFieldId}
          value={userId || employees[0]?.id || ''}
          onChange={(e) => setUserId(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
        >
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} {emp.employeeCode ? `(${emp.employeeCode})` : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={dateFieldId} className="mb-1 block text-xs font-medium text-slate-700">
            Date
          </label>
          <input
            id={dateFieldId}
            type="date"
            required
            max={todayDateKey}
            value={dateKey}
            onChange={(e) => setDateKey(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={statusFieldId} className="mb-1 block text-xs font-medium text-slate-700">
            Status
          </label>
          <select
            id={statusFieldId}
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
          >
            <option value="PRESENT">Present</option>
            <option value="LATE">Late</option>
            <option value="HALF_DAY">Half Day</option>
            <option value="ABSENT">Absent</option>
            <option value="ON_LEAVE">On Leave</option>
            <option value="HOLIDAY">Holiday</option>
            <option value="WEEKEND">Weekend</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={checkInFieldId} className="mb-1 block text-xs font-medium text-slate-700">
            Check-In {requiresCheckIn && <span className="text-rose-500">*</span>}
          </label>
          <input
            id={checkInFieldId}
            type="time"
            required={requiresCheckIn}
            value={checkInTime}
            onChange={(e) => setCheckInTime(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={checkOutFieldId} className="mb-1 block text-xs font-medium text-slate-700">
            Check-Out
          </label>
          <input
            id={checkOutFieldId}
            type="time"
            value={checkOutTime}
            onChange={(e) => setCheckOutTime(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor={notesFieldId} className="mb-1 block text-xs font-medium text-slate-700">
          Notes
        </label>
        <input
          id={notesFieldId}
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional HR override note..."
          className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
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
          disabled={saving || employees.length === 0}
          className="h-9 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Attendance'}
        </button>
      </div>
    </form>
  );
}

export function AdminMarkAttendanceModal({
  open,
  employees,
  onClose,
  onSaved,
}: AdminMarkAttendanceModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mark or Override Attendance"
      subtitle="Record manual attendance status and shift timings for an employee."
      maxWidth="max-w-md"
    >
      <AdminMarkAttendanceForm
        key={`${employees[0]?.id ?? 'empty'}-${open ? 'open' : 'closed'}`}
        employees={employees}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
}
