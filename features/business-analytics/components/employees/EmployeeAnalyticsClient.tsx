'use client';

import React, { useMemo, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowUpDown,
  ArrowUpRight,
  Building2,
  Calendar,
  Download,
  Info,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportSalesEmployeeCsvAction,
  getEmployeeAnalyticsAction,
  getEmployeeDetailAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  EmployeeAnalyticsDTO,
  EmployeeDetailAnalyticsDTO,
  Phase4ExportDataset,
} from '../../types';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

const EmployeeDetailDrawer = dynamic(
  () => import('./EmployeeDetailDrawer').then((m) => m.EmployeeDetailDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface EmployeeAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: EmployeeAnalyticsDTO;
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

const PAGE_SIZE = 10;

export function EmployeeAnalyticsClient({
  context,
  initialData,
}: EmployeeAnalyticsClientProps) {
  const [data, setData] = useState<EmployeeAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [departmentId, setDepartmentId] = useState<string>(
    initialData.appliedFilters.departmentId ?? ''
  );
  const [teamId, setTeamId] = useState<string>(
    initialData.appliedFilters.teamId ?? ''
  );

  const [activeTab, setActiveTab] = useState<'EMPLOYEES' | 'DEPARTMENTS'>(
    'EMPLOYEES'
  );
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<
    'COMPLETED' | 'ASSIGNED' | 'OVERDUE' | 'COMPLETION_RATE' | 'INDICATOR'
  >('COMPLETED');
  const [page, setPage] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] =
    useState<EmployeeDetailAnalyticsDTO | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
    nextDeptId?: string;
    nextTeamId?: string;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getEmployeeAnalyticsAction({
        workspaceId: context.workspaceId,
        departmentId: params.nextDeptId || undefined,
        teamId: params.nextTeamId || undefined,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
        },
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

  const handleOpenEmployeeDetail = async (employeeId: string) => {
    setDrawerOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setDetailData(null);
    try {
      const res = await getEmployeeDetailAnalyticsAction({
        workspaceId: context.workspaceId,
        employeeId,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
        },
      });
      if (res.success) {
        setDetailData(res.data);
      } else {
        setDetailError(res.error);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExport = async (dataset: Phase4ExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportSalesEmployeeCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        departmentId: departmentId || undefined,
        teamId: teamId || undefined,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
        },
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

  const availableTeams = useMemo(() => {
    return data.filterOptions.teams.filter(
      (t) => !departmentId || t.departmentId === departmentId
    );
  }, [data.filterOptions.teams, departmentId]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.employees.filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        (e.employeeCode?.toLowerCase().includes(q) ?? false) ||
        e.departmentName.toLowerCase().includes(q) ||
        (e.teamName?.toLowerCase().includes(q) ?? false)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'ASSIGNED') return b.assignedTasks - a.assignedTasks;
      if (sortBy === 'OVERDUE') return b.overdueTasks - a.overdueTasks;
      if (sortBy === 'COMPLETION_RATE') {
        return (b.completionRatePercent ?? -1) - (a.completionRatePercent ?? -1);
      }
      if (sortBy === 'INDICATOR') {
        return (
          (b.taskProductivityIndicator ?? -1) -
          (a.taskProductivityIndicator ?? -1)
        );
      }
      return b.completedTasks - a.completedTasks;
    });
  }, [data.employees, search, sortBy]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.departments.filter(
      (d) => !q || d.departmentName.toLowerCase().includes(q)
    );
  }, [data.departments, search]);

  const activeRowsCount =
    activeTab === 'EMPLOYEES'
      ? filteredEmployees.length
      : filteredDepartments.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Performance Analytics"
        subtitle={`Non-confidential headcount, department workload, and task productivity across ${context.workspaceName}.`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <Users className="h-3 w-3" />
            Task & Workforce MIS
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.canExportReports && (
              <>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('EMPLOYEE_PRODUCTIVITY')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Employees CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || isPending}
                  onClick={() => handleExport('DEPARTMENT_PERFORMANCE')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Departments CSV
                </button>
              </>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextDeptId: departmentId,
                  nextTeamId: teamId,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        }
      />

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-[#5249C9]" />
              <select
                aria-label="Employee analytics date range"
                value={preset}
                disabled={isPending}
                onChange={(e) => {
                  const next = e.target.value as AnalyticsDateRangePreset;
                  setPreset(next);
                  if (next !== 'CUSTOM') {
                    refreshData({
                      nextPreset: next,
                      nextDeptId: departmentId,
                      nextTeamId: teamId,
                    });
                  }
                }}
                className="bg-transparent font-medium text-slate-800 outline-none"
              >
                {PRESET_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            {preset === 'CUSTOM' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    refreshData({
                      nextPreset: 'CUSTOM',
                      nextStart: customStart,
                      nextEnd: customEnd,
                      nextDeptId: departmentId,
                      nextTeamId: teamId,
                    })
                  }
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white"
                >
                  Apply
                </button>
              </div>
            )}

            <select
              aria-label="Filter by department"
              value={departmentId}
              disabled={isPending}
              onChange={(e) => {
                const nextDept = e.target.value;
                setDepartmentId(nextDept);
                setTeamId('');
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextDeptId: nextDept,
                  nextTeamId: '',
                });
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none"
            >
              <option value="">All Departments</option>
              {data.filterOptions.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by team"
              value={teamId}
              disabled={isPending || availableTeams.length === 0}
              onChange={(e) => {
                const nextTeam = e.target.value;
                setTeamId(nextTeam);
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextDeptId: departmentId,
                  nextTeamId: nextTeam,
                });
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none disabled:opacity-60"
            >
              <option value="">All Teams</option>
              {availableTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Cohort Window: {data.dateRange.startDate} → {data.dateRange.endDate}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {isPending ? (
        <ExecutiveDashboardSkeleton />
      ) : (
        <>
          {/* 8 Productivity KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.kpis.map((card) => (
              <Phase3KpiCard
                key={card.id}
                card={card}
                currency="INR"
              />
            ))}
          </div>

          {/* Workforce Distribution + Team Headcount */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#5249C9]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Department Headcount
                </h2>
              </div>
              <div className="mt-4 space-y-2.5">
                {data.overview.departmentHeadcount.map((d) => (
                  <div key={d.departmentId}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {d.departmentName}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {d.activeCount} ({d.percent.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#635BDB]"
                        style={{ width: `${Math.min(100, d.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Team-Wise Headcount & Completion
              </h2>
              {data.overview.teamHeadcount.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No active teams configured in this workspace.
                </p>
              ) : (
                <div className="mt-4 space-y-2 text-xs">
                  {data.overview.teamHeadcount.slice(0, 7).map((t) => (
                    <div
                      key={t.teamId}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2"
                    >
                      <div>
                        <span className="font-medium text-slate-900">
                          {t.teamName}
                        </span>
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          {t.departmentName}
                        </span>
                      </div>
                      <span className="font-medium text-slate-700 tabular-nums">
                        {t.activeMembers} staff • {t.completedTasks}/
                        {t.assignedTasks} tasks
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Workforce Status & Scoring Transparency
                </h2>
                <div className="mt-3 space-y-2 text-xs">
                  {data.overview.statusDistribution.map((s) => (
                    <div
                      key={s.key}
                      className="flex items-center justify-between"
                    >
                      <span className="text-slate-600">{s.label}</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {s.count} ({s.percent.toFixed(1)}%)
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-slate-600">
                    <span>New Additions in Period</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {data.overview.newEmployeesInPeriod}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 text-[11px] leading-relaxed text-slate-700">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5249C9]" />
                <span>{data.scoringMethodologyNote}</span>
              </div>
            </div>
          </div>

          {/* Employee & Department Performance Tables */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('EMPLOYEES');
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    activeTab === 'EMPLOYEES'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Employee Performance ({data.employees.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('DEPARTMENTS');
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    activeTab === 'DEPARTMENTS'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Department Performance ({data.departments.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search employee or dept..."
                    className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#635BDB]"
                  />
                </div>
                {activeTab === 'EMPLOYEES' && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                    <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                    <select
                      aria-label="Sort employee performance"
                      value={sortBy}
                      onChange={(e) =>
                        setSortBy(
                          e.target.value as
                            | 'COMPLETED'
                            | 'ASSIGNED'
                            | 'OVERDUE'
                            | 'COMPLETION_RATE'
                            | 'INDICATOR'
                        )
                      }
                      className="bg-transparent text-slate-700 outline-none"
                    >
                      <option value="COMPLETED">Sort: Completed</option>
                      <option value="ASSIGNED">Sort: Assigned</option>
                      <option value="OVERDUE">Sort: Overdue</option>
                      <option value="COMPLETION_RATE">
                        Sort: Completion Rate
                      </option>
                      <option value="INDICATOR">Sort: Task Indicator</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {activeTab === 'EMPLOYEES' ? (
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Employee</th>
                      <th className="pb-2.5 pr-4">Department / Team</th>
                      <th className="pb-2.5 pr-4">Assigned</th>
                      <th className="pb-2.5 pr-4">Completed</th>
                      <th className="pb-2.5 pr-4">Pending</th>
                      <th className="pb-2.5 pr-4">Overdue</th>
                      <th className="pb-2.5 pr-4">Completion %</th>
                      <th className="pb-2.5 pr-4">Indicator</th>
                      <th className="pb-2.5 pr-4">Last Activity</th>
                      <th className="pb-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.employeeId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            <div>{row.name}</div>
                            <div className="text-[11px] font-normal text-slate-500">
                              {row.roleTitle}
                              {row.employeeCode ? ` • ${row.employeeCode}` : ''}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            <div>{row.departmentName}</div>
                            {row.teamName && (
                              <div className="text-[11px] text-slate-400">
                                {row.teamName}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.assignedTasks}
                          </td>
                          <td className="py-3 pr-4 font-medium text-emerald-700 tabular-nums">
                            {row.completedTasks}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.pendingTasks}
                          </td>
                          <td className="py-3 pr-4 font-medium text-rose-700 tabular-nums">
                            {row.overdueTasks}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.completionRatePercent !== null
                              ? `${row.completionRatePercent.toFixed(1)}%`
                              : 'Unavailable'}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.taskProductivityIndicator !== null ? (
                              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#5249C9]">
                                {row.taskProductivityIndicator}/100
                              </span>
                            ) : (
                              <span className="text-slate-400">No tasks</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-slate-500 tabular-nums">
                            {row.lastTaskActivityIso ?? '—'}
                          </td>
                          <td className="py-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenEmployeeDetail(row.employeeId)
                              }
                              className="font-medium text-[#5249C9] hover:underline"
                            >
                              Inspect
                            </button>
                            {row.hrProfileHref && (
                              <Link
                                href={row.hrProfileHref}
                                className="inline-flex items-center gap-0.5 text-slate-500 hover:text-slate-900"
                                title="Open HR Employee Directory"
                              >
                                HR
                                <ArrowUpRight className="h-3 w-3" />
                              </Link>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 pr-4">Department</th>
                      <th className="pb-2.5 pr-4">Active Staff</th>
                      <th className="pb-2.5 pr-4">Total Tasks</th>
                      <th className="pb-2.5 pr-4">Completed</th>
                      <th className="pb-2.5 pr-4">Pending</th>
                      <th className="pb-2.5 pr-4">Overdue</th>
                      <th className="pb-2.5 pr-4">Completion %</th>
                      <th className="pb-2.5">Workload / Staff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDepartments
                      .slice(startIdx, startIdx + PAGE_SIZE)
                      .map((row) => (
                        <tr key={row.departmentId}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.departmentName}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.activeEmployees}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.totalTasks}
                          </td>
                          <td className="py-3 pr-4 font-medium text-emerald-700 tabular-nums">
                            {row.completedTasks}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.pendingTasks}
                          </td>
                          <td className="py-3 pr-4 text-rose-700 tabular-nums">
                            {row.overdueTasks}
                          </td>
                          <td className="py-3 pr-4 tabular-nums">
                            {row.completionRatePercent !== null
                              ? `${row.completionRatePercent.toFixed(1)}%`
                              : 'Unavailable'}
                          </td>
                          <td className="py-3 tabular-nums">
                            {row.avgTasksPerActiveEmployee !== null
                              ? `${row.avgTasksPerActiveEmployee.toFixed(1)} tasks`
                              : 'Unavailable'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {activeRowsCount === 0 && (
                <EmptyState
                  className="mt-4 py-8"
                  title="No matching employee or department records"
                  description="Adjust your department, team, or search filters."
                />
              )}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>
                  Page {safePage} of {totalPages} ({activeRowsCount} rows)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <EmployeeDetailDrawer
        open={drawerOpen}
        loading={detailLoading}
        error={detailError}
        detail={detailData}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
