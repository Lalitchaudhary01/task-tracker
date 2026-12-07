import { prisma } from '@/lib/prisma';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  EmployeeAnalyticsDTO,
  EmployeeDetailAnalyticsDTO,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import {
  computeEmployeeAnalytics,
  computeEmployeeDetailAnalytics,
  type RawAnalyticsTaskHistoryRow,
  type RawAnalyticsTaskRow,
} from './employee-analytics-calculations.service';
import { toIsoDateInTimezone } from './executive-calculations.service';

function parseIsoDateAndMs(
  raw: string | Date,
  timezone: string
): { isoDate: string; ms: number | null } {
  if (raw instanceof Date) {
    return {
      isoDate: toIsoDateInTimezone(raw, timezone),
      ms: raw.getTime(),
    };
  }
  const str = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const dt = new Date(`${str}T00:00:00.000Z`);
    return { isoDate: str, ms: dt.getTime() };
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      isoDate: toIsoDateInTimezone(parsed, timezone),
      ms: parsed.getTime(),
    };
  }
  return { isoDate: str.slice(0, 10), ms: null };
}

async function loadWorkspaceEmployeeDataset(
  workspaceId: string,
  timezone: string
) {
  // Strictly non-confidential projections: NEVER select passwordHash, email, phone,
  // EmployeeDocument, salary files, or OffboardingCase.exitReason.
  const [users, departments, teams, projects, tasks, taskHistories] =
    await Promise.all([
      prisma.user.findMany({
        where: { workspaceId, deletedAt: null },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          roleTitle: true,
          departmentId: true,
          department: { select: { name: true } },
          teamId: true,
          team: { select: { name: true } },
          employmentType: true,
          status: true,
          deletedAt: true,
          offboardedAt: true,
          joinedDate: true,
          createdAt: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.department.findMany({
        where: { workspaceId },
        select: { id: true, name: true, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.team.findMany({
        where: { workspaceId },
        select: {
          id: true,
          name: true,
          departmentId: true,
          department: { select: { name: true } },
          isActive: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.project.findMany({
        where: { department: { workspaceId } },
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
          departmentId: true,
          members: { select: { userId: true, projectRole: true } },
        },
      }),
      prisma.task.findMany({
        where: { project: { department: { workspaceId } } },
        select: {
          id: true,
          code: true,
          title: true,
          projectId: true,
          project: { select: { name: true, departmentId: true } },
          assigneeId: true,
          priority: true,
          status: true,
          dueDate: true,
          createdAt: true,
          completedAt: true,
          updatedAt: true,
        },
      }),
      prisma.taskHistory.findMany({
        where: { task: { project: { department: { workspaceId } } } },
        select: {
          id: true,
          taskId: true,
          task: { select: { code: true, title: true } },
          actorId: true,
          action: true,
          timestamp: true,
        },
        orderBy: { timestamp: 'desc' },
        take: 1000,
      }),
    ]);

  const rawTasks: RawAnalyticsTaskRow[] = tasks.map((t) => {
    const created = parseIsoDateAndMs(t.createdAt, timezone);
    const completed = t.completedAt
      ? parseIsoDateAndMs(t.completedAt, timezone)
      : { isoDate: null, ms: null };
    return {
      id: t.id,
      code: t.code,
      title: t.title,
      projectId: t.projectId,
      projectName: t.project.name,
      departmentId: t.project.departmentId,
      assigneeId: t.assigneeId,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      createdIsoDate: created.isoDate,
      createdAtMs: created.ms,
      completedIsoDate: completed.isoDate,
      completedAtMs: completed.ms,
      updatedIsoDate: toIsoDateInTimezone(t.updatedAt, timezone),
    };
  });

  const rawHistories: RawAnalyticsTaskHistoryRow[] = taskHistories.map((h) => ({
    id: h.id,
    taskId: h.taskId,
    taskCode: h.task.code,
    taskTitle: h.task.title,
    actorId: h.actorId,
    action: h.action,
    timestamp: h.timestamp,
    isoDate: parseIsoDateAndMs(h.timestamp, timezone).isoDate,
  }));

  return {
    employees: users.map((u) => ({
      id: u.id,
      name: u.name,
      employeeCode: u.employeeCode,
      roleTitle: u.roleTitle,
      departmentId: u.departmentId,
      departmentName: u.department.name,
      teamId: u.teamId,
      teamName: u.team?.name ?? null,
      employmentType: u.employmentType,
      status: u.status,
      deletedAt: u.deletedAt,
      offboardedAt: u.offboardedAt,
      joinedDate: u.joinedDate,
      createdIsoDate: toIsoDateInTimezone(u.createdAt, timezone),
    })),
    departments,
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      departmentId: t.departmentId,
      departmentName: t.department.name,
      isActive: t.isActive,
    })),
    projects,
    tasks: rawTasks,
    taskHistories: rawHistories,
  };
}

function checkUserHrPortalAccess(user: AuthUser): boolean {
  return Boolean(
    user.isAdmin ||
      user.roleName === 'ADMIN' ||
      user.permissions.includes('hr.view')
  );
}

export async function queryEmployeeAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
  departmentId?: string;
  teamId?: string;
}): Promise<EmployeeAnalyticsDTO> {
  const { user, context, dateRange, departmentId, teamId } = params;
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  const dataset = await loadWorkspaceEmployeeDataset(
    context.workspaceId,
    defaults.timezone
  );
  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  return computeEmployeeAnalytics({
    ...dataset,
    dateRange,
    todayIso,
    hasHrPortalAccess: checkUserHrPortalAccess(user),
    canExportReports: context.confidentialBoundaries.canExportReports,
    filters: { departmentId, teamId },
  });
}

export async function queryEmployeeDetailAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  employeeId: string;
  dateRange: AnalyticsDateRange;
}): Promise<EmployeeDetailAnalyticsDTO> {
  const { user, context, employeeId, dateRange } = params;
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  const dataset = await loadWorkspaceEmployeeDataset(
    context.workspaceId,
    defaults.timezone
  );
  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  const summary = computeEmployeeAnalytics({
    ...dataset,
    dateRange,
    todayIso,
    hasHrPortalAccess: checkUserHrPortalAccess(user),
    canExportReports: context.confidentialBoundaries.canExportReports,
  });

  const employeeRow = summary.employees.find((e) => e.employeeId === employeeId);
  if (!employeeRow) {
    throw new AuthError(
      'Employee record not found in your workspace.',
      404
    );
  }

  return computeEmployeeDetailAnalytics({
    employeeRow,
    projects: dataset.projects,
    tasks: dataset.tasks,
    taskHistories: dataset.taskHistories,
    dateRange,
    todayIso,
  });
}
