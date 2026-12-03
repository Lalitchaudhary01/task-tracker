'use client';

import React, { useState } from 'react';
import { FolderPlus, Link2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { mapApplicationFolderAction } from '../actions';
import type { FolderMappingRowDTO, GoogleSharedDriveItemDTO } from '../types';

interface FolderMappingModalProps {
  open: boolean;
  onClose: () => void;
  folderRows: FolderMappingRowDTO[];
  sharedDrives: GoogleSharedDriveItemDTO[];
  initialFolderId?: string;
  initialGoogleFolderId?: string;
  initialDriveId?: string | null;
  onMapped: () => Promise<void>;
}

export function FolderMappingModal({
  open,
  onClose,
  folderRows,
  sharedDrives,
  initialFolderId,
  initialGoogleFolderId,
  initialDriveId,
  onMapped,
}: FolderMappingModalProps) {
  const [folderId, setFolderId] = useState(
    initialFolderId ?? folderRows[0]?.folderId ?? ''
  );
  const [driveId, setDriveId] = useState(
    initialDriveId ?? sharedDrives[0]?.googleDriveId ?? ''
  );
  const [googleFolderId, setGoogleFolderId] = useState(initialGoogleFolderId ?? '');
  const [createRemoteIfMissing, setCreateRemoteIfMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderId) return;
    setError(null);
    setSaving(true);
    const res = await mapApplicationFolderAction({
      folderId,
      googleDriveId: driveId || null,
      googleFolderId: createRemoteIfMissing ? undefined : googleFolderId.trim() || undefined,
      createRemoteIfMissing,
      remoteParentId: driveId || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await onMapped();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="520px"
      title="Map ArthoVista Folder to Google Drive"
      subtitle="Link an application folder using a stable Google Drive folder ID or create the corresponding folder in a Shared Drive."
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
            form="folder-mapping-form"
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60 cursor-pointer"
          >
            {createRemoteIfMissing ? (
              <FolderPlus className="h-3.5 w-3.5" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            {saving ? 'Mapping...' : createRemoteIfMissing ? 'Create & Link' : 'Verify & Link'}
          </button>
        </>
      }
    >
      <form id="folder-mapping-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 text-xs">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block font-medium text-slate-700">
            ArthoVista Client Folder
          </label>
          <select
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
            required
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs cursor-pointer"
          >
            {folderRows.map((row) => (
              <option key={row.folderId} value={row.folderId}>
                {row.clientName} · {row.folderPath}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-medium text-slate-700">
            Target Google Shared Drive
          </label>
          <select
            value={driveId}
            onChange={(e) => setDriveId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs cursor-pointer"
          >
            <option value="">Any accessible Google Drive / My Drive</option>
            {sharedDrives
              .filter((d) => Boolean(d.googleDriveId))
              .map((d) => (
                <option key={d.id} value={d.googleDriveId!}>
                  {d.name} ({d.googleDriveId})
                </option>
              ))}
          </select>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={createRemoteIfMissing}
            onChange={(e) => setCreateRemoteIfMissing(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
          />
          Create new Google Drive folder automatically inside target Drive
        </label>

        {!createRemoteIfMissing && (
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Existing Google Drive Folder ID
            </label>
            <input
              type="text"
              required
              value={googleFolderId}
              onChange={(e) => setGoogleFolderId(e.target.value)}
              placeholder="e.g. 1A2B3C4D5E6F..."
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 font-mono text-xs"
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
