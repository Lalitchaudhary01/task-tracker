'use client';

import React, { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportServiceOperationsCsvAction,
  getOperationsAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  OperationsAnalyticsDTO,
  OperationsTrendGranularity,
  Phase5ExportDataset,
} from '../../types';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

interface OperationsAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: OperationsAnalyticsDTO;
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

const BAR_COLORS: Record<string, string> = {
  emerald: 'bg-emerald-500',
  indigo: 'bg-indigo-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-400',
};

const PAGE_SIZE = 8;

export function OperationsAnalyticsClient({
  context,
  initialData,
}: OperationsAnalyticsClientProps) {
  const [data, setData] = useState<OperationsAnalyticsDTO>(initialData);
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
  const [granularity, setGranularity] = useState<OperationsTrendGranularity>(
    initialData.granularity
  );
  const [departmentId, setDepartmentId] = useState(
    initialData.appliedFilters.departmentId ?? ''
  );
  const [projectId, setProjectId] = useState(
    initialData.appliedFilters.projectId ?? ''
  );
  const [activityFilter, setActivityFilter] = useState<
    'ALL' | 'TASK' | 'MILESTONE' | 'CLIENT_DRIVE'
  >('ALL');
  const [activeTab, setActiveTab] = useState<
    'PROJECTS' | 'DEPARTMENTS' | 'WORKLOAD'
  >('PROJECTS');
  const [search, setSearch] = useState('');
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
    nextGranularity: OperationsTrendGranularity;
    nextDeptId: string;
    nextProjId: string;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getOperationsAnalyticsAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
          comparePreviousPeriod: params.nextCompare,
        },
        granularity: params.nextGranularity,
        ...(params.nextDeptId ? { departmentId: params.nextDeptId } : {}),
        ...(params.nextProjId ? { projectId: params.nextProjId } : {}),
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
        granularity,
        ...(departmentId ? { departmentId } : {}),
        ...(projectId ? { projectId } : {}),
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

  const filteredActivities = useMemo(() => {
    return data.recentActivities.filter(
      (a) => activityFilter === 'ALL' || a.source === activityFilter
    );
  }, [data.recentActivities, activityFilter]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.projectPerformance.filter(
      (p) =>
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q) ||
        p.departmentName.toLowerCase().includes(q)
    );
    return sortAsc ? [...list].reverse() : list;
  }, [data.projectPerformance, search, sortAsc]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.departments.filter(
      (d) => !q || d.departmentName.toLowerCase().includes(q)
    );
    return sortAsc ? [...list].reverse() : list;
  }, [data.departments, search, sortAsc]);

  const filteredWorkloads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.employeeWorkloads.filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        (e.employeeCode && e.employeeCode.toLowerCase().includes(q)) ||
        e.departmentName.toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q)
    );
    return sortAsc ? [...list].reverse() : list;
  }, [data.employeeWorkloads, search, sortAsc]);

  const activeTotal =
    activeTab === 'PROJECTS'
      ? filteredProjects.length
      : activeTab === 'DEPARTMENTS'
        ? filteredDepartments.length
        : filteredWorkloads.length;
  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  const maxTrendVal = Math.max(
    1,
    ...data.taskTrend.flatMap((t) => [t.createdCount, t.completedCount])
  );

  if (isPending) {
    return <ExecutiveDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Analytics"
        subtitle={`${context.workspaceName} · Task execution trends, capacity workload balance, bottlenecks & live operational feed`}
      />

      {/* Filter & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Operations date range"
              value={preset}
              onChange={(e) => {
                const next = e.target.value as AnalyticsDateRangePreset;
                setPreset(next);
                if (next !== 'CUSTOM') {
                  refreshData({
                    nextPreset: next,
                    nextCompare: comparePrev,
                    nextGranularity: granularity,
                    nextDeptId: departmentId,
                    nextProjId: projectId,
                  });
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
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
                    nextGranularity: granularity,
                    nextDeptId: departmentId,
                    nextProjId: projectId,
                  })
                }
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Apply
              </button>
            </div>
          )}

          <select
            aria-label="Task trend granularity"
            value={granularity}
            onChange={(e) => {
              const next = e.target.value as OperationsTrendGranularity;
              setGranularity(next);
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: next,
                nextDeptId: departmentId,
                nextProjId: projectId,
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
          >
            <option value="DAILY">Daily Trend</option>
            <option value="WEEKLY">Weekly Trend</option>
            <option value="MONTHLY">Monthly Trend</option>
          </select>

          <select
            aria-label="Filter by department"
            value={departmentId}
            onChange={(e) => {
              const next = e.target.value;
              setDepartmentId(next);
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: granularity,
                nextDeptId: next,
                nextProjId: projectId,
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
          >
            <option value="">All Departments</option>
            {data.filterOptions.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by project"
            value={projectId}
            onChange={(e) => {
              const next = e.target.value;
              setProjectId(next);
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: granularity,
                nextDeptId: departmentId,
                nextProjId: next,
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
          >
            <option value="">All Projects</option>
            {data.filterOptions.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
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
                  nextGranularity: granularity,
                  nextDeptId: departmentId,
                  nextProjId: projectId,
                });
              }}
              className="rounded border-slate-300 text-indigo-600"
            />
            Compare previous
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: granularity,
                nextDeptId: departmentId,
                nextProjId: projectId,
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
                onClick={() => handleExport('TASK_PERFORMANCE')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Task Performance CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('DEPARTMENT_OPERATIONS')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Departments CSV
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

      {/* 10 Operations KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {data.kpis.map((kpi) => (
          <Phase3KpiCard key={kpi.id} card={kpi} currency="INR" />
        ))}
      </div>

      {/* Distributions + Daily/Weekly/Monthly Trend */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Task Status & Priority Mix
            </h3>
            <p className="text-xs text-slate-500">
              Cohort task distribution and overdue concentration
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Status
            </p>
            {data.taskStatusDistribution.map((s) => (
              <div key={s.key}>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>{s.label}</span>
                  <span className="font-medium">
                    {s.count} ({s.percent.toFixed(1)}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full ${BAR_COLORS[s.tone] ?? 'bg-indigo-500'}`}
                    style={{ width: `${Math.min(100, s.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Priority
            </p>
            <div className="space-y-2">
              {data.taskPriorityDistribution.map((p) => (
                <div key={p.key} className="flex justify-between text-xs text-slate-700">
                  <span>{p.label}</span>
                  <span className="font-medium">
                    {p.count} ({p.percent.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </div>
          </div>

          {data.overdueBreakdown.byDepartment.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-rose-600">
                Overdue by Department
              </p>
              <div className="space-y-1.5">
                {data.overdueBreakdown.byDepartment.slice(0, 4).map((d) => (
                  <div
                    key={d.departmentId}
                    className="flex justify-between text-xs text-slate-700"
                  >
                    <span>{d.departmentName}</span>
                    <span className="font-medium text-rose-700">
                      {d.overdueCount} overdue ({d.percentOfOverdue.toFixed(0)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Task Created vs Completed ({granularity} Trend)
              </h3>
              <p className="text-xs text-slate-500">
                {data.dateRange.startDate} to {data.dateRange.endDate}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
                Created
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                Completed
              </span>
            </div>
          </div>

          {data.taskTrend.length === 0 ? (
            <EmptyState
              title="No trend buckets available"
              description="No task activity buckets matched this date range."
            />
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
              {data.taskTrend.slice(-12).map((pt) => (
                <div
                  key={pt.bucketKey}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5"
                >
                  <div className="truncate text-[11px] font-medium text-slate-600">
                    {pt.bucketLabel}
                  </div>
                  <div className="mt-2 flex h-20 items-end gap-1.5">
                    <div
                      title={`Created: ${pt.createdCount}`}
                      className="flex-1 rounded-t bg-indigo-500"
                      style={{
                        height: `${Math.max(4, (pt.createdCount / maxTrendVal) * 100)}%`,
                      }}
                    />
                    <div
                      title={`Completed: ${pt.completedCount}`}
                      className="flex-1 rounded-t bg-emerald-500"
                      style={{
                        height: `${Math.max(4, (pt.completedCount / maxTrendVal) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] font-medium text-slate-700">
                    <span>+{pt.createdCount}</span>
                    <span className="text-emerald-700">✓{pt.completedCount}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Explainable Bottlenecks + Live Operational Activity Timeline */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertOctagon className="h-4 w-4 text-rose-600" />
              Operational Bottlenecks ({data.bottlenecks.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              Explainable rule thresholds · Capacity-focused
            </span>
          </div>
          {data.bottlenecks.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No active operational bottlenecks exceeded configured thresholds.
            </p>
          ) : (
            <div className="mt-3 max-h-80 space-y-2.5 overflow-y-auto pr-1">
              {data.bottlenecks.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-lg border p-3 text-xs ${
                    b.severity === 'HIGH'
                      ? 'border-rose-200 bg-rose-50/50'
                      : b.severity === 'MEDIUM'
                        ? 'border-amber-200 bg-amber-50/50'
                        : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {b.entityName} — {b.title}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        b.severity === 'HIGH'
                          ? 'bg-rose-100 text-rose-700'
                          : b.severity === 'MEDIUM'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {b.severity}
                    </span>
                  </div>
                  <div className="mt-1 font-medium text-slate-700">
                    {b.metricSummary}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Rule: {b.thresholdRule}</span>
                    {b.href && (
                      <Link
                        href={b.href}
                        className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline"
                      >
                        Inspect <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Activity className="h-4 w-4 text-indigo-600" />
              Operational Activity Timeline ({filteredActivities.length})
            </h3>
            <div className="flex gap-1">
              {(
                [
                  ['ALL', 'All'],
                  ['TASK', 'Tasks'],
                  ['MILESTONE', 'Milestones'],
                  ['CLIENT_DRIVE', 'Client Files'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setActivityFilter(k)}
                  className={`rounded px-2 py-1 text-[11px] font-medium ${
                    activityFilter === k
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {filteredActivities.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No operational TaskHistory, Milestone, or Drive activities found in
              this window.
            </p>
          ) : (
            <div className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto pr-1">
              {filteredActivities.slice(0, 30).map((act) => (
                <div key={act.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {act.summary}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {act.source}
                    </span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-[11px] text-slate-500">
                    <span>
                      {act.entityLabel} · By {act.actorName}
                    </span>
                    <span>{act.dateIso}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabbed Operational Tables */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['PROJECTS', `Projects (${data.projectPerformance.length})`],
                ['DEPARTMENTS', `Departments (${data.departments.length})`],
                ['WORKLOAD', `Workload Distribution (${data.employeeWorkloads.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setActiveTab(k);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === k
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, code, or department..."
                className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setSortAsc((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Reverse
            </button>
          </div>
        </div>

        {activeTab === 'WORKLOAD' && (
          <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-800">
            Workload distribution supports fair capacity planning across teams.
            High pending task counts indicate allocation imbalance — never an
            employee appraisal label.
          </div>
        )}

        {activeTotal === 0 ? (
          <div className="py-8">
            <EmptyState
              title="No matching operational rows"
              description="Try clearing search text or switching department/project filters."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            {activeTab === 'PROJECTS' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Project</th>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Deadline</th>
                    <th className="py-2 pr-3 font-medium">Tasks</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 pr-3 font-medium">Pending</th>
                    <th className="py-2 pr-3 font-medium">Overdue</th>
                    <th className="py-2 pr-3 font-medium">Completion</th>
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
                          {p.departmentName}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.projectStatus}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.deadline}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {p.totalTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-emerald-700">
                          {p.completedTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-amber-700">
                          {p.pendingTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-rose-700">
                          {p.overdueTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {p.completionRatePercent !== null
                            ? `${p.completionRatePercent.toFixed(1)}%`
                            : 'Unavailable'}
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

            {activeTab === 'DEPARTMENTS' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Active Staff</th>
                    <th className="py-2 pr-3 font-medium">Total Tasks</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 pr-3 font-medium">Pending</th>
                    <th className="py-2 pr-3 font-medium">Overdue</th>
                    <th className="py-2 pr-3 font-medium">Completion Rate</th>
                    <th className="py-2 text-right font-medium">
                      Avg Tasks / Staff
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDepartments
                    .slice(startIdx, startIdx + PAGE_SIZE)
                    .map((d) => (
                      <tr
                        key={d.departmentId}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {d.departmentName}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {d.activeEmployees}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {d.totalTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-emerald-700">
                          {d.completedTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-amber-700">
                          {d.pendingTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-rose-700">
                          {d.overdueTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {d.completionRatePercent !== null
                            ? `${d.completionRatePercent.toFixed(1)}%`
                            : 'Unavailable'}
                        </td>
                        <td className="py-2.5 text-right text-slate-700">
                          {d.avgTasksPerActiveEmployee !== null
                            ? d.avgTasksPerActiveEmployee.toFixed(1)
                            : 'Unavailable'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {activeTab === 'WORKLOAD' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Staff Member</th>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Assigned</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 pr-3 font-medium">Pending</th>
                    <th className="py-2 pr-3 font-medium">Overdue</th>
                    <th className="py-2 pr-3 font-medium">Team Share</th>
                    <th className="py-2 pr-3 font-medium">Avg Days</th>
                    <th className="py-2 text-right font-medium">
                      Capacity Posture
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredWorkloads
                    .slice(startIdx, startIdx + PAGE_SIZE)
                    .map((e) => (
                      <tr key={e.employeeId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">
                            {e.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {e.employeeCode ?? '—'} · {e.roleTitle}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {e.departmentName}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {e.assignedTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-emerald-700">
                          {e.completedTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-amber-700">
                          {e.pendingTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-rose-700">
                          {e.overdueTasks}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {e.shareOfWorkspaceTasksPercent.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {e.avgCompletionDays !== null
                            ? `${e.avgCompletionDays.toFixed(1)}d`
                            : 'Unavailable'}
                        </td>
                        <td className="py-2.5 text-right">
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              e.isHighWorkload
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {e.isHighWorkload ? 'Elevated Load' : 'Balanced'}
                          </span>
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
