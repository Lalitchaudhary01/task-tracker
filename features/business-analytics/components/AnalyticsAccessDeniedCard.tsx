import Link from 'next/link';
import { ArrowLeft, LineChart, Lock, ShieldAlert } from 'lucide-react';
import type { AnalyticsPortalPermissionKey } from '../types';

interface AnalyticsAccessDeniedCardProps {
  title?: string;
  message: string;
  requiredPermission?: AnalyticsPortalPermissionKey;
  isMainAdmin?: boolean;
  backHref?: string;
  backLabel?: string;
}

export function AnalyticsAccessDeniedCard({
  title = '403 — Business Analytics & MIS Access Restricted',
  message,
  requiredPermission,
  isMainAdmin = false,
  backHref = '/dashboard',
  backLabel = 'Return to Main Workspace',
}: AnalyticsAccessDeniedCardProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
          {requiredPermission ? (
            <ShieldAlert className="h-6 w-6" />
          ) : (
            <Lock className="h-6 w-6" />
          )}
        </div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>

        {requiredPermission && (
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <LineChart className="h-3.5 w-3.5 text-[#5249C9]" />
            Required permission: <code>{requiredPermission}</code>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {isMainAdmin && (
            <Link
              href="/dashboard/roles"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#5249C9]"
            >
              Configure Analytics Roles
            </Link>
          )}
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
