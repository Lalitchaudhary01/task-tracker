'use client';

import React, { useMemo, useState } from 'react';
import { Download, Eye, FileSpreadsheet, Lock } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { buildProjectTaskStatsMap, getStatsFromMap } from '@/features/projects/utils/project.utils';
import { isPersonalDailyPlanProject } from '@/lib/domain-helpers';
import { exportTasksReportAction } from '../actions/reports.actions';
import {
  formatShortDate,
  isTaskOverdue,
  triggerBrowserCsvDownload,
} from '@/lib/utils';
import type { Project, TeamMember } from '@/types';

const PAGE_SIZE = 10;

interface ProjectReportRow {
  project: Project;
  owner: TeamMember | undefined;
  total: number;
  completed: number;
  overdue: number;
  pct: number;
}

export function ReportsClient() {
  const {
    projects,
    tasks,
    permissions,
    getMemberById,
    pushToast,
  } = useWorkspace();

  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);

  const canView = permissions.canViewAnalytics || permissions.canViewTeamAnalytics;

  const assignedProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );

  const projectReports = useMemo<ProjectReportRow[]>(() => {
    const statsByProject = buildProjectTaskStatsMap(tasks);
    const overdueByProject = new Map<string, number>();
    for (const t of tasks) {
      if (isTaskOverdue(t)) {
        overdueByProject.set(t.projectId, (overdueByProject.get(t.projectId) ?? 0) + 1);
      }
    }

    return assignedProjects.map((p) => {
      const s = getStatsFromMap(statsByProject, p.id);
      return {
        project: p,
        owner: getMemberById(p.ownerId),
        total: s.total,
        completed: s.completed,
        overdue: overdueByProject.get(p.id) ?? 0,
        pct: s.pct,
      };
    });
  }, [assignedProjects, tasks, getMemberById]);

  const columns = useMemo<ColumnDef<ProjectReportRow>[]>(
    () => [
      {
        key: 'project',
        header: 'Project',
        render: ({ project }) => (
          <span className="font-medium text-slate-900">
            <span className="mr-2 font-mono text-[11px] text-slate-400">
              {project.code}
            </span>
            {project.name}
          </span>
        ),
      },
      {
        key: 'department',
        header: 'Department',
        render: ({ project }) => <span className="text-slate-600">{project.department}</span>,
      },
      {
        key: 'owner',
        header: 'Owner',
        render: ({ owner }) => <span className="text-slate-700">{owner?.name ?? '—'}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        render: ({ project }) => <StatusBadge status={project.status} />,
      },
      {
        key: 'deadline',
        header: 'Deadline',
        render: ({ project }) => (
          <span className="text-slate-600 tabular-nums">
            {formatShortDate(project.deadline)}
          </span>
        ),
      },
      {
        key: 'completed',
        header: 'Completed',
        render: ({ completed, total }) => (
          <span className="text-slate-700 tabular-nums">
            {completed}/{total}
          </span>
        ),
      },
      {
        key: 'overdue',
        header: 'Overdue',
        render: ({ overdue }) => <span className="tabular-nums text-rose-600">{overdue}</span>,
      },
      {
        key: 'progress',
        header: 'Progress',
        render: ({ pct }) => (
          <span className="font-semibold text-slate-900 tabular-nums">{pct}%</span>
        ),
      },
    ],
    []
  );

  if (!canView) {
    return (
      <AccessDenied
        title="Reports Restricted (403)"
        description="You do not have permission to view workspace or project reports."
      />
    );
  }

  const handleDownloadCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const res = await exportTasksReportAction();
      if (!res.ok) {
        pushToast({ title: 'Report export failed', description: res.error, variant: 'danger' });
        return;
      }
      triggerBrowserCsvDownload(res.data.csvContent, res.data.filename);
      pushToast({ title: 'Report CSV exported', variant: 'success' });
    } finally {
      setIsExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(projectReports.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedReports = projectReports.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Reports"
        subtitle={
          permissions.isReadOnly
            ? 'Read-only summary of explicitly authorized projects and deliverables.'
            : 'Structured project completion, overdue aging, and exportable task reports.'
        }
        badge={
          permissions.isReadOnly ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              <Eye className="h-3 w-3" />
              Read-Only
            </span>
          ) : undefined
        }
        actions={
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleDownloadCsv()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            {isExporting ? 'Exporting...' : 'Export CSV Report'}
          </button>
        }
      />

      {permissions.isReadOnly && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>
            Viewer mode is active. Only explicitly authorized projects ({assignedProjects.length}) and their tasks ({tasks.length}) are visible in this report.
          </span>
        </div>
      )}

      <div className="space-y-3">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <FileSpreadsheet className="h-4 w-4 text-[#635BDB]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Authorized Project Summary ({projectReports.length})
            </h2>
          </div>

          <DataTable
            data={pagedReports}
            columns={columns}
            keyExtractor={(row) => row.project.id}
            caption="Authorized project completion and overdue report"
            emptyState={
              <EmptyState
                title="No authorized projects"
                description="Project summary rows will appear here once assigned."
              />
            }
          />
        </div>
        {projectReports.length > PAGE_SIZE && (
          <PaginationBar
            page={safePage}
            pageSize={PAGE_SIZE}
            total={projectReports.length}
            itemLabel="projects"
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
