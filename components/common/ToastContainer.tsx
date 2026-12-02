'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useWorkspaceToasts } from '@/components/providers/WorkspaceProvider';
import { cn } from '@/lib/utils';

export function ToastContainer() {
  const { toasts, dismissToast } = useWorkspaceToasts();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[min(92vw,360px)] pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white p-3.5 shadow-lg transition-all',
            toast.variant === 'success' && 'border-emerald-200',
            toast.variant === 'warning' && 'border-amber-200',
            toast.variant === 'danger' && 'border-rose-200',
            (!toast.variant || toast.variant === 'default') && 'border-slate-200'
          )}
        >
          <span className="mt-0.5 shrink-0">
            {toast.variant === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : toast.variant === 'warning' || toast.variant === 'danger' ? (
              <AlertCircle className="h-4 w-4 text-amber-600" />
            ) : (
              <Info className="h-4 w-4 text-[#635BDB]" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900">{toast.title}</p>
            {toast.description && (
              <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                {toast.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

