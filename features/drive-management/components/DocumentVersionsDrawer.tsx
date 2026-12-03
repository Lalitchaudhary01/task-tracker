'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, History, RotateCcw, Upload } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { formatTimestamp } from '@/lib/utils';
import {
  listDocumentVersionsAction,
  restoreDocumentVersionAction,
  uploadNewDocumentVersionAction,
} from '../actions/documents.actions';
import type { DriveDocumentDTO, DriveDocumentVersionDTO } from '../types';
import { formatFileSize } from '../utils';

interface DocumentVersionsDrawerProps {
  document: DriveDocumentDTO | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function DocumentVersionsDrawer({
  document,
  onClose,
  onUpdated,
}: DocumentVersionsDrawerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [versions, setVersions] = useState<DriveDocumentVersionDTO[]>([]);
  const [provider, setProvider] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const docId = document?.id;

  const loadVersions = useCallback(async () => {
    if (!docId) return;
    setLoading(true);
    setError(null);
    const res = await listDocumentVersionsAction(docId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setVersions(res.data.versions);
    setProvider(res.data.provider);
  }, [docId]);

  useEffect(() => {
    if (!docId) return;
    const t = window.setTimeout(() => {
      void loadVersions();
    }, 0);
    return () => window.clearTimeout(t);
  }, [docId, loadVersions]);

  const handleUploadNewVersion = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !docId) return;

    setUploading(true);
    setError(null);
    const fd = new FormData();
    fd.append('documentId', docId);
    fd.append('file', file);
    const res = await uploadNewDocumentVersionAction(fd);
    setUploading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`Uploaded Version ${res.data.versionNumber}.`);
    await loadVersions();
    await onUpdated();
  };

  const handleRestore = async (versionId: string) => {
    if (!docId) return;
    setError(null);
    const res = await restoreDocumentVersionAction({ documentId: docId, versionId });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`Restored as new Version ${res.data.restoredVersion}.`);
    await loadVersions();
    await onUpdated();
  };

  return (
    <Modal
      open={Boolean(document)}
      onClose={onClose}
      variant="drawer"
      maxWidth="540px"
      title={document ? `Version History · ${document.name}` : 'Version History'}
      subtitle={
        provider === 'GOOGLE_DRIVE'
          ? 'Live Google Drive Revision History'
          : 'Private Vault Immutable Snapshot History'
      }
      footer={
        document ? (
          <div className="flex w-full items-center justify-between gap-2">
            {document.storageProvider === 'LOCAL_PRIVATE' ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => void handleUploadNewVersion(e)}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? 'Uploading...' : 'Upload New Version'}
                </button>
              </>
            ) : (
              <span className="text-[11px] text-slate-500">
                Managed via Google Drive revisions
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : null
      }
    >
      <div className="space-y-3 text-xs">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : versions.length === 0 ? (
          <EmptyState
            title="No historical versions recorded"
            description="Uploading a new version creates a non-destructive immutable snapshot."
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {versions.map((ver, idx) => (
              <div
                key={ver.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <History className="h-3.5 w-3.5 text-[#635BDB]" />
                    <span>Version {ver.versionNumber}</span>
                    {idx === 0 && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {ver.modifiedByName} · {formatFileSize(ver.sizeBytes)} ·{' '}
                    {formatTimestamp(ver.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`${ver.downloadUrl}${ver.downloadUrl.includes('?') ? '&' : '?'}mode=download`}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </a>
                  {idx !== 0 && ver.source === 'LOCAL_PRIVATE' && (
                    <button
                      type="button"
                      onClick={() => void handleRestore(ver.id)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
