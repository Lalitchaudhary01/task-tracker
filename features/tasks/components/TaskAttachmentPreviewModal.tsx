'use client';

import React, { useEffect, useMemo } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Eye,
  FileText,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Attachment } from '@/types';
import {
  getTaskAttachmentContentUrl,
  inferAttachmentMimeType,
  isPreviewableAttachmentMime,
} from '../lib/attachments';

function base64ToBlobUrl(dataBase64: string, mimeType: string): string | null {
  try {
    const stripped = dataBase64.includes(',')
      ? dataBase64.slice(dataBase64.indexOf(',') + 1)
      : dataBase64;
    const binary = atob(stripped);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function triggerAttachmentDownload(input: {
  attachment: Attachment;
  taskId?: string;
  onUnavailable?: () => void;
}): void {
  const { attachment, taskId, onUnavailable } = input;
  const resolvedMime = inferAttachmentMimeType(
    attachment.name,
    attachment.mimeType
  );

  if (attachment.dataBase64) {
    const blobUrl = base64ToBlobUrl(attachment.dataBase64, resolvedMime);
    if (!blobUrl) {
      onUnavailable?.();
      return;
    }
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    return;
  }

  if (taskId && attachment.hasFile) {
    const link = document.createElement('a');
    link.href = getTaskAttachmentContentUrl(taskId, attachment.id, 'download');
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }

  onUnavailable?.();
}

export function TaskAttachmentRowActions({
  attachment,
  taskId,
  onView,
  onDownloadUnavailable,
  compact = false,
}: {
  attachment: Attachment;
  taskId?: string;
  onView: (attachment: Attachment) => void;
  onDownloadUnavailable?: () => void;
  compact?: boolean;
}) {
  const hasContent = Boolean(
    attachment.dataBase64 || (taskId && attachment.hasFile)
  );

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => {
          if (!hasContent) {
            onDownloadUnavailable?.();
            return;
          }
          onView(attachment);
        }}
        title={
          hasContent
            ? `View ${attachment.name}`
            : 'Re-upload this older attachment to view'
        }
        aria-label={`View ${attachment.name}`}
        className={
          compact
            ? `inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
                hasContent
                  ? 'text-[#635BDB] hover:bg-indigo-50'
                  : 'text-slate-400 hover:bg-slate-100'
              }`
            : `inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                hasContent
                  ? 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/60 hover:text-[#635BDB]'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`
        }
      >
        <Eye className="h-3 w-3" />
        <span>View</span>
      </button>

      <button
        type="button"
        onClick={() =>
          triggerAttachmentDownload({
            attachment,
            taskId,
            onUnavailable: onDownloadUnavailable,
          })
        }
        title={
          hasContent
            ? `Download ${attachment.name}`
            : 'Re-upload this older attachment to download'
        }
        aria-label={`Download ${attachment.name}`}
        className={
          compact
            ? `inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
                hasContent
                  ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  : 'text-slate-400 hover:bg-slate-100'
              }`
            : `inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                hasContent
                  ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`
        }
      >
        <Download className="h-3 w-3" />
        <span>Download</span>
      </button>
    </div>
  );
}

interface TaskAttachmentPreviewModalProps {
  attachment: Attachment | null;
  taskId?: string;
  onClose: () => void;
}

export function TaskAttachmentPreviewModal({
  attachment,
  taskId,
  onClose,
}: TaskAttachmentPreviewModalProps) {
  const resolvedMime = useMemo(
    () =>
      attachment
        ? inferAttachmentMimeType(attachment.name, attachment.mimeType)
        : 'application/octet-stream',
    [attachment]
  );

  const blobUrl = useMemo(() => {
    if (!attachment?.dataBase64) return null;
    return base64ToBlobUrl(attachment.dataBase64, resolvedMime);
  }, [attachment, resolvedMime]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  const previewUrl = useMemo(() => {
    if (!attachment) return null;
    if (blobUrl) return blobUrl;
    if (taskId && attachment.hasFile) {
      return getTaskAttachmentContentUrl(taskId, attachment.id, 'preview');
    }
    return null;
  }, [attachment, blobUrl, taskId]);

  const canPreviewInline = attachment
    ? isPreviewableAttachmentMime(resolvedMime, attachment.name)
    : false;
  const isImage = resolvedMime.startsWith('image/');

  return (
    <Modal
      open={Boolean(attachment)}
      onClose={onClose}
      title={attachment?.name ?? 'Attachment Preview'}
      subtitle={
        attachment ? `${attachment.type} · ${attachment.size}` : undefined
      }
      maxWidth="860px"
      footer={
        attachment ? (
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {previewUrl && canPreviewInline && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  Open in New Tab
                </a>
              )}
            </div>
            <div className="flex items-center gap-2">
              {previewUrl && (
                <button
                  type="button"
                  onClick={() =>
                    triggerAttachmentDownload({
                      attachment,
                      taskId,
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {!attachment ? null : !previewUrl ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 px-6 py-10 text-center">
          <AlertCircle className="h-8 w-8 text-amber-500 mb-2" />
          <p className="text-sm font-semibold text-slate-900">
            File content not stored for this older attachment
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-600">
            This attachment was saved before binary document storage was enabled.
            Re-upload the file from Edit Task or Task Details to view and
            download it.
          </p>
        </div>
      ) : !canPreviewInline ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 px-6 py-12 text-center">
          <FileText className="h-9 w-9 text-[#635BDB] mb-2.5" />
          <p className="text-sm font-semibold text-slate-900">
            In-browser preview is not available for {attachment.type} files
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Download the document to view it in its native application.
          </p>
        </div>
      ) : isImage ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={attachment.name}
            className="max-h-[68vh] w-auto rounded-lg object-contain"
          />
        </div>
      ) : (
        <iframe
          src={previewUrl}
          title={attachment.name}
          className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white"
        />
      )}
    </Modal>
  );
}
