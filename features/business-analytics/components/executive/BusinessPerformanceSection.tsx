'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Briefcase,
  CheckSquare,
  Lock,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import type {
  AnalyticsPortalPermissionKey,
  ClientOverviewDTO,
  EmployeeOverviewDTO,
  ProjectTaskOverviewDTO,
  StatusDistributionItemDTO,
} from '../../types';
import { formatIntegerCount } from '../../utils';

interface BusinessPerformanceSectionProps {
  clientOverview: ClientOverviewDTO | null;
  projectTaskOverview: ProjectTaskOverviewDTO | null;
  employeeOverview: EmployeeOverviewDTO | null;
  grantedPermissions: readonly AnalyticsPortalPermissionKey[];
}

function toneBgClass(tone: StatusDistributionItemDTO['tone']): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-500';
    case 'amber':
      return 'bg-amber-500';
    case 'rose':
      return 'bg-rose-500';
    case 'indigo':
      return 'bg-[#635BDB]';
    default:
      return 'bg-slate-400';
  }
}

function RestrictedCard({
  title,
  permissionHint,
}: {
  title: string;
  permissionHint: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
      <div className="flex items-center gap-2">
        <Lock className="h-4 w-4 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      </div>
      <p className="mt-2 text-xs text-slate-500">{permissionHint}</p>
    </div>
  );
}

