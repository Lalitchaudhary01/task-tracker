import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { buildProjectScopeWhere, buildTaskScopeWhere, type AuthUser } from '@/lib/rbac';
import type {
  ProjectAccessRow,
  ProjectDtoRow,
  ProjectMemberDetail,
  ProjectSearchInput,
} from '../types/project.types';
import { computeProjectMemberDiff } from '../utils/project.utils';

export const PROJECT_DTO_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  ownerId: true,
  departmentId: true,
  department: { select: { name: true, workspaceId: true } },
  status: true,
  startDate: true,
  deadline: true,
  members: { select: { userId: true, projectRole: true } },
} satisfies Prisma.ProjectSelect;

export const PROJECT_ACCESS_SELECT = {
  id: true,
  code: true,
  name: true,
  ownerId: true,
  departmentId: true,
  status: true,
  department: { select: { workspaceId: true, name: true } },
  members: { select: { userId: true, projectRole: true } },
} satisfies Prisma.ProjectSelect;

export async function findProjectAccessById(
  projectId: string,
  workspaceId: string
): Promise<ProjectAccessRow | null> {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      department: { workspaceId },
    },
    select: PROJECT_ACCESS_SELECT,
  });
}

export async function findProjectDtoById(
  projectId: string,
  workspaceId: string
): Promise<ProjectDtoRow | null> {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      department: { workspaceId },
    },
    select: PROJECT_DTO_SELECT,
  });
}

export async function findProjectCodeExists(code: string): Promise<boolean> {
  const row = await prisma.project.findUnique({
    where: { code },
    select: { id: true },
  });
  return Boolean(row);
}

export async function resolveDepartmentForCreate(input: {
  workspaceId: string;
  isAdmin: boolean;
  actorDepartmentName: string;
  departmentId?: string;
  departmentName?: string;
}): Promise<{ id: string; name: string; workspaceId: string } | null> {
  const {
    workspaceId,
    isAdmin,
    actorDepartmentName,
    departmentId,
    departmentName,
  } = input;

  if (departmentId && isAdmin) {
    return prisma.department.findFirst({
      where: { id: departmentId, workspaceId },
      select: { id: true, name: true, workspaceId: true },
    });
  }

  if (isAdmin && !departmentName && actorDepartmentName === 'Admin') {
    return prisma.department.findFirst({
      where: { workspaceId, name: { not: 'Admin' } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, workspaceId: true },
    });
  }

  const targetName = isAdmin
    ? departmentName || actorDepartmentName
    : actorDepartmentName;

  return prisma.department.findFirst({
    where: { workspaceId, name: targetName },
    select: { id: true, name: true, workspaceId: true },
  });
}

export async function resolveDepartmentForUpdate(input: {
  workspaceId: string;
  isAdmin: boolean;
  departmentId?: string;
  departmentName?: string;
}): Promise<{ id: string; name: string } | null> {
  const { workspaceId, isAdmin, departmentId, departmentName } = input;
  if (!isAdmin) return null;

  if (departmentId) {
    return prisma.department.findFirst({
      where: { id: departmentId, workspaceId },
      select: { id: true, name: true },
    });
  }

  if (departmentName) {
    return prisma.department.findFirst({
      where: { name: departmentName, workspaceId },
      select: { id: true, name: true },
    });
  }

  return null;
}

export interface AssignableProjectUserRow {
  id: string;
  workspaceId: string;
  status: string;
  deletedAt: Date | null;
  role: { name: string; isAdmin: boolean };
}

export async function findUsersForProjectAssignment(
  userIds: string[],
  workspaceId: string
): Promise<AssignableProjectUserRow[]> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  return prisma.user.findMany({
    where: {
      id: { in: uniqueIds },
      workspaceId,
    },
    select: {
      id: true,
      workspaceId: true,
      status: true,
      deletedAt: true,
      role: { select: { name: true, isAdmin: true } },
    },
  });
}

