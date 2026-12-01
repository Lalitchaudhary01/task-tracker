'use client';

import React, { useMemo } from 'react';
import { Download, Eye, FileSpreadsheet, Lock } from 'lucide-react';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { StatusBadge } from '@/components/common/StatusBadge';
import { exportTasksToCsv, formatShortDate, isTaskOverdue } from '@/lib/utils';

export function ReportsClient() {
  const {
    projects,
    tasks,
    permissions,
    getMemberById,
    getProjectById,
    pushToast,
  } = useWorkspace();

  const canView = permissions.canViewAnalytics || permissions.canViewTeamAnalytics;

  const projectReports = useMemo(() => {
    return projects.map((p) => {
      const pTasks = tasks.filter((t) => t.projectId === p.id);
      const completed = pTasks.filter((t) => t.status === 'Completed').length;
      const overdue = pTasks.filter((t) => isTaskOverdue(t)).length;
      const pct =
        pTasks.length > 0 ? Math.round((completed / pTasks.length) * 100) : 0;
      return {
        project: p,
        owner: getMemberById(p.ownerId),
        total: pTasks.length,
        completed,
        overdue,
        pct,
      };
    });
  }, [projects, tasks, getMemberById]);

  if (!canView) {
    return (
      <AccessDenied
        title="Reports Restricted (403)"
        description="You do not have permission to view workspace or project reports."
      />
    );
  }

  const handleDownloadCsv = () => {
    exportTasksToCsv(
      tasks.map((t) => ({
        code: t.code,
        title: t.title,
        project: getProjectById(t.projectId)?.name ?? 'General',
        assignedBy: getMemberById(t.assignedById)?.name ?? 'System',
        assignee: getMemberById(t.assigneeId)?.name ?? 'Unassigned',
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
      })),
      'arthovista-authorized-report.csv'
    );
    pushToast({ title: 'Report CSV exported', variant: 'success' });
  };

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
            onClick={handleDownloadCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Export CSV Report
          </button>
        }
      />

      {permissions.isReadOnly && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>
            Viewer mode is active. Only explicitly authorized projects ({projects.length}) and their tasks ({tasks.length}) are visible in this report.
          </span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
          <FileSpreadsheet className="h-4 w-4 text-[#635BDB]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Authorized Project Summary ({projectReports.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2.5">Project</th>
                <th scope="col" className="px-4 py-2.5">Department</th>
                <th scope="col" className="px-4 py-2.5">Owner</th>
                <th scope="col" className="px-4 py-2.5">Status</th>
                <th scope="col" className="px-4 py-2.5">Deadline</th>
                <th scope="col" className="px-4 py-2.5">Completed</th>
                <th scope="col" className="px-4 py-2.5">Overdue</th>
                <th scope="col" className="px-4 py-2.5">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {projectReports.map(({ project, owner, total, completed, overdue, pct }) => (
                <tr key={project.id} className="hover:bg-slate-50/50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    <span className="mr-2 font-mono text-[11px] text-slate-400">
                      {project.code}
                    </span>
                    {project.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{project.department}</td>
                  <td className="px-4 py-3 text-slate-700">{owner?.name ?? '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={project.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-600 tabular-nums">
                    {formatShortDate(project.deadline)}
                  </td>
                  <td className="px-4 py-3 text-slate-700 tabular-nums">
                    {completed}/{total}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-rose-600">
                    {overdue}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 tabular-nums">
                    {pct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

