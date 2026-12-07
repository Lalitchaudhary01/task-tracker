'use client';

import React, { useDeferredValue, useMemo, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Info,
  Plus,
  RefreshCw,
  Search,
  Target,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import { exportGoalsCsvAction, getGoalsDashboardAction } from '../../actions';
import type {
  AnalyticsPortalAccessContextDTO,
  GoalCategoryKey,
  GoalProgressStatus,
  GoalsDashboardDTO,
  Phase8GoalExportDataset,
} from '../../types';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';

const GoalCreateDialog = dynamic(
  () => import('./GoalCreateDialog').then((m) => m.GoalCreateDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const GoalDetailDrawer = dynamic(
  () => import('./GoalDetailDrawer').then((m) => m.GoalDetailDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface GoalsDashboardClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: GoalsDashboardDTO;
}

const STATUS_BADGE: Record<GoalProgressStatus, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-700',
  ON_TRACK: 'bg-indigo-50 text-indigo-700',
  AT_RISK: 'bg-amber-50 text-amber-800',
  BEHIND: 'bg-orange-50 text-orange-800',
  ACHIEVED: 'bg-emerald-50 text-emerald-700',
  OVERDUE: 'bg-rose-50 text-rose-700',
  CANCELLED: 'bg-slate-200 text-slate-600',
};

export function GoalsDashboardClient({
  context,
  initialData,
}: GoalsDashboardClientProps) {
  const [data, setData] = useState<GoalsDashboardDTO>(initialData);
  const [category, setCategory] = useState<'ALL' | GoalCategoryKey>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | GoalProgressStatus>(
    'ALL'
  );
  const [departmentId, setDepartmentId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [fyStart, setFyStart] = useState('');
  const [quarter, setQuarter] = useState('');
  const [monthKey, setMonthKey] = useState('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [sortBy, setSortBy] = useState<'END_DATE' | 'ACHIEVEMENT'>('END_DATE');

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshDashboard = (overrides?: {
    nextCat?: 'ALL' | GoalCategoryKey;
    nextStatus?: 'ALL' | GoalProgressStatus;
    nextDept?: string;
    nextOwner?: string;
    nextFy?: string;
    nextQuarter?: string;
    nextMonth?: string;
  }) => {
    const cat = overrides?.nextCat ?? category;
    const st = overrides?.nextStatus ?? statusFilter;
    const dept = overrides?.nextDept ?? departmentId;
    const own = overrides?.nextOwner ?? ownerId;
    const fy = overrides?.nextFy ?? fyStart;
    const q = overrides?.nextQuarter ?? quarter;
    const mk = overrides?.nextMonth ?? monthKey;

    setErrorMsg(null);
    startTransition(async () => {
      const res = await getGoalsDashboardAction({
        workspaceId: context.workspaceId,
        category: cat,
        status: st,
        ...(dept ? { departmentId: dept } : {}),
        ...(own ? { ownerId: own } : {}),
        ...(fy ? { fiscalYearStart: Number(fy) } : {}),
        ...(q ? { quarter: Number(q) } : {}),
        ...(mk ? { monthKey: mk } : {}),
      });
      if (res.success) {
        setData(res.data);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExport = async (dataset: Phase8GoalExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportGoalsCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        category,
        status: statusFilter,
        ...(departmentId ? { departmentId } : {}),
        ...(ownerId ? { ownerId } : {}),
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

  const visibleGoals = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = data.goals.filter(
      (g) =>
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.metricLabel.toLowerCase().includes(q) ||
        (g.departmentName && g.departmentName.toLowerCase().includes(q)) ||
        (g.ownerName && g.ownerName.toLowerCase().includes(q))
    );
    if (sortBy === 'ACHIEVEMENT') {
      return [...list].sort(
        (a, b) =>
          (b.progress.achievementPercent ?? -1) -
          (a.progress.achievementPercent ?? -1)
      );
    }
    return list;
  }, [data.goals, deferredSearch, sortBy]);

  const currentYear = Number(data.todayIso.slice(0, 4));
  const fyYears = [currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Goals & Targets Management"
          subtitle={`${context.workspaceName} · Live KPI-driven business targets across Revenue, Sales, Operations & Department execution`}
        />
        {data.canManageGoals && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Goal
          </button>
        )}
      </div>

      {/* Summary Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          {
            label: 'Active Goals',
            value: String(data.summary.totalActiveGoals),
            tone: 'text-slate-900',
          },
          {
            label: 'Achieved',
            value: String(data.summary.achievedGoals),
            tone: 'text-emerald-700',
          },
          {
            label: 'At Risk',
            value: String(data.summary.atRiskGoals),
            tone: 'text-amber-700',
          },
          {
            label: 'Behind Target',
            value: String(data.summary.behindGoals),
            tone: 'text-orange-700',
          },
          {
            label: 'Overall Achievement',
            value:
              data.summary.overallAchievementPercent !== null
                ? `${data.summary.overallAchievementPercent.toFixed(1)}%`
                : 'N/A',
            tone: 'text-indigo-700',
          },
          {
            label: 'Due This Month',
            value: String(data.summary.dueThisMonthGoals),
            tone: 'text-slate-900',
          },
          {
            label: 'Overdue Goals',
            value: String(data.summary.overdueGoals),
            tone: 'text-rose-700',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-[11px] font-medium text-slate-500">
              {card.label}
            </div>
            <div className={`mt-1 text-xl font-bold ${card.tone}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters & Exports */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              const next = e.target.value as 'ALL' | GoalCategoryKey;
              setCategory(next);
              refreshDashboard({ nextCat: next });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Categories</option>
            <option value="REVENUE">Revenue</option>
            <option value="SALES">Sales</option>
            <option value="OPERATIONS">Operations</option>
            <option value="EMPLOYEE">Employee Workload</option>
            <option value="MARKETING">Marketing (Unavailable)</option>
            <option value="PARTNER">Partner (Unavailable)</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              const next = e.target.value as 'ALL' | GoalProgressStatus;
              setStatusFilter(next);
              refreshDashboard({ nextStatus: next });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Statuses</option>
            <option value="ON_TRACK">On Track</option>
            <option value="AT_RISK">At Risk</option>
            <option value="BEHIND">Behind</option>
            <option value="ACHIEVED">Achieved</option>
            <option value="OVERDUE">Overdue</option>
            <option value="NOT_STARTED">Not Started</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            aria-label="Filter by department"
            value={departmentId}
            onChange={(e) => {
              const next = e.target.value;
              setDepartmentId(next);
              refreshDashboard({ nextDept: next });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All Departments</option>
            {data.filterOptions.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by owner"
            value={ownerId}
            onChange={(e) => {
              const next = e.target.value;
              setOwnerId(next);
              refreshDashboard({ nextOwner: next });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All Owners</option>
            {data.filterOptions.owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by financial year"
            value={fyStart}
            onChange={(e) => {
              const next = e.target.value;
              setFyStart(next);
              if (!next) setQuarter('');
              refreshDashboard({
                nextFy: next,
                nextQuarter: next ? quarter : '',
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All Financial Years</option>
            {fyYears.map((y) => (
              <option key={y} value={y}>
                FY {y}-{String(y + 1).slice(-2)}
              </option>
            ))}
          </select>

          {fyStart && (
            <select
              aria-label="Filter by quarter"
              value={quarter}
              onChange={(e) => {
                const next = e.target.value;
                setQuarter(next);
                refreshDashboard({ nextQuarter: next });
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="">Full FY</option>
              <option value="1">Q1 (Apr–Jun)</option>
              <option value="2">Q2 (Jul–Sep)</option>
              <option value="3">Q3 (Oct–Dec)</option>
              <option value="4">Q4 (Jan–Mar)</option>
            </select>
          )}

          <input
            type="month"
            aria-label="Filter by month"
            value={monthKey}
            onChange={(e) => {
              const next = e.target.value;
              setMonthKey(next);
              refreshDashboard({ nextMonth: next });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search goals..."
                className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setSortBy((s) =>
                  s === 'END_DATE' ? 'ACHIEVEMENT' : 'END_DATE'
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Sort: {sortBy === 'END_DATE' ? 'End Date' : 'Achievement %'}
            </button>

            <button
              type="button"
              onClick={() => refreshDashboard()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Recalculate
            </button>
          </div>

          {data.canExportReports && (
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['GOALS_OVERVIEW', 'Goals CSV'],
                  ['GOAL_ACHIEVEMENT', 'Achievement CSV'],
                  ['DEPARTMENT_GOALS', 'Department CSV'],
                  ['OVERDUE_GOALS', 'Overdue CSV'],
                ] as const
              ).map(([ds, label]) => (
                <button
                  key={ds}
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExport(ds)}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Actual vs Target Visual Comparison */}
      {!isPending && visibleGoals.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">
            Actual vs Target Progress Chart
          </h3>
          <p className="text-xs text-slate-500">
            Live server-calculated KPI attainment across active & completed
            goals (click any bar to open Goal Detail & Audit History)
          </p>
          <div className="mt-4 space-y-3">
            {visibleGoals.slice(0, 8).map((g) => {
              const pct = g.progress.achievementPercent ?? 0;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGoalId(g.id)}
                  className="block w-full rounded-lg border border-slate-100 bg-slate-50/50 p-3 text-left transition hover:border-indigo-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {g.title}{' '}
                      <span className="font-normal text-slate-500">
                        ({g.category} · {g.metricLabel})
                      </span>
                    </span>
                    <span className="font-semibold text-slate-700">
                      {g.progress.actualFormatted} / {g.progress.targetFormatted}{' '}
                      (
                      {g.progress.achievementPercent !== null
                        ? `${g.progress.achievementPercent.toFixed(1)}%`
                        : 'N/A'}
                      )
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full transition-all ${
                        g.progress.computedStatus === 'ACHIEVED'
                          ? 'bg-emerald-500'
                          : g.progress.computedStatus === 'OVERDUE' ||
                              g.progress.computedStatus === 'BEHIND'
                            ? 'bg-rose-500'
                            : g.progress.computedStatus === 'AT_RISK'
                              ? 'bg-amber-500'
                              : 'bg-indigo-600'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Goals Grid */}
      {isPending ? (
        <ExecutiveDashboardSkeleton />
      ) : visibleGoals.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <EmptyState
            icon={<Target className="h-6 w-6 text-slate-400" />}
            title="No goals match active filters"
            description={
              data.canManageGoals
                ? 'Click "Create Goal" above to define measurable KPI targets tracked live against workspace analytics.'
                : 'No visible goals matched your department or filters.'
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleGoals.map((g) => (
            <div
              key={g.id}
              onClick={() => setSelectedGoalId(g.id)}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-400"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                    {g.category} · {g.frequency}
                  </span>
                  <h4 className="mt-0.5 text-sm font-bold text-slate-900">
                    {g.title}
                  </h4>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    STATUS_BADGE[g.progress.computedStatus]
                  }`}
                >
                  {g.progress.computedStatus}
                </span>
              </div>

              <div className="mt-2 text-xs text-slate-600">
                {g.metricLabel}
              </div>

              <div className="mt-3 flex items-baseline justify-between text-xs">
                <span>
                  Actual:{' '}
                  <strong className="text-slate-900">
                    {g.progress.actualFormatted}
                  </strong>
                </span>
                <span>
                  Target:{' '}
                  <strong className="text-slate-900">
                    {g.progress.targetFormatted}
                  </strong>
                </span>
              </div>

              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full ${
                    g.progress.computedStatus === 'ACHIEVED'
                      ? 'bg-emerald-500'
                      : g.progress.computedStatus === 'OVERDUE'
                        ? 'bg-rose-500'
                        : 'bg-indigo-600'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      g.progress.achievementPercent ?? 0
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <span>
                  {g.departmentName ?? 'Workspace'} ·{' '}
                  {g.ownerName ?? 'Unassigned'}
                </span>
                <span>Due {g.endDate}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Unavailable Categories Disclosure */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
        <div className="flex items-start gap-2.5 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <div className="font-semibold text-amber-950">
              Unavailable Goal Categories (Marketing & Partner Sources Not
              Implemented)
            </div>
            <div className="mt-1 flex flex-wrap gap-3 text-amber-900">
              {data.unavailableCategories.map((u) => (
                <span key={u.category} className="inline-flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                  <strong>{u.category}:</strong> {u.reason}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {createOpen && (
        <GoalCreateDialog
          workspaceId={context.workspaceId}
          todayIso={data.todayIso}
          metricCatalog={data.metricCatalog}
          filterOptions={data.filterOptions}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            refreshDashboard();
          }}
        />
      )}

      {selectedGoalId && (
        <GoalDetailDrawer
          key={selectedGoalId}
          workspaceId={context.workspaceId}
          goalId={selectedGoalId}
          canManageGoals={data.canManageGoals}
          filterOptions={data.filterOptions}
          onClose={() => setSelectedGoalId(null)}
          onChanged={() => refreshDashboard()}
        />
      )}
    </div>
  );
}
