'use client';

import React from 'react';
import { Modal } from '@/components/common/Modal';
import { formatTimestamp } from '@/lib/utils';
import type { DriveDocumentDTO } from '../types';
import { formatFileSize } from '../utils';

interface DocumentMetadataDrawerProps {
  document: DriveDocumentDTO | null;
  onClose: () => void;
}

export function DocumentMetadataDrawer({
  document,
  onClose,
}: DocumentMetadataDrawerProps) {
  return (
    <Modal
      open={Boolean(document)}
      onClose={onClose}
      title={document?.name ?? 'Document Metadata'}
      variant="drawer"
      maxWidth="420px"
    >
      {document && (
        <div className="space-y-3 text-xs">
          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Client</span>
              <span className="font-medium text-slate-900">{document.clientName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Folder Path</span>
              <span className="font-mono text-[11px] text-slate-800">{document.folderPath}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Format</span>
              <span className="font-medium text-slate-900">{document.mimeType}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Size</span>
              <span className="font-medium text-slate-900">
                {formatFileSize(document.sizeBytes)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Owner</span>
              <span className="font-medium text-slate-900">
                {document.ownerName ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Uploaded By</span>
              <span className="font-medium text-slate-900">
                {document.uploaderName ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Storage Backend</span>
              <span className="font-mono text-[11px] text-slate-800">
                {document.storageProvider}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Created</span>
              <span className="text-slate-700">{formatTimestamp(document.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Updated</span>
              <span className="text-slate-700">{formatTimestamp(document.updatedAt)}</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
