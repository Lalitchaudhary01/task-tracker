'use client';

import React, { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Clock,
  Download,
  Info,
  RefreshCw,
  Search,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportServiceOperationsCsvAction,
  getServiceAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  Phase5ExportDataset,
  ServiceAnalyticsDTO,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

interface ServiceAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: ServiceAnalyticsDTO;
}

const PRESET_OPTIONS: Array<{ value: AnalyticsDateRangePreset; label: string }> = [
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'THIS_QUARTER', label: 'This quarter' },
  { value: 'THIS_FY', label: 'This financial year (Apr–Mar)' },
  { value: 'CUSTOM', label: 'Custom date range' },
];

const PAGE_SIZE = 8;

const STATUS_BAR_COLOR: Record<string, string> = {
  emerald: 'bg-emerald-500',
  indigo: 'bg-indigo-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-400',
};

export function ServiceAnalyticsClient({
  context,
  initialData,
}: ServiceAnalyticsClientProps) {
  const [data, setData] = useState<ServiceAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [comparePrev, setComparePrev] = useState(
    initialData.dateRange.comparePreviousPeriod
  );
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [activeTab, setActiveTab] = useState<
    'PROJECTS' | 'MILESTONES' | 'CLIENTS'
  >('PROJECTS');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
    nextCompare: boolean;
    nextClientId: string;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getServiceAnalyticsAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
          comparePreviousPeriod: params.nextCompare,
        },
        ...(params.nextClientId ? { clientId: params.nextClientId } : {}),
      });
      if (res.success) {
        setData(res.data);
        setCustomStart(res.data.dateRange.startDate);
        setCustomEnd(res.data.dateRange.endDate);
        setPage(1);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExport = async (dataset: Phase5ExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportServiceOperationsCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
          comparePreviousPeriod: comparePrev,
        },
        ...(clientIdFilter ? { clientId: clientIdFilter } : {}),
      });
      if (res.success) {
        triggerBrowserCsvDownload(res.data.csvContent, res.data.fileName);
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setExporting(false);
    }
  };

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.projects.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.projectName.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q) ||
        p.departmentName.toLowerCase().includes(q) ||
        (p.clientName && p.clientName.toLowerCase().includes(q))
      );
    });
    return sortAsc ? [...list].reverse() : list;
  }, [data.projects, search, statusFilter, sortAsc]);

  const filteredMilestones = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.milestones.filter((m) => {
      if (statusFilter === 'OVERDUE' && !m.isOverdue) return false;
      if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'OVERDUE' &&
        m.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.milestoneReference.toLowerCase().includes(q) ||
        m.projectName.toLowerCase().includes(q) ||
        (m.clientName && m.clientName.toLowerCase().includes(q))
      );
    });
    return sortAsc ? [...list].reverse() : list;
  }, [data.milestones, search, statusFilter, sortAsc]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.clients.filter(
      (c) =>
        !q ||
        c.clientName.toLowerCase().includes(q) ||
        c.clientCode.toLowerCase().includes(q)
    );
    return sortAsc ? [...list].reverse() : list;
  }, [data.clients, search, sortAsc]);

  const activeTotal =
    activeTab === 'PROJECTS'
      ? filteredProjects.length
      : activeTab === 'MILESTONES'
        ? filteredMilestones.length
        : filteredClients.length;
  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  const maxTrendVal = Math.max(
    1,
    ...data.monthlyTrend.flatMap((t) => [
      t.projectsCreated,
      t.milestonesPlannedDue,
      t.milestonesCompleted,
    ])
  );

  if (isPending) {
    return <ExecutiveDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Delivery Analytics"
        subtitle={`${context.workspaceName} · Project execution, milestone release progress & client delivery overview`}
      />

      {/* Filter & Export Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Service analytics date range"
              value={preset}
              onChange={(e) => {
                const next = e.target.value as AnalyticsDateRangePreset;
                setPreset(next);
                if (next !== 'CUSTOM') {
                  refreshData({
                    nextPreset: next,
                    nextCompare: comparePrev,
                    nextClientId: clientIdFilter,
                  });
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {PRESET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {preset === 'CUSTOM' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
              />
              <button
                type="button"
                onClick={() =>
                  refreshData({
                    nextPreset: 'CUSTOM',
                    nextStart: customStart,
                    nextEnd: customEnd,
                    nextCompare: comparePrev,
                    nextClientId: clientIdFilter,
                  })
                }
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Apply
              </button>
            </div>
          )}

          <select
            aria-label="Filter by client"
            value={clientIdFilter}
            onChange={(e) => {
              const nextClient = e.target.value;
              setClientIdFilter(nextClient);
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextClientId: nextClient,
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700"
          >
            <option value="">All Clients</option>
            {initialData.clients.map((c) => (
              <option key={c.clientId} value={c.clientId}>
                {c.clientName} ({c.clientCode})
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={comparePrev}
              onChange={(e) => {
                const next = e.target.checked;
                setComparePrev(next);
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextCompare: next,
                  nextClientId: clientIdFilter,
                });
              }}
              className="rounded border-slate-300 text-indigo-600"
            />
            Compare previous period
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            Updated {new Date(data.generatedAt).toLocaleTimeString('en-IN')}
          </span>
          <button
            type="button"
            onClick={() =>
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextClientId: clientIdFilter,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          {data.canExportReports && (
            <>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('PROJECT_DELIVERY')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Projects CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('MILESTONE_REPORT')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Milestones CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('CLIENT_SERVICE')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Client Service CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('OVERDUE_WORK')}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Overdue Work CSV
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* 10 Service Delivery KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {data.kpis.map((kpi) => (
          <Phase3KpiCard key={kpi.id} card={kpi} currency={data.currency} />
        ))}
      </div>

      {/* Charts: Status Distributions & Monthly Delivery Trend */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">
            Project & Milestone Status Mix
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Active portfolio breakdown across projects and deliverable gates
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Projects ({data.projects.length})
              </p>
              <div className="space-y-2">
                {data.projectStatusDistribution.map((item) => (
                  <div key={item.key}>
                    <div className="flex justify-between text-xs text-slate-700">
                      <span>{item.label}</span>
                      <span className="font-medium">
                        {item.count} ({item.percent.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full ${STATUS_BAR_COLOR[item.tone] ?? 'bg-indigo-500'}`}
                        style={{ width: `${Math.min(100, item.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Milestones ({data.milestones.filter((m) => m.status !== 'CANCELLED').length})
              </p>
              <div className="space-y-2">
                {data.milestoneStatusDistribution.map((item) => (
                  <div key={item.key}>
                    <div className="flex justify-between text-xs text-slate-700">
                      <span>{item.label}</span>
                      <span className="font-medium">
                        {item.count} ({item.percent.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full ${STATUS_BAR_COLOR[item.tone] ?? 'bg-indigo-500'}`}
                        style={{ width: `${Math.min(100, item.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Project Creation & Milestone Completion Trend
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {data.dateRange.startDate} to {data.dateRange.endDate}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
                Projects Created
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                Milestones Planned
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                Milestones Completed
              </span>
            </div>
          </div>

          {data.monthlyTrend.length === 0 ? (
            <EmptyState
              title="No delivery trend points"
              description="No monthly intervals found inside selected date window."
            />
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {data.monthlyTrend.map((pt) => (
                <div
                  key={pt.monthKey}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="text-xs font-medium text-slate-600">
                    {pt.monthLabel}
                  </div>
                  <div className="mt-3 flex h-24 items-end gap-1.5">
                    <div
                      title={`Projects created: ${pt.projectsCreated}`}
                      className="flex-1 rounded-t bg-indigo-500"
                      style={{
                        height: `${Math.max(4, (pt.projectsCreated / maxTrendVal) * 100)}%`,
                      }}
                    />
                    <div
                      title={`Milestones planned due: ${pt.milestonesPlannedDue}`}
                      className="flex-1 rounded-t bg-amber-400"
                      style={{
                        height: `${Math.max(4, (pt.milestonesPlannedDue / maxTrendVal) * 100)}%`,
                      }}
                    />
                    <div
                      title={`Milestones completed: ${pt.milestonesCompleted}`}
                      className="flex-1 rounded-t bg-emerald-500"
                      style={{
                        height: `${Math.max(4, (pt.milestonesCompleted / maxTrendVal) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] font-medium text-slate-700">
                    <span>P:{pt.projectsCreated}</span>
                    <span>D:{pt.milestonesPlannedDue}</span>
                    <span className="text-emerald-700">
                      C:{pt.milestonesCompleted}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delayed Projects & Upcoming / Overdue Milestones */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Delayed Projects ({data.delayedProjects.length})
            </h3>
            <span className="text-xs text-slate-500">
              Deadline overrun or overdue milestone
            </span>
          </div>
          {data.delayedProjects.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No projects currently flagged delayed inside this scope.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {data.delayedProjects.slice(0, 6).map((p) => (
                <div
                  key={p.projectId}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {p.projectCode} · {p.projectName}
                    </div>
                    <div className="text-slate-500">
                      {p.departmentName}
                      {p.clientName ? ` · ${p.clientName}` : ''} · Due{' '}
                      {p.deadline}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                      {p.delayReason}
                    </span>
                    {p.drilldownHref && (
                      <Link
                        href={p.drilldownHref}
                        className="text-indigo-600 hover:underline"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-amber-600" />
              Upcoming & Overdue Milestones ({data.upcomingMilestones.length})
            </h3>
            <span className="text-xs text-slate-500">
              Overdue or due within 14 days
            </span>
          </div>
          {data.upcomingMilestones.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No milestones overdue or due within the next 14 days.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {data.upcomingMilestones.slice(0, 6).map((m) => (
                <div
                  key={m.milestoneId}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {m.milestoneReference} · {m.name}
                    </div>
                    <div className="text-slate-500">
                      {m.projectName}
                      {m.clientName ? ` · ${m.clientName}` : ''} · Planned{' '}
                      {m.plannedCompletionDate ?? 'Unscheduled'}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      m.isOverdue
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {m.isOverdue
                      ? `${m.delayDays ?? 0}d overdue`
                      : m.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Service Delivery Limitations (No ServiceCase / SLA model) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-amber-950">
              Service Case, SLA & CSAT Limitations (Not Implemented)
            </h3>
            <p className="mt-0.5 text-xs text-amber-800">
              ArthoVista currently tracks project milestones and release clearance
              (`ProjectMilestone`), but does not yet implement ServiceCase, SLA
              policy clocks, or CSAT modules. No synthetic SLA percentages or case
              volumes are reported below:
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.unavailableCapabilities.map((item) => (
                <div
                  key={item.capability}
                  className="rounded-lg border border-amber-200 bg-white p-3"
                >
                  <div className="text-xs font-semibold text-slate-900">
                    {item.capability}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-amber-700">
                    {item.reason}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Missing: {item.missingSource}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Searchable, Filterable & Paginated Tables */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['PROJECTS', `Project Delivery (${data.projects.length})`],
                ['MILESTONES', `Milestones (${data.milestones.length})`],
                ['CLIENTS', `Client Service (${data.clients.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  setStatusFilter('ALL');
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search project, milestone, or client..."
                className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {activeTab !== 'CLIENTS' && (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                {activeTab === 'PROJECTS' ? (
                  <>
                    <option value="Active">Active</option>
                    <option value="Planning">Planning</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </>
                ) : (
                  <>
                    <option value="OVERDUE">Overdue Only</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="PAYMENT_PENDING">Payment Pending</option>
                    <option value="NOT_STARTED">Not Started</option>
                    <option value="ON_HOLD">On Hold</option>
                  </>
                )}
              </select>
            )}

            <button
              type="button"
              onClick={() => setSortAsc((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Reverse Order
            </button>
          </div>
        </div>

        {activeTotal === 0 ? (
          <div className="py-8">
            <EmptyState
              title="No matching service records"
              description="Adjust your search query, status filter, or client selection."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            {activeTab === 'PROJECTS' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Project</th>
                    <th className="py-2 pr-3 font-medium">Client</th>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Deadline</th>
                    <th className="py-2 pr-3 font-medium">Milestones</th>
                    <th className="py-2 pr-3 font-medium">Tasks</th>
                    <th className="py-2 pr-3 font-medium">Latest Activity</th>
                    <th className="py-2 text-right font-medium">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProjects
                    .slice(startIdx, startIdx + PAGE_SIZE)
                    .map((p) => (
                      <tr key={p.projectId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">
                            {p.projectName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.projectCode}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.clientName ?? '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.departmentName}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {p.status}
                          </span>
                          {p.isDelayed && (
                            <span className="ml-1 rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                              Delayed {p.delayDays ?? ''}d
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.deadline}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.completedMilestones}/{p.totalMilestones}
                          {p.milestoneProgressPercent !== null
                            ? ` (${p.milestoneProgressPercent.toFixed(0)}%)`
                            : ''}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.completedTasks}/{p.totalTasks}
                          {p.overdueTasks > 0 && (
                            <span className="ml-1 text-rose-600">
                              ({p.overdueTasks} overdue)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {p.latestActivityIso ?? '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          {p.drilldownHref ? (
                            <Link
                              href={p.drilldownHref}
                              className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline"
                            >
                              Open <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          ) : (
                            <span className="text-slate-400">Restricted</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {activeTab === 'MILESTONES' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Milestone</th>
                    <th className="py-2 pr-3 font-medium">Project</th>
                    <th className="py-2 pr-3 font-medium">Client</th>
                    <th className="py-2 pr-3 font-medium">Due Date</th>
                    <th className="py-2 pr-3 font-medium">Completion</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Delay</th>
                    <th className="py-2 pr-3 font-medium">Installment</th>
                    <th className="py-2 text-right font-medium">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMilestones
                    .slice(startIdx, startIdx + PAGE_SIZE)
                    .map((m) => (
                      <tr key={m.milestoneId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">
                            {m.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {m.milestoneReference}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {m.projectName}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {m.clientName ?? '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {m.plannedCompletionDate ?? 'Unscheduled'}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {m.completedDateIso ?? '—'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {m.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          {m.delayDays ? (
                            <span className="font-medium text-rose-700">
                              +{m.delayDays}d
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {data.hasFinancePortalAccess
                            ? m.associatedInstallmentRef ?? 'None'
                            : m.associatedInstallmentCount > 0
                              ? `${m.associatedInstallmentCount} linked (Finance restricted)`
                              : 'None'}
                        </td>
                        <td className="py-2.5 text-right">
                          {m.drilldownHref ? (
                            <Link
                              href={m.drilldownHref}
                              className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline"
                            >
                              Open <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          ) : (
                            <span className="text-slate-400">Restricted</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {activeTab === 'CLIENTS' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Client</th>
                    <th className="py-2 pr-3 font-medium">Active Projects</th>
                    <th className="py-2 pr-3 font-medium">Completed Projects</th>
                    <th className="py-2 pr-3 font-medium">Total Milestones</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 pr-3 font-medium">Pending</th>
                    {data.hasFinancePortalAccess && (
                      <th className="py-2 pr-3 font-medium">Outstanding</th>
                    )}
                    <th className="py-2 pr-3 font-medium">Latest Activity</th>
                    <th className="py-2 text-right font-medium">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClients
                    .slice(startIdx, startIdx + PAGE_SIZE)
                    .map((c) => (
                      <tr key={c.clientId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">
                            {c.clientName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.clientCode}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {c.activeProjects}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {c.completedProjects}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {c.totalMilestones}
                        </td>
                        <td className="py-2.5 pr-3 text-emerald-700">
                          {c.completedMilestones}
                        </td>
                        <td className="py-2.5 pr-3 text-amber-700">
                          {c.pendingMilestones}
                        </td>
                        {data.hasFinancePortalAccess && (
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            {c.outstandingPaise !== null
                              ? formatInrCurrencyPaise(
                                  c.outstandingPaise,
                                  data.currency
                                )
                              : '—'}
                          </td>
                        )}
                        <td className="py-2.5 pr-3 text-slate-600">
                          {c.latestProjectActivityIso ?? '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          {c.drilldownHref ? (
                            <Link
                              href={c.drilldownHref}
                              className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline"
                            >
                              Open <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          ) : (
                            <span className="text-slate-400">Restricted</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                Showing {startIdx + 1}–
                {Math.min(startIdx + PAGE_SIZE, activeTotal)} of {activeTotal}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
