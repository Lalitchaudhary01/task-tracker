'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Lock } from 'lucide-react';

interface AccessDeniedProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

export function AccessDenied({
  title = 'Access Restricted (403)',
  description = 'Your current role does not have permission to view this page. Contact a workspace administrator if you need access.',
  backHref = '/dashboard',
  backLabel = 'Return to Dashboard',
}: AccessDeniedProps) {
  return (
    <div className="mx-auto max-w-[540px] py-14">
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-base font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-xs text-slate-500 leading-relaxed">
          {description}
        </p>
        <div className="mt-6">
          <Link
            href={backHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}

