'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  FolderKanban,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { getAnalyticsAction } from '@/features/providers/actions/workspace.actions';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ProgressBar } from '@/components/common/ProgressBar';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { ProjectStatus } from '@/types';

interface AnalyticsPayload {
  summary: {
    totalProjects: number;
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  priorityBreakdown: Array<{ priority: string; count: number }>;
  projectHealth: Array<{
    id: string;
    code: string;
    name: string;
    department: string;
    status: string;
    deadline: string;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    completionRate: number;
  }>;
  teamPerformance: Array<{
    userId: string;
    name: string;
    roleName: string;
    department: string;
    total: number;
    completed: number;
    overdue: number;
    completionRate: number;
  }>;
}

export function AnalyticsClient() {
  const { permissions } = useWorkspace();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [page, setPage] = useState(1);

  const canView = permissions.canViewAnalytics || permissions.canViewTeamAnalytics;
  const [loading, setLoading] = useState(canView);

  const healthColumns = useMemo<ColumnDef<AnalyticsPayload['projectHealth'][number]>[]>(
    () => [
      {
        key: 'project',
        header: 'Project',
        render: (p) => (
          <span className="font-medium text-slate-900">
            <span className="mr-2 font-mono text-[11px] text-slate-400">{p.code}</span>
            {p.name}
          </span>
        ),
      },
      {
        key: 'department',
        header: 'Department',
        render: (p) => <span className="text-slate-600">{p.department}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        render: (p) => <StatusBadge status={p.status as ProjectStatus} />,
      },
      {
        key: 'tasks',
        header: 'Tasks',
        render: (p) => (
          <span className="tabular-nums text-slate-700">
            {p.completedTasks}/{p.totalTasks}
          </span>
        ),
      },
      {
        key: 'overdue',
        header: 'Overdue',
        render: (p) => (
          <span className="tabular-nums text-rose-600">{p.overdueTasks}</span>
        ),
      },
      {
        key: 'completion',
        header: 'Completion',
        render: (p) => (
          <span className="font-semibold text-slate-900 tabular-nums">
            {p.completionRate}%
          </span>
        ),
      },
    ],
    []
  );

  useEffect(() => {
    if (!canView) {
      return;
    }
    let active = true;
    getAnalyticsAction()
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          if (res.status === 403) setForbidden(true);
          return;
        }
        setData(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canView]);

  if (!canView || forbidden) {
    return (
      <AccessDenied
        title="Analytics Restricted (403)"
        description="Your role does not include analytics.view or analytics.team_view permissions."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        title="Analytics"
        subtitle="Real-time delivery velocity, completion rates, and team performance scoped to your authorized projects."
      />

      {loading || !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading analytics metrics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Completion Rate</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {data.summary.completionRate}%
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {data.summary.completedTasks} of {data.summary.totalTasks} tasks done
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>In Progress</span>
                <Clock className="h-4 w-4 text-[#635BDB]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {data.summary.inProgressTasks}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Active deliverables underway
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Overdue &amp; Blocked</span>
                <AlertCircle className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-rose-600 tabular-nums">
                {data.summary.overdueTasks}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {data.summary.blockedTasks} blocked tasks
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Authorized Projects</span>
                <FolderKanban className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {data.summary.totalProjects}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Scoped to your role
              </p>
            </div>
          </div>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#635BDB]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Task Status Distribution
                </h2>
              </div>
              <div className="space-y-3">
                {data.statusBreakdown.map((item) => {
                  const pct =
                    data.summary.totalTasks > 0
                      ? Math.round((item.count / data.summary.totalTasks) * 100)
                      : 0;
                  return (
                    <div key={item.status} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {item.status}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <ProgressBar
                        value={pct}
                        label={`${item.status} tasks share`}
                        size="md"
                        barClassName="bg-[#635BDB]"
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#635BDB]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Team Performance
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.teamPerformance.map((member) => (
                  <div
                    key={member.userId}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {member.name}
                        </span>
                        <RoleBadge role={member.roleName} />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {member.department} · {member.completed}/{member.total} completed
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-900 tabular-nums">
                        {member.completionRate}%
                      </div>
                      {member.overdue > 0 && (
                        <div className="text-[10px] text-rose-600">
                          {member.overdue} overdue
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Project Health Table */}
          <section className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Project Delivery Health ({data.projectHealth.length})
                </h2>
              </div>
              <DataTable
                data={data.projectHealth.slice((page - 1) * 10, page * 10)}
                columns={healthColumns}
                keyExtractor={(p) => p.id}
                caption="Project delivery health metrics"
                emptyState={
                  <EmptyState
                    title="No authorized projects"
                    description="Authorized project delivery metrics will appear here."
                  />
                }
              />
            </div>
            {data.projectHealth.length > 10 && (
              <PaginationBar
                page={Math.min(page, Math.max(1, Math.ceil(data.projectHealth.length / 10)))}
                pageSize={10}
                total={data.projectHealth.length}
                itemLabel="projects"
                onPageChange={setPage}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

