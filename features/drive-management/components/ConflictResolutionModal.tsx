'use client';

import React, { useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { resolveSyncConflictAction } from '../actions';

interface ConflictResolutionModalProps {
  target: {
    resourceType: 'FOLDER' | 'DOCUMENT';
    resourceId: string;
    label: string;
    status: string;
  } | null;
  onClose: () => void;
  onResolved: () => Promise<void>;
}

export function ConflictResolutionModal({
  target,
  onClose,
  onResolved,
}: ConflictResolutionModalProps) {
  const [resolution, setResolution] = useState<
    'KEEP_LOCAL' | 'ACCEPT_REMOTE' | 'RE_LINK_REMOTE' | 'MARK_LOCAL_ONLY'
  >('ACCEPT_REMOTE');
  const [newGoogleId, setNewGoogleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError(null);
    setSaving(true);
    const res = await resolveSyncConflictAction({
      resourceType: target.resourceType,
      resourceId: target.resourceId,
      resolution,
      newGoogleId: resolution === 'RE_LINK_REMOTE' ? newGoogleId.trim() : undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await onResolved();
    onClose();
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      maxWidth="480px"
      title="Resolve Synchronization Conflict"
      subtitle={target ? `${target.label} (${target.status})` : ''}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="resolve-conflict-form"
            disabled={saving}
            className="inline-flex h-9 items-center rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Applying...' : 'Apply Resolution'}
          </button>
        </>
      }
    >
      <form id="resolve-conflict-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="space-y-2">
          {(
            [
              {
                id: 'ACCEPT_REMOTE',
                label: 'Accept Remote Baseline',
                hint: 'Mark synchronized using current Google Drive state without silent overwrite.',
              },
              {
                id: 'KEEP_LOCAL',
                label: 'Keep Local Metadata Baseline',
                hint: 'Preserve ArthoVista metadata baseline and clear pending conflict.',
              },
              {
                id: 'RE_LINK_REMOTE',
                label: 'Re-link to Replacement Google Drive ID',
                hint: 'Bind this record to a replacement Google Drive folder or file ID.',
              },
              {
                id: 'MARK_LOCAL_ONLY',
                label: 'Unlink Remote Mapping (Local Only)',
                hint: 'Detach Google Drive ID while preserving all local records and permissions.',
              },
            ] as const
          ).map((opt) => (
            <label
              key={opt.id}
              className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 hover:bg-slate-50 cursor-pointer"
            >
              <input
                type="radio"
                name="resolution"
                checked={resolution === opt.id}
                onChange={() => setResolution(opt.id)}
                className="mt-0.5 h-3.5 w-3.5 text-[#635BDB] cursor-pointer"
              />
              <div>
                <p className="font-semibold text-slate-900">{opt.label}</p>
                <p className="text-[11px] text-slate-500">{opt.hint}</p>
              </div>
            </label>
          ))}
        </div>

        {resolution === 'RE_LINK_REMOTE' && (
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Replacement Google Drive ID
            </label>
            <input
              type="text"
              required
              value={newGoogleId}
              onChange={(e) => setNewGoogleId(e.target.value)}
              placeholder="Google Drive folder/file ID"
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 font-mono text-xs"
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
