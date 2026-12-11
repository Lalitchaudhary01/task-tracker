'use client';

import React, { useId, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { upsertHolidayAction } from '../../actions/holidays/holiday.actions';
import { HOLIDAY_TYPE_OPTIONS } from '../../constants';
import { formatDateKeyInTimezone } from '../../utils/dateTime';
import type { HolidayDTO, HolidayType } from '../../types';

interface HolidayFormModalProps {
  open: boolean;
  editing: HolidayDTO | null;
  onClose: () => void;
  onSaved: () => void;
}

export function HolidayFormModal({
  open,
  editing,
  onClose,
  onSaved,
}: HolidayFormModalProps) {
  const baseId = useId();
  const [name, setName] = useState(editing?.name ?? '');
  const [dateKey, setDateKey] = useState(
    editing?.dateKey ?? formatDateKeyInTimezone()
  );
  const [type, setType] = useState<HolidayType>(editing?.type ?? 'PUBLIC');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [isOptional, setIsOptional] = useState(editing?.isOptional ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await upsertHolidayAction({
      id: editing?.id,
      name,
      dateKey,
      type,
      description,
      isOptional,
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
      title={editing ? 'Edit Holiday' : 'Add Workspace Holiday'}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        <div>
          <label htmlFor={`${baseId}-name`} className="mb-1 block text-xs font-medium text-slate-700">
            Holiday Name <span className="text-rose-500">*</span>
          </label>
          <input
            id={`${baseId}-name`}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Republic Day, Diwali"
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${baseId}-date`} className="mb-1 block text-xs font-medium text-slate-700">Date</label>
            <input
              id={`${baseId}-date`}
              type="date"
              required
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-type`} className="mb-1 block text-xs font-medium text-slate-700">Type</label>
            <select
              id={`${baseId}-type`}
              value={type}
              onChange={(e) => setType(e.target.value as HolidayType)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              {HOLIDAY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isOptional}
            onChange={(e) => setIsOptional(e.target.checked)}
            className="rounded border-slate-300 text-[#635BDB]"
          />
          Optional / Floating Holiday
        </label>
        <div>
          <label htmlFor={`${baseId}-desc`} className="mb-1 block text-xs font-medium text-slate-700">
            Description
          </label>
          <textarea
            id={`${baseId}-desc`}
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
            {saving ? 'Saving...' : 'Save Holiday'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
