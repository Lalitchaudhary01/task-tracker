import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { buildTaskScopeWhere, type AuthUser } from '@/lib/rbac';
import type { DbSlimTaskRow, DbTaskWithRelations } from '@/lib/serializers';
import { TASK_ATTACHMENT_METADATA_SELECT } from '../lib/attachments';
import type {
  PlannerTaskRow,
  ProjectForTaskAccess,
  TaskAccessRow,
  TaskSearchInput,
} from '../types/task.types';

export const TASK_DTO_INCLUDE = {
  attachments: {
    select: TASK_ATTACHMENT_METADATA_SELECT,
  },
  comments: {
    include: {
      author: {
        select: {
          name: true,
          loginRole: true,
          role: { select: { name: true } },
        },
      },
      replies: {
        include: {
          author: {
            select: {
              name: true,
              loginRole: true,
              role: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' as const },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  history: { orderBy: { timestamp: 'asc' as const } },
} satisfies Prisma.TaskInclude;

export const TASK_SLIM_SELECT = {
  id: true,
  code: true,
  title: true,
  description: true,
  projectId: true,
  assignedById: true,
  assigneeId: true,
  priority: true,
  status: true,
  startDate: true,
  dueDate: true,
  plannedDate: true,
  taskSource: true,
  completedAt: true,
  carriedForwardFromId: true,
  estimatedMinutes: true,
  plannerNotes: true,
  createdAt: true,
  _count: {
    select: {
      attachments: true,
      comments: true,
      history: true,
    },
  },
} satisfies Prisma.TaskSelect;

export const TASK_CREATE_RETURN_INCLUDE = {
  attachments: {
    select: TASK_ATTACHMENT_METADATA_SELECT,
  },
  history: { orderBy: { timestamp: 'asc' as const } },
} satisfies Prisma.TaskInclude;

const PROJECT_TASK_ACCESS_SELECT = {
  id: true,
  code: true,
  name: true,
  ownerId: true,
  departmentId: true,
  members: { select: { userId: true } },
} satisfies Prisma.ProjectSelect;

const TASK_ACCESS_SELECT = {
  id: true,
  code: true,
  title: true,
  projectId: true,
  assigneeId: true,
  assignedById: true,
  status: true,
  taskSource: true,
  completedAt: true,
  project: { select: PROJECT_TASK_ACCESS_SELECT },
} satisfies Prisma.TaskSelect;

export async function findTaskAccessById(
  taskId: string,
  workspaceId: string
): Promise<TaskAccessRow | null> {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      project: { department: { workspaceId } },
    },
    select: TASK_ACCESS_SELECT,
  });
}

export async function findTaskDtoWithAccessById(
  taskId: string,
  workspaceId: string
): Promise<{
  dto: DbTaskWithRelations;
  projectAccess: ProjectForTaskAccess;
} | null> {
  const row = await prisma.task.findFirst({
    where: {
      id: taskId,
      project: { department: { workspaceId } },
    },
    include: {
      ...TASK_DTO_INCLUDE,
      project: { select: PROJECT_TASK_ACCESS_SELECT },
    },
  });
  if (!row) return null;
  const { project: projectAccess, ...dto } = row;
  return { dto, projectAccess };
}

export async function findTaskDtoById(
  taskId: string,
  workspaceId: string
): Promise<DbTaskWithRelations | null> {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      project: { department: { workspaceId } },
    },
    include: TASK_DTO_INCLUDE,
  });
}

export async function findProjectForTaskAccess(
  projectId: string,
  workspaceId: string
): Promise<ProjectForTaskAccess | null> {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      department: { workspaceId },
    },
    select: PROJECT_TASK_ACCESS_SELECT,
  });
}

export async function findTaskCodesForProject(
  projectId: string
): Promise<Array<{ code: string }>> {
  return prisma.task.findMany({
    where: { projectId },
    select: { code: true },
  });
}