export function BusinessPerformanceSection({
  clientOverview,
  projectTaskOverview,
  employeeOverview,
  grantedPermissions,
}: BusinessPerformanceSectionProps) {
  const permSet = new Set(grantedPermissions);

  const maxNewClients = clientOverview
    ? Math.max(1, ...clientOverview.acquisitionTrend.map((p) => p.newClients))
    : 1;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 1. Client Acquisition Trend */}
      {!clientOverview ? (
        <RestrictedCard
          title="Client Acquisition Trend"
          permissionHint="Requires analytics.service.view, analytics.operations.view, or analytics.revenue.view."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Client Acquisition Trend
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Monthly onboardings from <code>DriveClient.createdAt</code>
              </p>
            </div>
            {permSet.has('analytics.service.view') && (
              <Link
                href="/analytics/services"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5249C9] hover:underline"
              >
                Clients & Services
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <span className="text-slate-500">Active Clients</span>
              <p className="mt-0.5 text-base font-semibold text-slate-900 tabular-nums">
                {formatIntegerCount(clientOverview.totalActiveClients)}
              </p>
            </div>
            <div className="rounded-lg bg-indigo-50/70 p-2.5">
              <span className="text-[#5249C9]">New in Period</span>
              <p className="mt-0.5 text-base font-semibold text-[#5249C9] tabular-nums">
                {formatIntegerCount(clientOverview.newClientsInPeriod)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <span className="text-slate-500">Archived</span>
              <p className="mt-0.5 text-base font-semibold text-slate-700 tabular-nums">
                {formatIntegerCount(clientOverview.archivedClients)}
              </p>
            </div>
          </div>

          {clientOverview.acquisitionTrend.every((p) => p.newClients === 0) ? (
            <EmptyState
              className="mt-4 py-6"
              title="No new clients onboarded in this range"
              description="Client records exist, but zero active clients were created during this window."
            />
          ) : (
            <div className="mt-4 flex items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/40 px-3 pt-5 pb-2.5 h-36">
              {clientOverview.acquisitionTrend.map((point) => {
                const heightPct = Math.max(
                  point.newClients > 0 ? 10 : 2,
                  Math.round((point.newClients / maxNewClients) * 100)
                );
                return (
                  <div
                    key={point.monthKey}
                    className="flex flex-1 flex-col items-center justify-end h-full"
                    title={`${point.monthLabel}: ${point.newClients} new (${point.cumulativeActiveClients} total active)`}
                  >
                    <span className="mb-1 text-[10px] font-semibold text-slate-700 tabular-nums">
                      {point.newClients}
                    </span>
                    <div
                      className="w-full max-w-[28px] rounded-t-sm bg-[#635BDB]"
                      style={{ height: `${heightPct * 0.72}%` }}
                    />
                    <span className="mt-1.5 text-[10px] text-slate-500 truncate max-w-full">
                      {point.monthLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. Project Status Distribution */}
      {!projectTaskOverview ? (
        <RestrictedCard
          title="Project Status Distribution"
          permissionHint="Requires analytics.operations.view or analytics.employee.view."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-[#5249C9]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Project Status Distribution
                </h3>
                <p className="text-xs text-slate-500">
                  Workspace department projects ({projectTaskOverview.projects.total}{' '}
                  total)
                </p>
              </div>
            </div>
            {permSet.has('analytics.operations.view') && (
              <Link
                href="/analytics/operations"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5249C9] hover:underline"
              >
                Operations
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}
          </div>

          {projectTaskOverview.projects.total === 0 ? (
            <EmptyState
              className="mt-4 py-6"
              title="No workspace projects found"
              description="Projects scoped to departments inside this workspace will appear here."
            />
          ) : (
            <div className="mt-4 space-y-3">
              {projectTaskOverview.projects.distribution.map((item) => (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {item.label}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {item.count} ({item.percent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${toneBgClass(item.tone)}`}
                      style={{ width: `${Math.min(100, item.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
              <div className="mt-3 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span>
                  Milestones: <strong>{projectTaskOverview.milestones.total}</strong>
                </span>
                <span>
                  Delayed:{' '}
                  <strong className="text-rose-700">
                    {projectTaskOverview.milestones.delayed}
                  </strong>
                </span>
                <span>
                  Completed:{' '}
                  <strong className="text-emerald-700">
                    {projectTaskOverview.milestones.completed}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Task Completion Overview */}
      {!projectTaskOverview ? (
        <RestrictedCard
          title="Task Completion Overview"
          permissionHint="Requires analytics.operations.view or analytics.employee.view."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#5249C9]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Task Completion Overview
                </h3>
                <p className="text-xs text-slate-500">
                  {projectTaskOverview.tasks.completedInPeriod} tasks completed
                  inside selected range
                </p>
              </div>
            </div>
            {projectTaskOverview.tasks.completionRatePercent !== null && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                {projectTaskOverview.tasks.completionRatePercent.toFixed(1)}%
                Completed
              </span>
            )}
          </div>

          {projectTaskOverview.tasks.total === 0 ? (
            <EmptyState
              className="mt-4 py-6"
              title="No workspace tasks recorded"
              description="Tasks assigned inside workspace projects will appear here."
            />
          ) : (
            <div className="mt-4 space-y-2.5">
              {projectTaskOverview.tasks.distribution.map((item) => (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {item.label}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {item.count} ({item.percent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${toneBgClass(item.tone)}`}
                      style={{ width: `${Math.min(100, item.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Employee Headcount Overview (Non-Confidential) */}
      {!employeeOverview ? (
        <RestrictedCard
          title="Employee Headcount"
          permissionHint="Requires analytics.employee.view or analytics.operations.view."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#5249C9]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Employee Headcount by Department
                </h3>
                <p className="text-xs text-slate-500">
                  Non-confidential workforce distribution (excludes salaries & HR
                  files)
                </p>
              </div>
            </div>
            {permSet.has('analytics.employee.view') && (
              <Link
                href="/analytics/employees"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5249C9] hover:underline"
              >
                Employee Analytics
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <span className="text-slate-500">Active Staff</span>
              <p className="mt-0.5 text-base font-semibold text-slate-900 tabular-nums">
                {formatIntegerCount(employeeOverview.totalActiveEmployees)}
              </p>
            </div>
            <div className="rounded-lg bg-indigo-50/70 p-2.5">
              <span className="text-[#5249C9]">Onboarding</span>
              <p className="mt-0.5 text-base font-semibold text-[#5249C9] tabular-nums">
                {formatIntegerCount(employeeOverview.onboardingInProgressCount)}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50/70 p-2.5">
              <span className="text-amber-800">Offboarding</span>
              <p className="mt-0.5 text-base font-semibold text-amber-800 tabular-nums">
                {formatIntegerCount(employeeOverview.activeOffboardingCount)}
              </p>
            </div>
          </div>

          {employeeOverview.byDepartment.length === 0 ? (
            <EmptyState
              className="mt-4 py-6"
              title="No active employees assigned"
              description="Active department members in this workspace will display here."
            />
          ) : (
            <div className="mt-4 space-y-2.5">
              {employeeOverview.byDepartment.slice(0, 6).map((dept) => (
                <div key={dept.departmentId}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {dept.departmentName}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {dept.activeCount} ({dept.percent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#635BDB]"
                      style={{ width: `${Math.min(100, dept.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
