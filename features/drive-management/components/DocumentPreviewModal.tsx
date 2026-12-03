'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Loader2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { getDocumentPreviewContentAction } from '../actions/documents.actions';
import type { StructuredPreviewPayload } from '../lib/document-preview';
import type { DriveDocumentDTO } from '../types';
import { formatFileSize, getDocumentCategoryLabel } from '../utils';

interface DocumentPreviewModalProps {
  document: DriveDocumentDTO | null;
  onClose: () => void;
  allowDownload?: boolean;
}

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function DocumentPreviewModal({
  document,
  onClose,
  allowDownload = true,
}: DocumentPreviewModalProps) {
  const [officePreview, setOfficePreview] = useState<StructuredPreviewPayload | null>(null);
  const [loadingOffice, setLoadingOffice] = useState(false);

  const docId = document?.id;
  const docMime = document?.mimeType;
  const docStorage = document?.storageProvider;

  const isOfficeDoc = docMime === DOCX_MIME || docMime === XLSX_MIME;

  const fetchOffice = useCallback(async () => {
    if (!docId || !isOfficeDoc || docStorage === 'NOT_CONFIGURED') return;
    setLoadingOffice(true);
    const res = await getDocumentPreviewContentAction(docId);
    setLoadingOffice(false);
    if (res.ok) {
      setOfficePreview(res.data);
    } else {
      setOfficePreview({ kind: 'UNSUPPORTED', message: res.error });
    }
  }, [docId, docStorage, isOfficeDoc]);

  useEffect(() => {
    if (!docId || !isOfficeDoc) {
      window.setTimeout(() => setOfficePreview(null), 0);
      return;
    }
    const t = window.setTimeout(() => {
      void fetchOffice();
    }, 0);
    return () => window.clearTimeout(t);
  }, [docId, fetchOffice, isOfficeDoc]);

  return (
    <Modal
      open={Boolean(document)}
      onClose={onClose}
      title={document?.name ?? 'Document Preview'}
      subtitle={
        document
          ? `${getDocumentCategoryLabel(document.mimeType)} · ${formatFileSize(document.sizeBytes)} · v${document.currentVersion ?? 1}`
          : undefined
      }
      maxWidth="840px"
      footer={
        document && (
          <div className="flex w-full items-center justify-between">
            <span className="text-[11px] text-slate-500">
              Authorized in-app stream via permission-checked API route
            </span>
            {allowDownload ? (
              <a
                href={`${document.accessUrl}?mode=download`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            ) : (
              <span className="text-[11px] font-medium text-slate-400">
                Download not permitted
              </span>
            )}
          </div>
        )
      }
    >
      {document && (
        document.storageProvider === 'NOT_CONFIGURED' ? (
          <EmptyState
            title="Binary preview unavailable"
            description="No stored file object attached to this record yet."
          />
        ) : document.mimeType.startsWith('image/') ? (
          <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${document.accessUrl}?mode=preview`}
              alt={document.name}
              className="max-h-[65vh] rounded-lg object-contain"
            />
          </div>
        ) : document.mimeType === 'application/pdf' ? (
          <iframe
            src={`${document.accessUrl}?mode=preview`}
            title={document.name}
            className="h-[68vh] w-full rounded-xl border border-slate-200"
          />
        ) : isOfficeDoc ? (
          loadingOffice ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#635BDB]" />
              Extracting safe read-only preview...
            </div>
          ) : officePreview?.kind === 'DOCX' ? (
            <div className="max-h-[65vh] space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-800">
              <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2 text-[11px] font-semibold text-slate-500">
                <FileText className="h-3.5 w-3.5 text-[#635BDB]" />
                DOCX Read-Only Document Preview
              </div>
              {officePreview.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          ) : officePreview?.kind === 'XLSX' ? (
            <div className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <tbody>
                  {officePreview.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx === 0
                          ? 'border-b border-slate-200 bg-slate-50 font-semibold text-slate-900'
                          : 'border-b border-slate-100 text-slate-700'
                      }
                    >
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="border-r border-slate-100 px-3 py-2">
                          {cell || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="Structured preview unavailable"
              description={
                officePreview?.kind === 'UNSUPPORTED'
                  ? officePreview.message
                  : 'Use the Download button below to inspect this file.'
              }
            />
          )
        ) : (
          <EmptyState
            title={`Inline preview is not supported for ${getDocumentCategoryLabel(document.mimeType)}`}
            description="Use the Download button below to inspect this file securely on your workstation."
          />
        )
      )}
    </Modal>
  );
}
