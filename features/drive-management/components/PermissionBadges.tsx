'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import type {
  DrivePermissionCapabilities,
  DrivePermissionSource,
  DrivePermissionStatus,
} from '../types';

export function PermissionStatusBadge({ status }: { status: DrivePermissionStatus | 'NONE' }) {
  const styles: Record<string, string> = {
    ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    EXPIRED: 'border-amber-200 bg-amber-50 text-amber-700',
    REVOKED: 'border-rose-200 bg-rose-50 text-rose-700',
    NONE: 'border-slate-200 bg-slate-100 text-slate-500',
  };

  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
        styles[status] ?? styles.NONE
      )}
    >
      {status === 'NONE' ? 'NO ACCESS' : status}
    </span>
  );
}

export function PermissionSourceBadge({ source }: { source: DrivePermissionSource }) {
  const map: Record<DrivePermissionSource, { label: string; cls: string }> = {
    DIRECT: {
      label: 'Direct',
      cls: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
    },
    EXPLICIT_OVERRIDE: {
      label: 'Child Override',
      cls: 'border-purple-200 bg-purple-50 text-purple-700',
    },
    INHERITED: {
      label: 'Inherited',
      cls: 'border-sky-200 bg-sky-50 text-sky-700',
    },
    NONE: {
      label: 'No Access',
      cls: 'border-slate-200 bg-slate-100 text-slate-500',
    },
  };
  const meta = map[source];

  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
        meta.cls
      )}
    >
      {meta.label}
    </span>
  );
}

export function CapabilityBadges({
  capabilities,
}: {
  capabilities: DrivePermissionCapabilities;
}) {
  const active = [
    capabilities.canView && 'VIEW',
    capabilities.canUpload && 'UPLOAD',
    capabilities.canEdit && 'EDIT',
    capabilities.canDownload && 'DOWNLOAD',
    capabilities.canDelete && 'DELETE',
    capabilities.canShare && 'SHARE',
  ].filter(Boolean) as string[];

  if (active.length === 0) {
    return (
      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400">
        No capabilities
      </span>
    );
  }

  return (
    <div className="flex flex-wrap gap-1">
      {active.map((cap) => (
        <span
          key={cap}
          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700"
        >
          {cap}
        </span>
      ))}
    </div>
  );
}
