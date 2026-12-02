'use client';

import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  variant?: 'modal' | 'drawer' | 'nav-drawer';
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  hideHeader?: boolean;
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  variant = 'modal',
  maxWidth,
  children,
  footer,
  hideHeader = false,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.setAttribute('closedby', 'any');
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Sync browser Esc / close events back to React state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      if (open) onClose();
    };
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [open, onClose]);

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isOutside(e, dialog);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pressedOutsideRef.current && isOutside(e, dialog)) {
      onClose();
    }
    pressedOutsideRef.current = false;
  };

  const variantClass =
    variant === 'drawer'
      ? 'drawer-dialog'
      : variant === 'nav-drawer'
      ? 'nav-drawer-dialog'
      : 'modal-dialog';

  const styleObj: React.CSSProperties | undefined = maxWidth
    ? variant === 'drawer'
      ? ({ '--drawer-max-w': maxWidth } as React.CSSProperties)
      : ({ '--dialog-max-w': maxWidth } as React.CSSProperties)
    : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={hideHeader ? undefined : titleId}
      aria-label={hideHeader ? title : undefined}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      style={styleObj}
      className={cn(variantClass, className)}
    >
      <div className={variant === 'modal' ? 'modal-shell' : 'drawer-shell'}>
        {!hideHeader && (
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 shrink-0 bg-white">
            <div className="min-w-0">
              <h1 id={titleId} className="text-base font-semibold text-slate-900 leading-6">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4 py-3.5 sm:px-5 sm:py-4">
          {children}
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5 sm:py-3.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

