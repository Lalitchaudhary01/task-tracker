'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Modal } from './Modal';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (note?: string) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger' | 'success';
  requireNote?: boolean;
  noteLabel?: string;
  notePlaceholder?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  requireNote = false,
  noteLabel = 'Reason / Notes',
  notePlaceholder = 'Add context for the audit log...',
}: ConfirmDialogProps) {
  const [note, setNote] = useState('');

  const handleConfirm = () => {
    if (requireNote && !note.trim()) return;
    onConfirm(note.trim() || undefined);
    setNote('');
    onClose();
  };

  const handleCancel = () => {
    setNote('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleCancel}
      title={title}
      maxWidth="440px"
      footer={
        <>
          <button
            type="button"
            autoFocus
            onClick={handleCancel}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={requireNote && !note.trim()}
            onClick={handleConfirm}
            className={cn(
              'h-9 rounded-[10px] px-4 text-xs font-medium text-white transition-colors disabled:opacity-50',
              variant === 'danger' && 'bg-rose-600 hover:bg-rose-700',
              variant === 'success' && 'bg-emerald-600 hover:bg-emerald-700',
              variant === 'primary' && 'bg-[#635BDB] hover:bg-[#5249C9]'
            )}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
            variant === 'danger' && 'bg-rose-50 text-rose-600',
            variant === 'success' && 'bg-emerald-50 text-emerald-600',
            variant === 'primary' && 'bg-indigo-50 text-[#635BDB]'
          )}
        >
          {variant === 'success' ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <AlertTriangle className="h-5 w-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
          {(requireNote || noteLabel) && (
            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {noteLabel}
                {requireNote && <span className="text-rose-500"> *</span>}
              </label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={notePlaceholder}
                className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

