'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CloudOff, Cloud, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import { DRIVE_MANAGEMENT_ROUTES } from '../constants';
import type { DriveIntegrationStatusDTO } from '../types';

interface DriveSectionHeaderProps {
  title: string;
  subtitle: string;
  integration?: DriveIntegrationStatusDTO;
  onRefresh?: () => void;
  refreshing?: boolean;
  actions?: React.ReactNode;
}

export function DriveSectionHeader({
  title,
  subtitle,
  integration,
  onRefresh,
  refreshing = false,
  actions,
}: DriveSectionHeaderProps) {
  const pathname = usePathname();

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        subtitle={subtitle}
        badge={
          integration ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                integration.connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              )}
            >
              {integration.connected ? (
                <Cloud className="h-3 w-3" />
              ) : (
                <CloudOff className="h-3 w-3" />
              )}
              {integration.connected ? integration.providerLabel : 'Google Drive: Not Connected'}
            </span>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                Refresh
              </button>
            )}
            {actions}
          </div>
        }
      />

      {/* Horizontal Drive Management Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {DRIVE_MANAGEMENT_ROUTES.map((route) => {
          const active =
            route.href === '/admin/drive-management'
              ? pathname === route.href
              : pathname === route.href || pathname.startsWith(`${route.href}/`);
          return (
            <Link
              key={route.key}
              href={route.href}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'border-[#635BDB]/30 bg-indigo-50 text-[#5249C9]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <span>{route.label}</span>
              {!route.implementedInPhase1 && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                  P{route.phase}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