export async function findTaskCodeSeedForProject(
  projectId: string
): Promise<{ totalCount: number; recentCodes: string[] }> {
  const [row] = await prisma.$queryRaw<
    Array<{ totalCount: number; recentCodes: string[] | null }>
  >`
    SELECT
      (SELECT COUNT(*)::int FROM "Task" WHERE "projectId" = ${projectId}) AS "totalCount",
      COALESCE(
        ARRAY(
          SELECT "code"
          FROM "Task"
          WHERE "projectId" = ${projectId}
          ORDER BY "createdAt" DESC
          LIMIT 50
        ),
        ARRAY[]::text[]
      ) AS "recentCodes"
  `;
  return {
    totalCount: Number(row?.totalCount ?? 0),
    recentCodes: row?.recentCodes ?? [],
  };
}

export async function findAssignableUserInWorkspace(
  userId: string,
  workspaceId: string
): Promise<{
  id: string;
  name: string;
  status: string;
  deletedAt: Date | null;
} | null> {
  return prisma.user.findFirst({
    where: { id: userId, workspaceId },
    select: { id: true, name: true, status: true, deletedAt: true },
  });
}

async function resolvePersonalProjectCode(userId: string): Promise<string> {
  const candidates = [
    `DAILY-${userId.slice(-4).toUpperCase()}`,
    `DAILY-${userId.slice(-8).toUpperCase()}`,
    `DAILY-${userId.toUpperCase()}`,
  ];

  for (const code of candidates) {
    const clash = await prisma.project.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!clash) return code;
  }

  return `DAILY-${userId.slice(-4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
}

export async function findOrCreatePersonalProjectForUser(
  user: AuthUser,
  todayYmd: string
): Promise<{ project: ProjectForTaskAccess; created: boolean }> {
  const existing = await prisma.project.findFirst({
    where: {
      department: { workspaceId: user.workspaceId },
      ownerId: user.id,
      name: 'My Daily Plan',
    },
    select: PROJECT_TASK_ACCESS_SELECT,
  });

  if (existing) {
    return { project: existing, created: false };
  }

  const personalCode = await resolvePersonalProjectCode(user.id);

  const created = await prisma.project.create({
    data: {
      code: personalCode,
      name: 'My Daily Plan',
      description: 'Daily personal & self-assigned employee tasks.',
      ownerId: user.id,
      departmentId: user.departmentId,
      status: 'Active',
      startDate: todayYmd,
      deadline: `${todayYmd.slice(0, 4)}-12-31`,
      members: {
        create: [{ userId: user.id, projectRole: 'OWNER' }],
      },
    },
    select: PROJECT_TASK_ACCESS_SELECT,
  });

  return { project: created, created: true };
}

export async function createTaskWithRelations(data: {
  code: string;
  title: string;
  description: string;
  projectId: string;
  assignedById: string;
  assigneeId: string;
  priority: string;
  status: string;
  startDate: string;
  dueDate: string;
  plannedDate: string;
  taskSource: string;
  completedAt: Date | null;
  estimatedMinutes: number | null;
  plannerNotes: string;
  createdAt: string;
  historyAction: string;
  attachments: Array<{
    name: string;
    size: string;
    type: string;
    mimeType: string;
    hasFile: boolean;
    fileData: Uint8Array<ArrayBuffer> | null;
    uploadedAt: string;
    uploadedById: string;
  }>;
}): Promise<DbTaskWithRelations> {
  const created = await prisma.task.create({
    data: {
      code: data.code,
      title: data.title,
      description: data.description,
      projectId: data.projectId,
      assignedById: data.assignedById,
      assigneeId: data.assigneeId,
      priority: data.priority,
      status: data.status,
      startDate: data.startDate,
      dueDate: data.dueDate,
      plannedDate: data.plannedDate,
      taskSource: data.taskSource,
      completedAt: data.completedAt,
      estimatedMinutes: data.estimatedMinutes,
      plannerNotes: data.plannerNotes,
      createdAt: data.createdAt,
      attachments: {
        create: data.attachments,
      },
      history: {
        create: {
          actorId: data.assignedById,
          action: data.historyAction,
          timestamp: data.createdAt,
        },
      },
    },
    include: TASK_CREATE_RETURN_INCLUDE,
  });

  return {
    ...created,
    comments: [],
  };
}

export async function findTaskAttachmentIds(
  taskId: string
): Promise<string[]> {
  const rows = await prisma.taskAttachment.findMany({
    where: { taskId },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function updateTaskSlimReturn(input: {
  taskId: string;
  data: Prisma.TaskUncheckedUpdateInput;
}): Promise<DbSlimTaskRow> {
  return prisma.task.update({
    where: { id: input.taskId },
    data: input.data,
    select: TASK_SLIM_SELECT,
  });
}

export async function updateTaskWithOptionalAttachments(input: {
  taskId: string;
  data: Prisma.TaskUncheckedUpdateInput;
  attachmentsSync?: {
    retainedAttachmentIds: string[];
    newAttachmentsToCreate: Array<{
      taskId: string;
      name: string;
      size: string;
      type: string;
      mimeType: string;
      hasFile: boolean;
      fileData: Uint8Array<ArrayBuffer> | null;
      uploadedAt: string;
      uploadedById: string;
    }>;
  };
}): Promise<DbTaskWithRelations> {
  const { taskId, data, attachmentsSync } = input;

  if (!attachmentsSync) {
    return prisma.task.update({
      where: { id: taskId },
      data,
      include: TASK_DTO_INCLUDE,
    });
  }

  return prisma.$transaction(async (tx) => {
    await tx.taskAttachment.deleteMany({
      where: {
        taskId,
        ...(attachmentsSync.retainedAttachmentIds.length > 0
          ? { id: { notIn: attachmentsSync.retainedAttachmentIds } }
          : {}),
      },
    });
    if (attachmentsSync.newAttachmentsToCreate.length > 0) {
      await tx.taskAttachment.createMany({
        data: attachmentsSync.newAttachmentsToCreate,
      });
    }
    return tx.task.update({
      where: { id: taskId },
      data,
      include: TASK_DTO_INCLUDE,
    });
  });
}

export async function deleteTaskById(taskId: string): Promise<void> {
  await prisma.task.delete({ where: { id: taskId } });
}

export async function findCommentAccessById(
  commentId: string,
  taskId: string,
  workspaceId: string
) {
  return prisma.taskComment.findFirst({
    where: {
      id: commentId,
      taskId,
      task: { project: { department: { workspaceId } } },
    },
    select: {
      id: true,
      authorId: true,
      taskId: true,
      task: { select: TASK_ACCESS_SELECT },
    },
  });
}

export async function createCommentReplyAndFetchTask(input: {
  taskId: string;
  commentId: string;
  authorId: string;
  content: string;
  timestamp: string;
}): Promise<DbTaskWithRelations> {
  return prisma.task.update({
    where: { id: input.taskId },
    data: {
      comments: {
        update: {
          where: { id: input.commentId },
          data: {
            replies: {
              create: {
                authorId: input.authorId,
                content: input.content,
                createdAt: input.timestamp,
              },
            },
          },
        },
      },
      history: {
        create: {
          actorId: input.authorId,
          action: 'Replied to Admin note',
          timestamp: input.timestamp,
        },
      },
    },
    include: TASK_DTO_INCLUDE,
  });
}

export async function removeTaskAttachmentAndFetchTask(input: {
  taskId: string;
  attachmentId: string;
  actorId: string;
  removedFileName: string;
  timestamp: string;
}): Promise<DbTaskWithRelations> {
  return prisma.task.update({
    where: { id: input.taskId },
    data: {
      attachments: {
        deleteMany: { id: input.attachmentId },
      },
      history: {
        create: {
          actorId: input.actorId,
          action: `Removed attachment: ${input.removedFileName}`,
          timestamp: input.timestamp,
        },
      },
    },
    include: TASK_DTO_INCLUDE,
  });
}

export async function findTaskAttachmentMetadataById(
  taskId: string,
  attachmentId: string
): Promise<{ id: string; name: string } | null> {
  return prisma.taskAttachment.findFirst({
    where: { id: attachmentId, taskId },
    select: { id: true, name: true },
  });
}

export async function findCarryForwardSources(
  taskIds: string[],
  userId: string,
  workspaceId: string
) {
  return prisma.task.findMany({
    where: {
      id: { in: taskIds },
      assigneeId: userId,
      project: { department: { workspaceId } },
    },
    select: {
      id: true,
      code: true,
      title: true,
      description: true,
      projectId: true,
      assignedById: true,
      assigneeId: true,
      priority: true,
      status: true,
      startDate: true,
      dueDate: true,
      plannedDate: true,
      taskSource: true,
      estimatedMinutes: true,
      plannerNotes: true,
      createdAt: true,
      project: { select: { id: true, code: true } },
    },
  });
}

export async function findCarryForwardConflictsAndCodes(
  userId: string,
  targetDate: string,
  eligibleTaskIds: string[],
  projectIds: string[]
) {
  const [existingCarried, existingCodesRows] = await Promise.all([
    prisma.task.findMany({
      where: {
        assigneeId: userId,
        plannedDate: targetDate,
        carriedForwardFromId: { in: eligibleTaskIds },
      },
      select: { carriedForwardFromId: true },
    }),
    prisma.task.findMany({
      where: { projectId: { in: projectIds } },
      select: { projectId: true, code: true },
    }),
  ]);
  return { existingCarried, existingCodesRows };
}

export async function executeCarryForwardBatchInTx(
  actorId: string,
  timestamp: string,
  targetDate: string,
  items: Array<{
    sourceId: string;
    code: string;
    title: string;
    description: string;
    projectId: string;
    priority: string;
    estimatedMinutes: number | null;
    plannerNotes: string;
    createdAt: string;
    prevDate: string;
  }>
): Promise<DbTaskWithRelations[]> {
  return prisma.$transaction(async (tx) => {
    const createdRows = await Promise.all(
      items.map((item) =>
        tx.task.create({
          data: {
            code: item.code,
            title: item.title,
            description: item.description,
            projectId: item.projectId,
            assignedById: actorId,
            assigneeId: actorId,
            priority: item.priority,
            status: 'Todo',
            startDate: targetDate,
            dueDate: targetDate,
            plannedDate: targetDate,
            taskSource: 'SELF_ASSIGNED',
            carriedForwardFromId: item.sourceId,
            estimatedMinutes: item.estimatedMinutes,
            plannerNotes: item.plannerNotes,
            createdAt: item.createdAt,
            history: {
              create: {
                actorId,
                action: `Carried forward from ${item.prevDate} to ${targetDate}`,
                timestamp,
              },
            },
          },
          include: TASK_DTO_INCLUDE,
        })
      )
    );

    if (createdRows.length > 0) {
      await tx.taskHistory.createMany({
        data: createdRows.map((created, idx) => ({
          taskId: items[idx].sourceId,
          actorId,
          action: `Carried forward (${created.code}) to ${targetDate}`,
          timestamp,
        })),
      });
    }

    return createdRows;
  });
}

export async function findPlannerSummaryData(
  employeeId: string,
  workspaceId: string
): Promise<{
  targetUser: { id: string; name: string } | null;
  tasks: PlannerTaskRow[];
}> {
  const [targetUser, tasks] = await Promise.all([
    prisma.user.findFirst({
      where: { id: employeeId, workspaceId, deletedAt: null },
      select: { id: true, name: true },
    }),
    prisma.task.findMany({
      where: {
        assigneeId: employeeId,
        project: { department: { workspaceId } },
      },
      select: {
        id: true,
        status: true,
        taskSource: true,
        assignedById: true,
        assigneeId: true,
        startDate: true,
        dueDate: true,
        plannedDate: true,
        carriedForwardFromId: true,
        completedAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 400,
    }),
  ]);

  return { targetUser, tasks };
}

export async function searchScopedTasks(
  user: AuthUser,
  filters: Required<
    Pick<TaskSearchInput, 'page' | 'pageSize' | 'sortBy' | 'sortOrder'>
  > &
    Omit<TaskSearchInput, 'page' | 'pageSize' | 'sortBy' | 'sortOrder'>
): Promise<{ rows: DbTaskWithRelations[]; total: number }> {
  const baseScope = buildTaskScopeWhere(user);
  const query = filters.query?.trim();

  const where: Prisma.TaskWhereInput = {
    AND: [
      baseScope,
      { project: { department: { workspaceId: user.workspaceId } } },
      ...(filters.status && filters.status !== 'all'
        ? [{ status: filters.status }]
        : []),
      ...(filters.priority && filters.priority !== 'all'
        ? [{ priority: filters.priority }]
        : []),
      ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
      ...(filters.assigneeId ? [{ assigneeId: filters.assigneeId }] : []),
      ...(filters.taskSource && filters.taskSource !== 'all'
        ? [{ taskSource: filters.taskSource }]
        : []),
      ...(query
        ? [
            {
              OR: [
                { title: { contains: query, mode: 'insensitive' as const } },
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
    prisma.task.findMany({
      where,
      include: TASK_DTO_INCLUDE,
      orderBy: { [filters.sortBy]: filters.sortOrder },
      skip,
      take: filters.pageSize,
    }),
    prisma.task.count({ where }),
  ]);

  return { rows, total };
}

export async function aggregateTaskDashboardSummary(
  user: AuthUser,
  todayYmd: string
) {
  const scope: Prisma.TaskWhereInput = {
    AND: [
      buildTaskScopeWhere(user),
      { project: { department: { workspaceId: user.workspaceId } } },
    ],
  };

  const [statusGroups, priorityGroups, overdueTasks, recentTasks] =
    await Promise.all([
      prisma.task.groupBy({
        by: ['status'],
        where: scope,
        _count: { _all: true },
      }),
      prisma.task.groupBy({
        by: ['priority'],
        where: scope,
        _count: { _all: true },
      }),
      prisma.task.count({
        where: {
          AND: [scope, { status: { not: 'Completed' } }, { dueDate: { lt: todayYmd } }],
        },
      }),
      prisma.task.findMany({
        where: scope,
        include: TASK_DTO_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
    ]);

  return { statusGroups, priorityGroups, overdueTasks, recentTasks };
}

export async function findWorkspaceNoteForAccess(
  noteId: string,
  workspaceId: string
) {
  return prisma.workspaceNote.findFirst({
    where: {
      id: noteId,
      author: { workspaceId },
    },
    select: {
      id: true,
      authorId: true,
      projectId: true,
      taskId: true,
      mentionedUserId: true,
    },
  });
}

export async function createWorkspaceNoteRecord(data: {
  title: string;
  content: string;
  projectId: string | null;
  taskId: string | null;
  mentionedUserId: string | null;
  authorId: string;
  pinned: boolean;
  updatedAt: string;
}) {
  return prisma.workspaceNote.create({
    data,
    include: { author: { select: { loginRole: true } } },
  });
}

export async function updateWorkspaceNoteRecord(
  noteId: string,
  data: Prisma.WorkspaceNoteUpdateInput
) {
  return prisma.workspaceNote.update({
    where: { id: noteId },
    data,
    include: { author: { select: { loginRole: true } } },
  });
}

export async function deleteWorkspaceNoteRecord(noteId: string): Promise<void> {
  await prisma.workspaceNote.delete({ where: { id: noteId } });
}
