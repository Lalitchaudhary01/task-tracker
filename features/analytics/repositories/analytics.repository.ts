import { prisma } from '@/lib/prisma';
import {
  buildProjectScopeWhere,
  buildTaskScopeWhere,
  type AuthUser,
} from '@/lib/rbac';

export async function findAnalyticsWorkspaceSnapshot(user: AuthUser) {
  return Promise.all([
    prisma.project.findMany({
      where: buildProjectScopeWhere(user),
      select: {
        id: true,
        code: true,
        name: true,
        ownerId: true,
        departmentId: true,
        status: true,
        deadline: true,
        department: { select: { name: true } },
        members: { select: { userId: true } },
      },
    }),
    prisma.task.findMany({
      where: buildTaskScopeWhere(user),
      select: {
        id: true,
        projectId: true,
        assigneeId: true,
        assignedById: true,
        status: true,
        priority: true,
        dueDate: true,
      },
    }),
    prisma.user.findMany({
      where: {
        workspaceId: user.workspaceId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        status: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
      },
    }),
  ]);
}
