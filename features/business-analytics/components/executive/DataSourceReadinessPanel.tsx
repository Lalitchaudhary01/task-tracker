'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Database, Search } from 'lucide-react';
import type {
  AnalyticsDataSourceStatus,
  AnalyticsOverviewFoundationDTO,
} from '../../types';
import { getDataSourceStatusBadgeMeta } from '../../utils';

interface DataSourceReadinessPanelProps {
  readiness: AnalyticsOverviewFoundationDTO;
}

export function DataSourceReadinessPanel({
  readiness,
}: DataSourceReadinessPanelProps) {
  const [statusFilter, setStatusFilter] = useState<
    AnalyticsDataSourceStatus | 'ALL'
  >('ALL');
  const [search, setSearch] = useState('');

  const filteredSources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return readiness.sources.filter((src) => {
      if (statusFilter !== 'ALL' && src.status !== statusFilter) return false;
      if (!q) return true;
      return (
        src.label.toLowerCase().includes(q) ||
        src.domain.toLowerCase().includes(q) ||
        src.prismaModels.some((m) => m.toLowerCase().includes(q)) ||
        src.missingOrExternal.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [readiness.sources, search, statusFilter]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[#5249C9]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Data Source & Module Readiness Matrix
            </h2>
            <p className="text-xs text-slate-500">
              Unimplemented sources (CRM, Marketing, Telecaller, Government
              Schemes, Partners) are flagged explicitly and never reported as 0.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter domain or model..."
              className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 outline-none focus:border-[#635BDB]"
            />
          </div>
          <select
            aria-label="Filter readiness status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as AnalyticsDataSourceStatus | 'ALL')
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-[#635BDB]"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="PARTIALLY_AVAILABLE">Partially Available</option>
            <option value="NOT_IMPLEMENTED">Not Implemented</option>
          </select>
        </div>
      </div>

      {/* Status Summary Pills */}
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
          Available: {readiness.readiness.statusCounts.AVAILABLE}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
          Partially Available:{' '}
          {readiness.readiness.statusCounts.PARTIALLY_AVAILABLE}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-medium text-slate-700">
          Not Implemented: {readiness.readiness.statusCounts.NOT_IMPLEMENTED}
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="pb-2.5 pr-4">Domain</th>
              <th className="pb-2.5 pr-4">Readiness</th>
              <th className="pb-2.5 pr-4">Prisma Sources</th>
              <th className="pb-2.5">Gaps & External Dependencies</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredSources.map((src) => {
              const badge = getDataSourceStatusBadgeMeta(src.status);
              return (
                <tr key={src.domain} className="align-top">
                  <td className="py-3 pr-4 font-medium text-slate-900">
                    <div>{src.label}</div>
                    {typeof src.liveRecordCount === 'number' && (
                      <div className="mt-0.5 text-[11px] font-normal text-slate-500 tabular-nums">
                        Workspace records: {src.liveRecordCount}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-slate-600">
                    {src.prismaModels.length > 0
                      ? src.prismaModels.join(', ')
                      : 'No models implemented yet'}
                  </td>
                  <td className="py-3 text-slate-600">
                    {src.missingOrExternal.length > 0 ? (
                      <ul className="list-disc space-y-0.5 pl-4">
                        {src.missingOrExternal.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Live data active
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