export async function syncProjectMembersInTx(
  tx: Prisma.TransactionClient,
  projectId: string,
  ownerId: string,
  existingMembers: Array<{ userId: string; projectRole: string }>,
  nextMemberIds: string[]
): Promise<void> {
  const diff = computeProjectMemberDiff({
    ownerId,
    existingMembers,
    nextMemberIds,
  });

  await Promise.all([
    diff.removedUserIds.length > 0
      ? tx.projectMember.deleteMany({
          where: { projectId, userId: { in: diff.removedUserIds } },
        })
      : Promise.resolve(),
    diff.addedMembers.length > 0
      ? tx.projectMember.createMany({
          data: diff.addedMembers.map((m) => ({
            projectId,
            userId: m.userId,
            projectRole: m.projectRole,
          })),
          skipDuplicates: true,
        })
      : Promise.resolve(),
    diff.promoteOwnerUserId
      ? tx.projectMember.updateMany({
          where: { projectId, userId: diff.promoteOwnerUserId },
          data: { projectRole: 'OWNER' },
        })
      : Promise.resolve(),
    diff.demoteOwnerUserIds.length > 0
      ? tx.projectMember.updateMany({
          where: { projectId, userId: { in: diff.demoteOwnerUserIds } },
          data: { projectRole: 'MEMBER' },
        })
      : Promise.resolve(),
  ]);
}

export async function createProjectWithMembers(input: {
  code: string;
  name: string;
  description: string;
  ownerId: string;
  departmentId: string;
  status: string;
  startDate: string;
  deadline: string;
  memberIds: string[];
}): Promise<ProjectDtoRow> {
  return prisma.project.create({
    data: {
      code: input.code,
      name: input.name,
      description: input.description,
      ownerId: input.ownerId,
      departmentId: input.departmentId,
      status: input.status,
      startDate: input.startDate,
      deadline: input.deadline,
      members: {
        create: input.memberIds.map((memberId) => ({
          userId: memberId,
          projectRole: memberId === input.ownerId ? 'OWNER' : 'MEMBER',
        })),
      },
    },
    select: PROJECT_DTO_SELECT,
  });
}

export async function updateProjectAndSyncMembers(input: {
  projectId: string;
  nextOwnerId: string;
  existingMembers: Array<{ userId: string; projectRole: string }>;
  nextMemberIds?: string[];
  data: Prisma.ProjectUpdateInput;
}): Promise<ProjectDtoRow> {
  const { projectId, nextOwnerId, existingMembers, nextMemberIds, data } = input;

  if (nextMemberIds === undefined) {
    return prisma.project.update({
      where: { id: projectId },
      data,
      select: PROJECT_DTO_SELECT,
    });
  }

  return prisma.$transaction(async (tx) => {
    await syncProjectMembersInTx(
      tx,
      projectId,
      nextOwnerId,
      existingMembers,
      nextMemberIds
    );
    return tx.project.update({
      where: { id: projectId },
      data,
      select: PROJECT_DTO_SELECT,
    });
  });
}

export async function deleteProjectById(projectId: string): Promise<void> {
  await prisma.project.delete({ where: { id: projectId } });
}

export async function upsertMemberAndFetchProject(input: {
  projectId: string;
  userId: string;
  projectRole: string;
}): Promise<ProjectDtoRow> {
  return prisma.project.update({
    where: { id: input.projectId },
    data: {
      members: {
        upsert: {
          where: {
            projectId_userId: {
              projectId: input.projectId,
              userId: input.userId,
            },
          },
          update: { projectRole: input.projectRole },
          create: {
            userId: input.userId,
            projectRole: input.projectRole,
          },
        },
      },
    },
    select: PROJECT_DTO_SELECT,
  });
}

export async function removeMemberAndFetchProject(
  projectId: string,
  userId: string
): Promise<ProjectDtoRow> {
  return prisma.project.update({
    where: { id: projectId },
    data: {
      members: {
        deleteMany: { userId },
      },
    },
    select: PROJECT_DTO_SELECT,
  });
}

