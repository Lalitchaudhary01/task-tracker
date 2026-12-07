import { prisma } from '@/lib/prisma';
import {
  buildProjectScopeWhere,
  buildTaskScopeWhere,
  type AuthUser,
} from '@/lib/rbac';

export async function findAuthorizedTasksReportData(user: AuthUser) {
  return Promise.all([
    prisma.project.findMany({
      where: buildProjectScopeWhere(user),
      select: {
        id: true,
        name: true,
        ownerId: true,
        departmentId: true,
        members: { select: { userId: true } },
      },
    }),
    prisma.task.findMany({
      where: buildTaskScopeWhere(user),
      select: {
        id: true,
        code: true,
        title: true,
        projectId: true,
        assigneeId: true,
        assignedById: true,
        priority: true,
        status: true,
        dueDate: true,
        assignee: { select: { name: true } },
        assignedBy: { select: { name: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { code: 'asc' }],
    }),
  ]);
}
