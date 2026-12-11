'use client';

import React, { useId, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { upsertCompanyEventAction } from '../../actions/events/event.actions';
import { COMPANY_EVENT_TYPE_OPTIONS } from '../../constants';
import { formatDateKeyInTimezone } from '../../utils/dateTime';
import type { CompanyEventDTO, CompanyEventType } from '../../types';

interface EventFormModalProps {
  open: boolean;
  editing: CompanyEventDTO | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EventFormModal({
  open,
  editing,
  onClose,
  onSaved,
}: EventFormModalProps) {
  const baseId = useId();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [eventType, setEventType] = useState<CompanyEventType>(
    editing?.eventType ?? 'MEETING'
  );
  const [startDateKey, setStartDateKey] = useState(
    editing?.startDateKey ?? formatDateKeyInTimezone()
  );
  const [endDateKey, setEndDateKey] = useState(
    editing?.endDate
      ? editing.endDate.slice(0, 10)
      : (editing?.startDateKey ?? formatDateKeyInTimezone())
  );
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [location, setLocation] = useState(editing?.location ?? '');
  const [isAllDay, setIsAllDay] = useState(editing?.isAllDay ?? false);
  const [description, setDescription] = useState(editing?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (endDateKey && endDateKey < startDateKey) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    if (!isAllDay && (!endDateKey || endDateKey === startDateKey) && startTime && endTime && endTime <= startTime) {
      setError('End time must be later than start time.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await upsertCompanyEventAction({
      id: editing?.id,
      title,
      eventType,
      startDateKey,
      endDateKey: endDateKey || startDateKey,
      startTime,
      endTime,
      location,
      isAllDay,
      description,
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
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Company Event' : 'Schedule Company Event'}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        <div>
          <label htmlFor={`${baseId}-title`} className="mb-1 block text-xs font-medium text-slate-700">
            Event Title <span className="text-rose-500">*</span>
          </label>
          <input
            id={`${baseId}-title`}
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Q4 All-Hands Town Hall"
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${baseId}-type`} className="mb-1 block text-xs font-medium text-slate-700">Type</label>
            <select
              id={`${baseId}-type`}
              value={eventType}
              onChange={(e) => setEventType(e.target.value as CompanyEventType)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              {COMPANY_EVENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-startDate`} className="mb-1 block text-xs font-medium text-slate-700">Start Date</label>
            <input
              id={`${baseId}-startDate`}
              type="date"
              required
              value={startDateKey}
              onChange={(e) => {
                setStartDateKey(e.target.value);
                if (endDateKey < e.target.value) setEndDateKey(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-endDate`} className="mb-1 block text-xs font-medium text-slate-700">End Date</label>
            <input
              id={`${baseId}-endDate`}
              type="date"
              required
              min={startDateKey}
              value={endDateKey}
              onChange={(e) => setEndDateKey(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor={`${baseId}-startTime`} className="mb-1 block text-xs font-medium text-slate-700">
              Start Time (IST)
            </label>
            <input
              id={`${baseId}-startTime`}
              type="time"
              disabled={isAllDay}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-endTime`} className="mb-1 block text-xs font-medium text-slate-700">
              End Time (IST)
            </label>
            <input
              id={`${baseId}-endTime`}
              type="time"
              disabled={isAllDay}
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
            />
          </div>
          <label className="flex h-9 items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isAllDay}
              onChange={(e) => setIsAllDay(e.target.checked)}
              className="rounded border-slate-300 text-[#635BDB]"
            />
            All-Day Event
          </label>
        </div>
        <div>
          <label htmlFor={`${baseId}-location`} className="mb-1 block text-xs font-medium text-slate-700">
            Location / Meeting Link
          </label>
          <input
            id={`${baseId}-location`}
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Main Conference Room / Google Meet"
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-description`} className="mb-1 block text-xs font-medium text-slate-700">
            Description
          </label>
          <textarea
            id={`${baseId}-description`}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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
            disabled={saving}
            className="h-9 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            {saving ? 'Saving...' : 'Save Event'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
