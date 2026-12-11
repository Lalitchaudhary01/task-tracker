'use client';

import React, { useId, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { upsertAnnouncementAction } from '../../actions/announcements/announcement.actions';
import { ANNOUNCEMENT_TARGET_ROLES } from '../../constants';
import type { HrAnnouncementDTO, HrAnnouncementPriority } from '../../types';

interface AnnouncementFormModalProps {
  open: boolean;
  editing: HrAnnouncementDTO | null;
  departments: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: () => void;
}

export function AnnouncementFormModal({
  open,
  editing,
  departments,
  onClose,
  onSaved,
}: AnnouncementFormModalProps) {
  const baseId = useId();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [content, setContent] = useState(editing?.content ?? '');
  const [priority, setPriority] = useState<HrAnnouncementPriority>(
    editing?.priority ?? 'NORMAL'
  );
  const [targetRole, setTargetRole] = useState(editing?.targetRole ?? 'ALL');
  const [targetDepartmentId, setTargetDepartmentId] = useState(
    editing?.targetDepartmentId ?? ''
  );
  const [isPinned, setIsPinned] = useState(editing?.isPinned ?? false);
  const [expiresAtDateKey, setExpiresAtDateKey] = useState(
    editing?.expiresAt ? editing.expiresAt.slice(0, 10) : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await upsertAnnouncementAction({
      id: editing?.id,
      title,
      content,
      priority,
      targetRole,
      targetDepartmentId: targetDepartmentId || null,
      isPinned,
      expiresAtDateKey: expiresAtDateKey || null,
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
      title={editing ? 'Edit Announcement' : 'Publish HR Announcement'}
      subtitle="Targeted announcements notify matching workspace employees immediately."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        <div>
          <label htmlFor={`${baseId}-title`} className="mb-1 block text-xs font-medium text-slate-700">
            Title <span className="text-rose-500">*</span>
          </label>
          <input
            id={`${baseId}-title`}
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Updated Office Hours & Holiday Policy"
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${baseId}-priority`} className="mb-1 block text-xs font-medium text-slate-700">
              Priority
            </label>
            <select
              id={`${baseId}-priority`}
              value={priority}
              onChange={(e) => setPriority(e.target.value as HrAnnouncementPriority)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="NORMAL">Normal</option>
              <option value="IMPORTANT">Important</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-targetRole`} className="mb-1 block text-xs font-medium text-slate-700">
              Target Role
            </label>
            <select
              id={`${baseId}-targetRole`}
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              {ANNOUNCEMENT_TARGET_ROLES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-targetDepartment`} className="mb-1 block text-xs font-medium text-slate-700">
              Department
            </label>
            <select
              id={`${baseId}-targetDepartment`}
              value={targetDepartmentId}
              onChange={(e) => setTargetDepartmentId(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 items-center">
          <div>
            <label htmlFor={`${baseId}-expires`} className="mb-1 block text-xs font-medium text-slate-700">
              Expires On (optional)
            </label>
            <input
              id={`${baseId}-expires`}
              type="date"
              value={expiresAtDateKey}
              onChange={(e) => setExpiresAtDateKey(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
            />
          </div>
          <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-slate-300 text-[#635BDB]"
            />
            Pin to top of Announcements
          </label>
        </div>

        <div>
          <label htmlFor={`${baseId}-content`} className="mb-1 block text-xs font-medium text-slate-700">
            Announcement Message <span className="text-rose-500">*</span>
          </label>
          <textarea
            id={`${baseId}-content`}
            rows={4}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write the full announcement..."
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
            {saving ? 'Publishing...' : editing ? 'Update Announcement' : 'Publish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
