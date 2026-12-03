'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface RouteErrorStateProps {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
}

export function RouteErrorState({
  error,
  reset,
  title = 'Something went wrong loading this view',
}: RouteErrorStateProps) {
  return (
    <div className="mx-auto max-w-xl p-8">
      <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-xs text-slate-600">
              An unexpected error interrupted rendering. Please try again or contact your
              workspace administrator if the issue persists.
            </p>
            {error.digest && (
              <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                Reference: {error.digest}
              </p>
            )}
            <button
              type="button"
              onClick={reset}
              className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
