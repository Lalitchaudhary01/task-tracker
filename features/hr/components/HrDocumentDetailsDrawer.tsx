'use client';

import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  FileClock,
  Lock,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { useWorkspace } from '@/features/providers';
import {
  archiveEmployeeDocumentAction,
  getEmployeeDocumentDetailsAction,
  sendDocumentExpiryReminderAction,
  updateEmployeeDocumentMetaAction,
  verifyEmployeeDocumentAction,
} from '../actions/employee-document.actions';
import { EMPLOYEE_DOCUMENT_CATEGORIES } from '../constants/navigation';
import type {
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentVerificationStatusKey,
  EmployeeDocumentVisibilityKey,
} from '../types';
import { cn } from '@/lib/utils';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HrDocumentDetailsDrawer({
  documentId,
  onClose,
  onUpdated,
  onRequestReplace,
  hrMode,
  canUpload,
  canVerify,
  canArchive,
  canManage,
}: {
  documentId: string | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onRequestReplace: (doc: EmployeeDocumentDTO) => void;
  hrMode: boolean;
  canUpload: boolean;
  canVerify: boolean;
  canArchive: boolean;
  canManage: boolean;
}) {
  const { pushToast } = useWorkspace();

  const [doc, setDoc] = useState<EmployeeDocumentDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [verifyStatus, setVerifyStatus] =
    useState<EmployeeDocumentVerificationStatusKey>('VERIFIED');
  const [verifyNotes, setVerifyNotes] = useState('');

  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] =
    useState<EmployeeDocumentCategoryKey>('OTHER');
  const [editExpiry, setEditExpiry] = useState('');
  const [editVisibility, setEditVisibility] =
    useState<EmployeeDocumentVisibilityKey>('HR_AND_EMPLOYEE');

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!documentId) return;
    let active = true;
    void getEmployeeDocumentDetailsAction(documentId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setDoc(res.data);
        setVerifyStatus(res.data.verificationStatus);
        setVerifyNotes(res.data.verificationNotes);
        setEditTitle(res.data.title);
        setEditCategory(res.data.category);
        setEditExpiry(res.data.expiryDate ?? '');
        setEditVisibility(res.data.visibility);
      } else {
        pushToast({
          title: 'Cannot open document',
          description: res.error,
          variant: 'danger',
        });
        onClose();
      }
    });
    return () => {
      active = false;
    };
  }, [documentId, onClose, pushToast]);

  const reloadDoc = async () => {
    if (!documentId) return;
    const res = await getEmployeeDocumentDetailsAction(documentId);
    if (res.ok) setDoc(res.data);
  };

  const handleSaveVerification = async () => {
    if (!doc) return;
    setBusy(true);
    const res = await verifyEmployeeDocumentAction({
      documentId: doc.id,
      verificationStatus: verifyStatus,
      verificationNotes: verifyNotes,
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Verification update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: `Marked as ${verifyStatus}`, variant: 'success' });
    await reloadDoc();
    await onUpdated();
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doc) return;
    setBusy(true);
    const res = await updateEmployeeDocumentMetaAction({
      documentId: doc.id,
      title: editTitle.trim(),
      category: editCategory,
      expiryDate: editExpiry.trim() || null,
      visibility: editVisibility,
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Metadata update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Document metadata saved', variant: 'success' });
    await reloadDoc();
    await onUpdated();
  };

  const handleArchiveToggle = async () => {
    if (!doc) return;
    setBusy(true);
    const res = await archiveEmployeeDocumentAction({
      documentId: doc.id,
      archive: !doc.archivedAt,
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Archive update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: res.data.archivedAt ? 'Document archived' : 'Document restored',
      variant: 'warning',
    });
    await reloadDoc();
    await onUpdated();
  };

  const handleSendReminder = async () => {
    if (!doc) return;
    setBusy(true);
    const res = await sendDocumentExpiryReminderAction(doc.id);
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Reminder failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: 'Renewal notification sent',
      description: `Notified ${doc.employeeName} in workspace notifications.`,
      variant: 'success',
    });
  };

  return (
    <Modal
      open={Boolean(documentId)}
      onClose={() => {
        setPreviewOpen(false);
        onClose();
      }}
      title={doc?.title ?? 'Document Details'}
      subtitle={
        doc
          ? `${doc.employeeName} · ${EMPLOYEE_DOCUMENT_CATEGORIES.find((c) => c.value === doc.category)?.label ?? doc.category} · v${doc.currentVersion}`
          : 'Loading secure metadata...'
      }
      maxWidth="700px"
    >
      {loading && !doc ? (
        <div className="py-10 text-center text-xs text-slate-500">
          Loading document details...
        </div>
      ) : doc ? (
        <div className="space-y-5 text-xs">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <a
              href={`/api/hr/documents/${doc.id}?mode=download`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Download className="h-3.5 w-3.5" />
              Download v{doc.currentVersion}
            </a>

            {doc.previewable && (
              <button
                type="button"
                onClick={() => setPreviewOpen((p) => !p)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {previewOpen ? 'Hide Preview' : 'Preview'}
              </button>
            )}

            {canUpload && !doc.archivedAt && (
              <button
                type="button"
                onClick={() => onRequestReplace(doc)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload New Version
              </button>
            )}

            {hrMode &&
              (canManage || canVerify) &&
              !doc.archivedAt &&
              (doc.expiryState === 'EXPIRED' ||
                doc.expiryState === 'EXPIRING_7D' ||
                doc.expiryState === 'EXPIRING_30D' ||
                doc.verificationStatus === 'RENEWAL_REQUIRED') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendReminder()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Notify Employee
                </button>
              )}

            {hrMode && canArchive && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleArchiveToggle()}
                className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {doc.archivedAt ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </>
                ) : (
                  <>
                    <Archive className="h-3.5 w-3.5" />
                    Archive
                  </>
                )}
              </button>
            )}
          </div>

          {previewOpen && doc.previewable && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900/5">
              {doc.mimeType.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/hr/documents/${doc.id}?mode=preview`}
                  alt={doc.title}
                  className="mx-auto max-h-[400px] w-auto object-contain p-2"
                />
              ) : (
                <iframe
                  title={doc.title}
                  src={`/api/hr/documents/${doc.id}?mode=preview`}
                  className="h-[420px] w-full border-0 bg-white"
                />
              )}
            </div>
          )}

          {/* Metadata Summary */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
            <div>
              <div className="text-[11px] text-slate-400">Original Filename</div>
              <div className="truncate font-medium text-slate-800">
                {doc.originalFileName}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">File Size</div>
              <div className="font-medium text-slate-800">
                {formatBytes(doc.fileSize)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Checksum (SHA-256)</div>
              <div className="truncate font-mono text-[11px] text-slate-700">
                {doc.checksum.slice(0, 16)}…
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Verification</div>
              <div className="font-semibold text-slate-900">
                {doc.verificationStatus}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Expiry Date</div>
              <div className="font-semibold text-slate-900">
                {doc.expiryDate || 'No expiry'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Visibility</div>
              <div className="inline-flex items-center gap-1 font-medium text-slate-800">
                {doc.visibility === 'HR_ONLY' && <Lock className="h-3 w-3 text-slate-500" />}
                {doc.visibility === 'HR_ONLY' ? 'HR Confidential' : 'HR & Employee'}
              </div>
            </div>
          </div>

          {doc.verificationNotes && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-amber-900">
              <div className="font-semibold">Verification / Review Notes</div>
              <p className="mt-0.5 text-[11px]">{doc.verificationNotes}</p>
            </div>
          )}

          {/* HR Verification Controls */}
          {hrMode && canVerify && !doc.archivedAt && (
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
                Verification &amp; Compliance Review
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <select
                  value={verifyStatus}
                  onChange={(e) =>
                    setVerifyStatus(
                      e.target.value as EmployeeDocumentVerificationStatusKey
                    )
                  }
                  className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="PENDING">Pending Review</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="RENEWAL_REQUIRED">Renewal Required</option>
                </select>
                <input
                  type="text"
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Verification remarks (shared if rejected/renewal)..."
                  className="sm:col-span-2 h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveVerification()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Save Verification Status
              </button>
            </div>
          )}

          {/* HR Metadata Editor */}
          {hrMode && (canManage || canUpload) && (
            <form
              onSubmit={handleSaveMeta}
              className="rounded-xl border border-slate-200 p-4 space-y-3"
            >
              <div className="font-semibold text-slate-900">Edit Metadata</div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
                />
                <select
                  value={editCategory}
                  onChange={(e) =>
                    setEditCategory(e.target.value as EmployeeDocumentCategoryKey)
                  }
                  className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={editExpiry}
                  onChange={(e) => setEditExpiry(e.target.value)}
                  className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
                />
                <select
                  value={editVisibility}
                  onChange={(e) =>
                    setEditVisibility(e.target.value as EmployeeDocumentVisibilityKey)
                  }
                  className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="HR_AND_EMPLOYEE">HR &amp; Employee</option>
                  <option value="HR_ONLY">HR Confidential Only</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Update Metadata
              </button>
            </form>
          )}

          {/* Version History */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <FileClock className="h-4 w-4 text-[#635BDB]" />
              Version History ({doc.versions?.length ?? 1})
            </div>
            <div className="space-y-2">
              {(doc.versions ?? []).map((v) => (
                <div
                  key={v.id}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5',
                    v.versionNumber === doc.currentVersion
                      ? 'border-indigo-200 bg-indigo-50/50'
                      : 'border-slate-100 bg-slate-50/70'
                  )}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      v{v.versionNumber} · {v.originalFileName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatBytes(v.fileSize)} · Uploaded by {v.uploadedByName} on{' '}
                      {v.createdAt.slice(0, 10)}
                    </div>
                    {v.changeNote && (
                      <div className="text-[11px] text-slate-600 italic">
                        {v.changeNote}
                      </div>
                    )}
                  </div>
                  <a
                    href={`/api/hr/documents/${doc.id}?versionId=${v.id}&mode=download`}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
