'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Send,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  cancelAccessRequestAction,
  listEmployeeAccessRequestsAction,
  submitAccessRequestAction,
} from '../actions';
import type {
  DrivePermissionCapabilities,
  DriveRequestStatus,
  EmployeeRequestsPageDataDTO,
} from '../types';
import { CapabilityBadges } from './PermissionBadges';

const STATUS_STYLE: Record<DriveRequestStatus, { label: string; cls: string }> = {
  PENDING: {
    label: 'Pending Review',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  APPROVED: {
    label: 'Approved',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  REJECTED: {
    label: 'Declined',
    cls: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  CANCELLED: {
    label: 'Cancelled',
    cls: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  EXPIRED: {
    label: 'Expired',
    cls: 'border-slate-200 bg-slate-100 text-slate-500',
  },
};

const CAPABILITY_OPTIONS: Array<{ key: keyof DrivePermissionCapabilities; label: string }> = [
  { key: 'canView', label: 'View' },
  { key: 'canUpload', label: 'Upload' },
  { key: 'canEdit', label: 'Edit' },
  { key: 'canDownload', label: 'Download' },
  { key: 'canDelete', label: 'Delete' },
  { key: 'canShare', label: 'Share' },
];

export function MyDriveRequestsClient() {
  const [data, setData] = useState<EmployeeRequestsPageDataDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [clientId, setClientId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [capabilities, setCapabilities] = useState<DrivePermissionCapabilities>({
    canView: true,
    canUpload: false,
    canEdit: false,
    canDownload: true,
    canDelete: false,
    canShare: false,
  });
  const [durationDays, setDurationDays] = useState<string>('30');
  const [reason, setReason] = useState('');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await listEmployeeAccessRequestsAction();
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setData(res.data);
    setClientId((prev) =>
      prev && res.data.clients.some((c) => c.id === prev)
        ? prev
        : res.data.clients[0]?.id ?? ''
    );
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const allFolders = data?.folders;
  const availableFolders = useMemo(() => {
    if (!allFolders || !clientId) return [];
    return allFolders.filter((f) => f.clientId === clientId);
  }, [allFolders, clientId]);

  const effectiveFolderId = availableFolders.some((f) => f.id === folderId)
    ? folderId
    : availableFolders[0]?.id ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !effectiveFolderId) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const res = await submitAccessRequestAction({
      clientId,
      folderId: effectiveFolderId,
      capabilities: { ...capabilities, canView: true },
      requestedDurationDays: durationDays === 'PERMANENT' ? null : Number(durationDays),
      reason: reason.trim(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReason('');
    setNotice(
      'Access request submitted. Workspace administrators have been notified; access remains restricted until approved.'
    );
    await loadData();
  };

  const handleConfirmCancel = async () => {
    if (!cancelTargetId) return;
    const res = await cancelAccessRequestAction({ requestId: cancelTargetId });
    setCancelTargetId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Pending access request cancelled.');
    await loadData();
  };

  return (
    <div className="mx-auto max-w-[1240px] space-y-5">
      <PageHeader
        title="Folder Access Requests"
        subtitle="Request temporary or ongoing folder permissions for a client engagement and track administrator review decisions."
        actions={
          <Link
            href="/dashboard/my-drive"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Drive
          </Link>
        }
      />

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Request Submission Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs text-xs"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Submit New Access Request</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Submitting a request does not immediately grant folder access. An administrator must approve it first.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block font-medium text-slate-700">Client</label>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setFolderId('');
              }}
              required
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs cursor-pointer"
            >
              {(data?.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">Target Folder</label>
            <select
              value={effectiveFolderId}
              onChange={(e) => setFolderId(e.target.value)}
              required
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs cursor-pointer"
            >
              {availableFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                  {f.isSensitive ? ' (Sensitive)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">Requested Duration</label>
            <select
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs cursor-pointer"
            >
              <option value="7">7 Days</option>
              <option value="30">30 Days</option>
              <option value="90">90 Days</option>
              <option value="180">180 Days</option>
              <option value="PERMANENT">Ongoing (No fixed expiry)</option>
            </select>
          </div>
        </div>

        <div>
          <p className="mb-1.5 font-medium text-slate-700">Requested Capabilities</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {CAPABILITY_OPTIONS.map((cap) => (
              <label
                key={cap.key}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-medium text-slate-800 cursor-pointer"
              >
                <span>{cap.label}</span>
                <input
                  type="checkbox"
                  checked={capabilities[cap.key]}
                  disabled={cap.key === 'canView'}
                  onChange={(e) =>
                    setCapabilities((prev) => ({
                      ...prev,
                      [cap.key]: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#635BDB] cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium text-slate-700">
            Business Justification (required)
          </label>
          <textarea
            rows={2}
            required
            minLength={10}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain why you require access to this client folder (minimum 10 characters)..."
            className="w-full rounded-[10px] border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !clientId || !effectiveFolderId}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Submitting...' : 'Submit Access Request'}
          </button>
        </div>
      </form>

      {/* Requests History */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            My Request History ({data?.requests.length ?? 0})
          </h2>
        </div>

        {loading && !data ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : (data?.requests.length ?? 0) === 0 ? (
          <EmptyState
            title="No access requests submitted yet"
            description="Submit the form above whenever you need permission to view or upload documents inside a client folder."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Client / Folder</th>
                  <th className="px-3 py-2.5">Requested / Granted</th>
                  <th className="px-3 py-2.5">Duration & Reason</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Reviewer Note</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.requests.map((req) => {
                  const statusMeta = STATUS_STYLE[req.status];
                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900">
                          {req.clientName} ({req.clientCode})
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-slate-500">
                          <Lock className="h-3 w-3 text-slate-400" />
                          {req.folderPath}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <CapabilityBadges
                          capabilities={req.approvedPermissions ?? req.requestedPermissions}
                        />
                        {req.approvedPermissions && (
                          <p className="mt-1 text-[10px] text-emerald-700">
                            Granted capabilities active
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px]">
                        <p className="font-medium text-slate-800">
                          {req.requestedDurationDays
                            ? `${req.requestedDurationDays} days requested`
                            : 'Ongoing'}
                        </p>
                        <p className="truncate text-[11px] text-slate-500" title={req.reason}>
                          {req.reason}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            statusMeta.cls
                          )}
                        >
                          {statusMeta.label}
                        </span>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {formatTimestamp(req.createdAt)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-600">
                        {req.reviewedByName ? (
                          <div>
                            <p className="font-medium text-slate-800">
                              By {req.reviewedByName}
                            </p>
                            <p className="text-slate-500">{req.internalNote || '—'}</p>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Clock className="h-3 w-3" /> Awaiting admin
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {req.status === 'PENDING' ? (
                          <button
                            type="button"
                            onClick={() => setCancelTargetId(req.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" />
                            Cancel
                          </button>
                        ) : req.status === 'APPROVED' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Granted
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTargetId)}
        onClose={() => setCancelTargetId(null)}
        variant="danger"
        title="Cancel Pending Access Request"
        description="Cancel this pending folder access request? You can submit a new request later if needed."
        confirmLabel="Cancel Request"
        onConfirm={() => void handleConfirmCancel()}
      />
    </div>
  );
}
