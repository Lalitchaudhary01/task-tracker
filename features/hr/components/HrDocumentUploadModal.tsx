'use client';

import React, { useState } from 'react';
import { AlertTriangle, FileUp } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { useWorkspace } from '@/features/providers';
import {
  replaceEmployeeDocumentVersionAction,
  uploadEmployeeDocumentAction,
} from '../actions/employee-document.actions';
import { EMPLOYEE_DOCUMENT_CATEGORIES } from '../constants/navigation';
import type {
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentVisibilityKey,
} from '../types';

const ALLOWED_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp';
const MAX_BYTES = 25 * 1024 * 1024;

export function HrDocumentUploadModal({
  open,
  onClose,
  onSuccess,
  storageConfigured,
  storageNotice,
  hrMode,
  fixedEmployeeId,
  replacingDocument = null,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  storageConfigured: boolean;
  storageNotice: string;
  hrMode: boolean;
  fixedEmployeeId?: string;
  replacingDocument?: EmployeeDocumentDTO | null;
}) {
  const { teamMembers, currentMember, pushToast } = useWorkspace();

  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );

  const defaultEmployeeId =
    fixedEmployeeId ??
    (hrMode ? activeEmployees[0]?.id ?? '' : currentMember?.id ?? '');

  const [employeeId, setEmployeeId] = useState(defaultEmployeeId);
  const [category, setCategory] = useState<EmployeeDocumentCategoryKey>(
    replacingDocument?.category ?? 'IDENTITY_PROOF'
  );
  const [title, setTitle] = useState(replacingDocument?.title ?? '');
  const [description, setDescription] = useState(
    replacingDocument?.description ?? ''
  );
  const [expiryDate, setExpiryDate] = useState(
    replacingDocument?.expiryDate ?? ''
  );
  const [visibility, setVisibility] = useState<EmployeeDocumentVisibilityKey>(
    replacingDocument?.visibility ?? 'HR_AND_EMPLOYEE'
  );
  const [isRequired, setIsRequired] = useState(
    replacingDocument?.isRequired ?? false
  );
  const [changeNote, setChangeNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setError('');
    if (!picked) {
      setFile(null);
      return;
    }
    if (picked.size <= 0) {
      setError('Selected file is empty.');
      setFile(null);
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError('File exceeds the 25 MB upload limit.');
      setFile(null);
      return;
    }
    setFile(picked);
    if (!replacingDocument && !title.trim()) {
      const base = picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(base.slice(0, 120));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storageConfigured) {
      setError(storageNotice);
      return;
    }
    if (!file) {
      setError('Please select a file to upload.');
      return;
    }

    setError('');
    setSubmitting(true);

    const fd = new FormData();
    fd.append('file', file);

    if (replacingDocument) {
      fd.append('documentId', replacingDocument.id);
      fd.append('changeNote', changeNote.trim());
      fd.append('expiryDate', expiryDate.trim());
      const res = await replaceEmployeeDocumentVersionAction(fd);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      pushToast({
        title: 'New document version uploaded',
        description: `${res.data.title} is now at v${res.data.currentVersion}.`,
        variant: 'success',
      });
    } else {
      if (!title.trim()) {
        setSubmitting(false);
        setError('Document title is required.');
        return;
      }
      fd.append('employeeId', employeeId);
      fd.append('category', category);
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      fd.append('expiryDate', expiryDate.trim());
      fd.append('visibility', hrMode ? visibility : 'HR_AND_EMPLOYEE');
      fd.append('isRequired', hrMode && isRequired ? 'true' : 'false');
      fd.append('changeNote', changeNote.trim());

      const res = await uploadEmployeeDocumentAction(fd);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      pushToast({
        title: 'Employee document uploaded',
        description: `${res.data.title} saved securely to private vault.`,
        variant: 'success',
      });
    }

    await onSuccess();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        replacingDocument
          ? `Upload New Version — ${replacingDocument.title}`
          : 'Upload Employee Document'
      }
      subtitle={
        replacingDocument
          ? `Current version v${replacingDocument.currentVersion} will be preserved in version history.`
          : 'Files are encrypted/stored privately outside public/ with SHA-256 checksum integrity.'
      }
      maxWidth="580px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="hr-doc-upload-form"
            disabled={submitting || !storageConfigured}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            {submitting
              ? 'Uploading...'
              : replacingDocument
                ? 'Upload Replacement'
                : 'Upload Document'}
          </button>
        </>
      }
    >
      <form id="hr-doc-upload-form" onSubmit={handleSubmit} className="space-y-4">
        {!storageConfigured && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div>{storageNotice}</div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        {!replacingDocument && hrMode && !fixedEmployeeId && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Employee <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department} · {emp.employeeCode || emp.email})
                </option>
              ))}
            </select>
          </div>
        )}

        {!replacingDocument && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as EmployeeDocumentCategoryKey)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
              >
                {EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Document Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Signed Offer Letter 2026"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Expiry Date (Optional)
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900"
            />
          </div>

          {!replacingDocument && hrMode && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as EmployeeDocumentVisibilityKey)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
              >
                <option value="HR_AND_EMPLOYEE">HR &amp; Employee (Self-Service)</option>
                <option value="HR_ONLY">HR Confidential Only</option>
              </select>
            </div>
          )}
        </div>

        {!replacingDocument && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes about scope, issuer, or validity..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {replacingDocument ? 'Version Change Note' : 'Upload Note (Optional)'}
          </label>
          <input
            type="text"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            placeholder={
              replacingDocument
                ? 'e.g., Renewed passport valid until 2036'
                : 'e.g., Verified onboarding submission'
            }
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900"
          />
        </div>

        {!replacingDocument && hrMode && (
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(e) => setIsRequired(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
            />
            <span>Mark as compliance-required document</span>
          </label>
        )}

        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
          <label className="flex cursor-pointer flex-col items-center gap-1.5 text-center">
            <FileUp className="h-5 w-5 text-[#635BDB]" />
            <span className="text-xs font-semibold text-slate-800">
              {file ? file.name : 'Choose PDF, Word, Excel, or Image (max 25 MB)'}
            </span>
            <span className="text-[11px] text-slate-500">
              Allowed: PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, WebP
            </span>
            <input
              type="file"
              accept={ALLOWED_ACCEPT}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>
      </form>
    </Modal>
  );
}
