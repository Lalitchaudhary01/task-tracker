import Link from 'next/link';
import { CalendarClock, Database, Layers } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import type { AnalyticsDataSourceDefinition, AnalyticsRouteItem } from '../types';
import { getDataSourceStatusBadgeMeta } from '../utils';

interface AnalyticsSectionPlaceholderProps {
  route: AnalyticsRouteItem;
  mappedSources?: AnalyticsDataSourceDefinition[];
  fiscalNote?: string;
}

export function AnalyticsSectionPlaceholder({
  route,
  mappedSources = [],
  fiscalNote = 'Phase 1 Foundation Shell — Reporting & Chart Visualizations Deferred',
}: AnalyticsSectionPlaceholderProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={route.label}
        subtitle={route.description}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <Layers className="h-3 w-3" />
            Phase 1 Foundation
          </span>
        }
        actions={
          <Link
            href="/analytics"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Back to Analytics Overview
          </Link>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#5249C9]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Analytics module will be available in a future development phase.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {fiscalNote}. Route protection, workspace scoping, audit logging,
                and permission enforcement (<code>{route.requiredPermission}</code>)
                are active for this section.
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600">
            Permission: {route.requiredPermission}
          </span>
        </div>
      </div>

      {mappedSources.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <Database className="h-4 w-4 text-[#5249C9]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Underlying Data Source Readiness
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {mappedSources.map((source) => {
              const badge = getDataSourceStatusBadgeMeta(source.status);
              return (
                <div
                  key={source.domain}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      {source.label}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {source.prismaModels.length > 0 ? (
                    <p className="mt-2 text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Models:</span>{' '}
                      {source.prismaModels.join(', ')}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      No dedicated Prisma schema models exist yet for this domain.
                    </p>
                  )}

                  {source.missingOrExternal.length > 0 && (
                    <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs text-slate-600">
                      {source.missingOrExternal.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