export async function findProjectMemberDetails(
  projectId: string
): Promise<ProjectMemberDetail[]> {
  const rows = await prisma.projectMember.findMany({
    where: { projectId },
    orderBy: [{ projectRole: 'asc' }, { assignedAt: 'asc' }],
    select: {
      projectRole: true,
      assignedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          roleTitle: true,
          status: true,
          avatarColor: true,
          initials: true,
          department: { select: { name: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    userId: row.user.id,
    name: row.user.name,
    email: row.user.email,
    roleTitle: row.user.roleTitle,
    departmentName: row.user.department.name,
    status: row.user.status,
    avatarColor: row.user.avatarColor,
    initials: row.user.initials,
    projectRole: row.projectRole,
    assignedAt: row.assignedAt.toISOString(),
  }));
}

const EXCLUDE_PERSONAL_DAILY_PROJECT: Prisma.ProjectWhereInput = {
  NOT: {
    AND: [{ name: 'My Daily Plan' }, { code: { startsWith: 'DAILY-' } }],
  },
};

export async function searchScopedProjects(
  user: AuthUser,
  filters: Required<
    Pick<ProjectSearchInput, 'page' | 'pageSize' | 'sortBy' | 'sortOrder'>
  > &
    Omit<ProjectSearchInput, 'page' | 'pageSize' | 'sortBy' | 'sortOrder'>
): Promise<{ rows: ProjectDtoRow[]; total: number }> {
  const baseScope = buildProjectScopeWhere(user);
  const query = filters.query?.trim();

  const where: Prisma.ProjectWhereInput = {
    AND: [
      baseScope,
      { department: { workspaceId: user.workspaceId } },
      EXCLUDE_PERSONAL_DAILY_PROJECT,
      ...(filters.status && filters.status !== 'all'
        ? [{ status: filters.status }]
        : []),
      ...(filters.departmentId ? [{ departmentId: filters.departmentId }] : []),
      ...(query
        ? [
            {
              OR: [
                { name: { contains: query, mode: 'insensitive' as const } },
                { code: { contains: query, mode: 'insensitive' as const } },
                { description: { contains: query, mode: 'insensitive' as const } },
              ],
            },
          ]
        : []),
    ],
  };

  const skip = (filters.page - 1) * filters.pageSize;

  const [rows, total] = await Promise.all([
    prisma.project.findMany({
      where,
      select: PROJECT_DTO_SELECT,
      orderBy: { [filters.sortBy]: filters.sortOrder },
      skip,
      take: filters.pageSize,
    }),
    prisma.project.count({ where }),
  ]);

  return { rows, total };
}

export async function aggregateProjectDashboardData(
  user: AuthUser,
  todayYmd: string
) {
  const projectScope: Prisma.ProjectWhereInput = {
    AND: [
      buildProjectScopeWhere(user),
      { department: { workspaceId: user.workspaceId } },
      EXCLUDE_PERSONAL_DAILY_PROJECT,
    ],
  };

  const taskScope: Prisma.TaskWhereInput = {
    AND: [
      buildTaskScopeWhere(user),
      { project: { department: { workspaceId: user.workspaceId } } },
    ],
  };

  const [
    statusGroups,
    deptGroups,
    departments,
    taskTotals,
    completedTasks,
    overdueTasks,
    recentProjects,
  ] = await Promise.all([
    prisma.project.groupBy({
      by: ['status'],
      where: projectScope,
      _count: { _all: true },
    }),
    prisma.project.groupBy({
      by: ['departmentId'],
      where: projectScope,
      _count: { _all: true },
    }),
    prisma.department.findMany({
      where: { workspaceId: user.workspaceId },
      select: { id: true, name: true },
    }),
    prisma.task.count({ where: taskScope }),
    prisma.task.count({
      where: {
        AND: [taskScope, { status: 'Completed' }],
      },
    }),
    prisma.task.count({
      where: {
        AND: [
          taskScope,
          { status: { not: 'Completed' } },
          { dueDate: { lt: todayYmd } },
        ],
      },
    }),
    prisma.project.findMany({
      where: projectScope,
      select: PROJECT_DTO_SELECT,
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
  ]);

  return {
    statusGroups,
    deptGroups,
    departments,
    taskTotals,
    completedTasks,
    overdueTasks,
    recentProjects,
  };
}
