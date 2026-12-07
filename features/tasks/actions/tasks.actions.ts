'use server';

import { prisma } from '@/lib/prisma';
import {
  addTaskAttachmentSchema,
  addTaskCommentReplySchema,
  addTaskCommentSchema,
  createTaskSchema,
  entityIdSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from '../schemas/tasks.schemas';
import {
  canAccessProject,
  canAccessTask,
  canCreateSelfAssignedTask,
  canDeleteOwnedTask,
  canEditTaskDetails,
  getActionErrorMessage,
  hasPermission,
  invalidateAuthCache,
  isUserAssignable,
  requireAuth,
} from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { TASK_ATTACHMENT_METADATA_SELECT } from '../lib/attachments';
import { parseAttachmentPayloadBytes } from '../lib/attachment-server';
import type {
  ActionResult,
  Attachment,
  Priority,
  Task,
  TaskStatus,
} from '@/types';

const TASK_INCLUDE = {
  attachments: {
    select: TASK_ATTACHMENT_METADATA_SELECT,
  },
  comments: {
    include: {
      author: { select: { name: true, loginRole: true, role: { select: { name: true } } } },
      replies: {
        include: {
          author: { select: { name: true, loginRole: true, role: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'asc' as const },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  history: { orderBy: { timestamp: 'asc' as const } },
};

export interface CreateTaskInputAction {
  title: string;
  description: string;
  projectId: string;
  assigneeId: string;
  priority: Priority;
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  plannedDate?: string | null;
  estimatedMinutes?: number | null;
  plannerNotes?: string;
  attachments: Attachment[];
}

export async function createTaskAction(
  input: CreateTaskInputAction
): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();
    if (!canCreateSelfAssignedTask(user)) {
      return {
        ok: false,
        error: 'Forbidden: you do not have permission to create tasks.',
      };
    }

    const parsed = createTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Task title is required.',
      };
    }

    const title = parsed.data.title;
    const canAssignOthers = hasPermission(user, 'tasks.assign');

    if (
      !canAssignOthers &&
      parsed.data.assigneeId &&
      parsed.data.assigneeId !== user.id
    ) {
      return {
        ok: false,
        error: 'Forbidden: you can only create self-assigned tasks for yourself.',
      };
    }

    let targetProjectId = parsed.data.projectId;
    if (targetProjectId === '__personal__') {
      const personalCode = `DAILY-${user.id.slice(-4).toUpperCase()}`;
      const existingPersonal = await prisma.project.findFirst({
        where: {
          OR: [
            { code: personalCode },
            { ownerId: user.id, name: 'My Daily Plan' },
          ],
        },
        select: { id: true },
      });
      if (existingPersonal) {
        targetProjectId = existingPersonal.id;
      } else {
        const today = nowIsoLocal().slice(0, 10);
        const createdPersonal = await prisma.project.create({
          data: {
            code: personalCode,
            name: 'My Daily Plan',
            description: 'Daily personal & self-assigned employee tasks.',
            ownerId: user.id,
            departmentId: user.departmentId,
            status: 'Active',
            startDate: today,
            deadline: `${today.slice(0, 4)}-12-31`,
            createdAt: nowIsoLocal(),
            members: {
              create: [{ userId: user.id, projectRole: 'OWNER' }],
            },
          },
          select: { id: true },
        });
        targetProjectId = createdPersonal.id;
        invalidateAuthCache(user.id);
      }
    }

    const [project, existingProjectTasks] = await Promise.all([
      prisma.project.findUnique({
        where: { id: targetProjectId },
        include: { members: { select: { userId: true } } },
      }),
      prisma.task.findMany({
        where: { projectId: targetProjectId },
        select: { code: true },
      }),
    ]);
    if (!project) {
      return { ok: false, error: 'Project not found.' };
    }

    const allowed =
      project.ownerId === user.id ||
      canAccessProject(user, {
        id: project.id,
        ownerId: project.ownerId,
        departmentId: project.departmentId,
        memberIds: project.members.map((m) => m.userId),
      });
    if (!allowed) {
      return { ok: false, error: 'Forbidden: project outside your scope.' };
    }

    const projectAssigneeIds = new Set<string>([
      project.ownerId,
      ...project.members.map((m) => m.userId),
    ]);
    const assigneeId = canAssignOthers
      ? input.assigneeId ||
        (projectAssigneeIds.has(user.id) ? user.id : project.ownerId)
      : user.id;

    if (canAssignOthers && !projectAssigneeIds.has(assigneeId)) {
      return {
        ok: false,
        error: 'Selected assignee must be assigned to this project first.',
      };
    }

    const assigneeRecord = await prisma.user.findUnique({
      where: { id: assigneeId },
      select: { id: true, status: true, deletedAt: true },
    });
    if (!isUserAssignable(assigneeRecord)) {
      return {
        ok: false,
        error: 'Inactive or deleted employees cannot be assigned new tasks.',
      };
    }

    const existingCodes = new Set(existingProjectTasks.map((t) => t.code));
    let nextSeq = 101 + existingProjectTasks.length;
    let code = `${project.code}-${nextSeq}`;
    while (existingCodes.has(code)) {
      nextSeq += 1;
      code = `${project.code}-${nextSeq}`;
    }

    const timestamp = nowIsoLocal();
    const taskSource =
      user.roleName === 'EMPLOYEE' || (!canAssignOthers && assigneeId === user.id)
        ? 'SELF_ASSIGNED'
        : 'ADMIN_ASSIGNED';
    const initialStatus = parsed.data.status || 'Todo';
    const resolvedPlannedDate = parsed.data.plannedDate ?? (parsed.data.startDate || timestamp.slice(0, 10));

    const preparedAttachments: Array<{
      name: string;
      size: string;
      type: string;
      mimeType: string;
      hasFile: boolean;
      fileData: Uint8Array<ArrayBuffer> | null;
      uploadedAt: string;
      uploadedById: string;
    }> = [];
    for (const att of parsed.data.attachments ?? []) {
      const parsedBytes = parseAttachmentPayloadBytes({
        name: att.name,
        size: att.size,
        mimeType: att.mimeType,
        dataBase64: att.dataBase64,
      });
      if (!parsedBytes.ok) {
        return { ok: false, error: parsedBytes.error };
      }
      preparedAttachments.push({
        name: parsedBytes.cleanName,
        size: parsedBytes.resolvedSize,
        type: att.type,
        mimeType: parsedBytes.resolvedMime,
        hasFile: parsedBytes.hasFile,
        fileData: parsedBytes.fileData,
        uploadedAt: att.uploadedAt || timestamp.slice(0, 10),
        uploadedById: user.id,
      });
    }

    const created = await prisma.task.create({
      data: {
        code,
        title,
        description: parsed.data.description.trim(),
        projectId: project.id,
        assignedById: user.id,
        assigneeId,
        priority: parsed.data.priority || 'Medium',
        status: initialStatus,
        startDate: parsed.data.startDate,
        dueDate: parsed.data.dueDate || parsed.data.startDate,
        plannedDate: resolvedPlannedDate,
        taskSource,
        completedAt: initialStatus === 'Completed' ? new Date() : null,
        estimatedMinutes: parsed.data.estimatedMinutes ?? null,
        plannerNotes: parsed.data.plannerNotes?.trim() ?? '',
        createdAt: timestamp,
        attachments: {
          create: preparedAttachments,
        },
        history: {
          create: {
            actorId: user.id,
            action: `Created ${taskSource === 'SELF_ASSIGNED' ? 'self-assigned ' : ''}task (${initialStatus})`,
            timestamp,
          },
        },
      },
      include: TASK_INCLUDE,
    });

    await Promise.all([
      assigneeId !== user.id
        ? prisma.notification.create({
            data: {
              userId: assigneeId,
              title: `Task assigned: ${created.code}`,
              message: `${user.name} assigned "${created.title}" to you.`,
              timestamp,
              read: false,
              link: '/dashboard/tasks',
              targetId: created.id,
              targetType: 'task',
            },
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'TASK_CREATED',
        targetType: 'TASK',
        targetId: created.id,
        targetLabel: `${created.code} · ${created.title}`,
        metadata: { projectId: project.id, assigneeId, taskSource },
      }),
    ]);

    invalidateAuthCache(assigneeId);
    return { ok: true, data: serializeTask(created) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create task.'),
    };
  }
}

export async function updateTaskAction(
  taskId: string,
  updates: Partial<{
    title: string;
    description: string;
    projectId: string;
    assigneeId: string;
    priority: Priority;
    status: TaskStatus;
    startDate: string;
    dueDate: string;
    plannedDate: string | null;
    estimatedMinutes: number | null;
    plannerNotes: string;
    attachments: Attachment[];
  }>
): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(taskId);
    const parsedUpdates = updateTaskSchema.safeParse(updates);
    if (!parsedId.success || !parsedUpdates.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsedUpdates.error?.issues[0]?.message ??
          'Invalid task update payload.',
      };
    }

    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: { include: { members: { select: { userId: true } } } },
      },
    });
    if (!existing) {
      return { ok: false, error: 'Task not found.' };
    }

    const existingProjectTarget = {
      id: existing.project.id,
      ownerId: existing.project.ownerId,
      departmentId: existing.project.departmentId,
      memberIds: existing.project.members.map((m) => m.userId),
    };
    const taskTarget = {
      id: existing.id,
      projectId: existing.projectId,
      assigneeId: existing.assigneeId,
      assignedById: existing.assignedById,
      taskSource: existing.taskSource,
    };

    const allowed = canAccessTask(user, taskTarget, existingProjectTarget);
    if (!allowed) {
      return { ok: false, error: 'Forbidden: task outside your scope.' };
    }

    const hasDetailChanges =
      updates.title !== undefined ||
      updates.description !== undefined ||
      updates.projectId !== undefined ||
      updates.assigneeId !== undefined ||
      updates.priority !== undefined ||
      updates.startDate !== undefined ||
      updates.dueDate !== undefined ||
      updates.plannedDate !== undefined ||
      updates.estimatedMinutes !== undefined ||
      updates.plannerNotes !== undefined ||
      updates.attachments !== undefined;

    if (hasDetailChanges) {
      if (!canEditTaskDetails(user, taskTarget, existingProjectTarget)) {
        return {
          ok: false,
          error:
            'Forbidden: tasks assigned by Admin or managers cannot be edited.',
        };
      }
    } else if (updates.status !== undefined) {
      const canStatus =
        canEditTaskDetails(user, taskTarget, existingProjectTarget) ||
        (hasPermission(user, 'tasks.update_status') &&
          (user.roleName !== 'EMPLOYEE' || existing.assigneeId === user.id));
      if (!canStatus) {
        return {
          ok: false,
          error: 'Forbidden: missing permission to update task status.',
        };
      }
    }

    if (
      updates.assigneeId !== undefined &&
      updates.assigneeId !== existing.assigneeId &&
      !hasPermission(user, 'tasks.assign')
    ) {
      return { ok: false, error: 'Forbidden: missing tasks.assign permission.' };
    }

    let targetProject = existing.project;
    if (updates.projectId && updates.projectId !== existing.projectId) {
      const nextProj = await prisma.project.findUnique({
        where: { id: updates.projectId },
        include: { members: { select: { userId: true } } },
      });
      if (!nextProj) {
        return { ok: false, error: 'Selected project not found.' };
      }
      const canAccessNextProject = canAccessProject(user, {
        id: nextProj.id,
        ownerId: nextProj.ownerId,
        departmentId: nextProj.departmentId,
        memberIds: nextProj.members.map((m) => m.userId),
      });
      if (!canAccessNextProject) {
        return { ok: false, error: 'Forbidden: target project outside your scope.' };
      }
      targetProject = nextProj;
    }

    const nextAssigneeId = updates.assigneeId ?? existing.assigneeId;
    if (
      (updates.assigneeId !== undefined && updates.assigneeId !== existing.assigneeId) ||
      (updates.projectId !== undefined && updates.projectId !== existing.projectId)
    ) {
      const targetProjectAssigneeIds = new Set<string>([
        targetProject.ownerId,
        ...targetProject.members.map((m) => m.userId),
      ]);
      if (!targetProjectAssigneeIds.has(nextAssigneeId)) {
        return {
          ok: false,
          error: 'Assignee must be an assigned member of the selected project.',
        };
      }
      if (updates.assigneeId !== undefined && updates.assigneeId !== existing.assigneeId) {
        const nextAssigneeRecord = await prisma.user.findUnique({
          where: { id: nextAssigneeId },
          select: { id: true, status: true, deletedAt: true },
        });
        if (!isUserAssignable(nextAssigneeRecord)) {
          return {
            ok: false,
            error: 'Inactive or deleted employees cannot be assigned tasks.',
          };
        }
      }
    }

    const timestamp = nowIsoLocal();
    const notes: string[] = [];
    if (updates.status && updates.status !== existing.status) {
      notes.push(`Status changed from ${existing.status} to ${updates.status}`);
    }
    if (updates.assigneeId && updates.assigneeId !== existing.assigneeId) {
      notes.push('Task reassigned');
    }

    const existingAttachmentRows =
      updates.attachments !== undefined
        ? await prisma.taskAttachment.findMany({
            where: { taskId },
            select: { id: true },
          })
        : [];
    const existingAttachmentIds = new Set(existingAttachmentRows.map((a) => a.id));

    const retainedAttachmentIds: string[] = [];
    const newAttachmentsToCreate: Array<{
      taskId: string;
      name: string;
      size: string;
      type: string;
      mimeType: string;
      hasFile: boolean;
      fileData: Uint8Array<ArrayBuffer> | null;
      uploadedAt: string;
      uploadedById: string;
    }> = [];

    if (updates.attachments !== undefined) {
      for (const att of updates.attachments) {
        if (att.id && existingAttachmentIds.has(att.id) && !att.dataBase64) {
          retainedAttachmentIds.push(att.id);
          continue;
        }
        const parsedBytes = parseAttachmentPayloadBytes({
          name: att.name,
          size: att.size,
          mimeType: att.mimeType,
          dataBase64: att.dataBase64,
        });
        if (!parsedBytes.ok) {
          return { ok: false, error: parsedBytes.error };
        }
        newAttachmentsToCreate.push({
          taskId,
          name: parsedBytes.cleanName,
          size: parsedBytes.resolvedSize,
          type: att.type,
          mimeType: parsedBytes.resolvedMime,
          hasFile: parsedBytes.hasFile,
          fileData: parsedBytes.fileData,
          uploadedAt: att.uploadedAt || timestamp.slice(0, 10),
          uploadedById: user.id,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (updates.attachments !== undefined) {
        await tx.taskAttachment.deleteMany({
          where: {
            taskId,
            ...(retainedAttachmentIds.length > 0
              ? { id: { notIn: retainedAttachmentIds } }
              : {}),
          },
        });
        if (newAttachmentsToCreate.length > 0) {
          await tx.taskAttachment.createMany({
            data: newAttachmentsToCreate,
          });
        }
      }

      return tx.task.update({
        where: { id: taskId },
        data: {
          ...(updates.title !== undefined && { title: updates.title.trim() }),
          ...(updates.description !== undefined && {
            description: updates.description.trim(),
          }),
          ...(updates.projectId !== undefined && { projectId: updates.projectId }),
          ...(updates.assigneeId !== undefined && { assigneeId: updates.assigneeId }),
          ...(updates.priority !== undefined && { priority: updates.priority }),
          ...(updates.status !== undefined && {
            status: updates.status,
            completedAt:
              updates.status === 'Completed'
                ? existing.completedAt ?? new Date()
                : null,
          }),
          ...(updates.startDate !== undefined && { startDate: updates.startDate }),
          ...(updates.dueDate !== undefined && { dueDate: updates.dueDate }),
          ...(updates.plannedDate !== undefined && {
            plannedDate: updates.plannedDate,
          }),
          ...(updates.estimatedMinutes !== undefined && {
            estimatedMinutes: updates.estimatedMinutes,
          }),
          ...(updates.plannerNotes !== undefined && {
            plannerNotes: updates.plannerNotes.trim(),
          }),
          history: {
            create: {
              actorId: user.id,
              action: notes.length > 0 ? notes.join(' · ') : 'Updated task details',
              timestamp,
            },
          },
        },
        include: TASK_INCLUDE,
      });
    });

    const reassigned = Boolean(
      updates.assigneeId &&
        updates.assigneeId !== existing.assigneeId &&
        updates.assigneeId !== user.id
    );

    await Promise.all([
      reassigned && updates.assigneeId
        ? prisma.notification.create({
            data: {
              userId: updates.assigneeId,
              title: `Task reassigned: ${updated.code}`,
              message: `${user.name} assigned "${updated.title}" to you.`,
              timestamp,
              read: false,
              link: '/dashboard/tasks',
              targetId: updated.id,
              targetType: 'task',
            },
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'TASK_UPDATED',
        targetType: 'TASK',
        targetId: updated.id,
        targetLabel: `${updated.code} · ${updated.title}`,
      }),
    ]);

    if (updates.assigneeId && updates.assigneeId !== existing.assigneeId) {
      invalidateAuthCache();
    }

    return { ok: true, data: serializeTask(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update task.'),
    };
  }
}

export async function updateTaskStatusAction(
  taskId: string,
  status: TaskStatus
): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();
    if (!hasPermission(user, 'tasks.update_status')) {
      return {
        ok: false,
        error: 'Forbidden: missing required permission (tasks.update_status).',
      };
    }

    const parsedStatus = updateTaskStatusSchema.safeParse({ taskId, status });
    if (!parsedStatus.success) {
      return {
        ok: false,
        error: parsedStatus.error.issues[0]?.message ?? 'Invalid task status update.',
      };
    }

    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: { include: { members: { select: { userId: true } } } },
      },
    });
    if (!existing) {
      return { ok: false, error: 'Task not found.' };
    }

    const allowed = canAccessTask(
      user,
      {
        id: existing.id,
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        assignedById: existing.assignedById,
      },
      {
        id: existing.project.id,
        ownerId: existing.project.ownerId,
        departmentId: existing.project.departmentId,
        memberIds: existing.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return { ok: false, error: 'Forbidden: task outside your scope.' };
    }

    if (user.roleName === 'EMPLOYEE' && existing.assigneeId !== user.id) {
      return {
        ok: false,
        error: 'Forbidden: employees can only update status on their own assigned tasks.',
      };
    }

    const timestamp = nowIsoLocal();
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === 'Completed' ? new Date() : null,
        history: {
          create: {
            actorId: user.id,
            action: `Status moved to ${status}`,
            timestamp,
          },
        },
      },
      include: TASK_INCLUDE,
    });

    await recordAuditLog({
      actor: user,
      action: 'TASK_STATUS_CHANGED',
      targetType: 'TASK',
      targetId: updated.id,
      targetLabel: `${updated.code} · ${updated.title}`,
      metadata: { from: existing.status, to: status },
    });

    return { ok: true, data: serializeTask(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update task status.'),
    };
  }
}

export async function deleteTaskAction(taskId: string): Promise<ActionResult> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(taskId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid task ID.' };
    }

    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: { include: { members: { select: { userId: true } } } },
      },
    });
    if (!existing) {
      return { ok: false, error: 'Task not found.' };
    }

    const allowed = canDeleteOwnedTask(
      user,
      {
        id: existing.id,
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        assignedById: existing.assignedById,
        taskSource: existing.taskSource,
      },
      {
        id: existing.project.id,
        ownerId: existing.project.ownerId,
        departmentId: existing.project.departmentId,
        memberIds: existing.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return {
        ok: false,
        error:
          'Forbidden: tasks assigned by Admin or managers cannot be deleted.',
      };
    }

    await Promise.all([
      prisma.task.delete({ where: { id: taskId } }),
      recordAuditLog({
        actor: user,
        action: 'TASK_DELETED',
        targetType: 'TASK',
        targetId: existing.id,
        targetLabel: `${existing.code} · ${existing.title}`,
      }),
    ]);

    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete task.'),
    };
  }
}

export async function addTaskCommentAction(input: {
  taskId: string;
  content: string;
  kind?: 'comment' | 'admin_note';
  targetUserId?: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return {
        ok: false,
        error: 'Forbidden: Viewer accounts are read-only and cannot add comments.',
      };
    }

    const parsedComment = addTaskCommentSchema.safeParse(input);
    if (!parsedComment.success) {
      return {
        ok: false,
        error: parsedComment.error.issues[0]?.message ?? 'Comment content cannot be empty.',
      };
    }

    const content = parsedComment.data.content;

    const task = await prisma.task.findUnique({
      where: { id: input.taskId },
      include: {
        project: { include: { members: { select: { userId: true } } } },
      },
    });
    if (!task) {
      return { ok: false, error: 'Task not found.' };
    }

    const allowed = canAccessTask(
      user,
      {
        id: task.id,
        projectId: task.projectId,
        assigneeId: task.assigneeId,
        assignedById: task.assignedById,
      },
      {
        id: task.project.id,
        ownerId: task.project.ownerId,
        departmentId: task.project.departmentId,
        memberIds: task.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return { ok: false, error: 'Forbidden: cannot comment on unauthorized task.' };
    }

    const targetId = input.targetUserId || task.assigneeId;
    const resolvedKind =
      input.kind === 'admin_note' && user.isAdmin ? 'admin_note' : 'comment';
    const timestamp = nowIsoLocal();

    const updated = await prisma.task.update({
      where: { id: task.id },
      data: {
        comments: {
          create: {
            authorId: user.id,
            content,
            kind: resolvedKind,
            targetUserId: targetId,
            createdAt: timestamp,
          },
        },
        history: {
          create: {
            actorId: user.id,
            action:
              resolvedKind === 'admin_note'
                ? 'Added Admin change note'
                : 'Added task comment',
            timestamp,
          },
        },
      },
      include: TASK_INCLUDE,
    });

    if (targetId && targetId !== user.id) {
      await prisma.notification.create({
        data: {
          userId: targetId,
          title:
            resolvedKind === 'admin_note'
              ? `Admin note on ${task.code}`
              : `New comment on ${task.code}`,
          message: content.slice(0, 120),
          timestamp,
          read: false,
          link: '/dashboard/tasks',
          targetId: task.id,
          targetType: 'task',
        },
      });
    }

    await recordAuditLog({
      actor: user,
      action: 'TASK_COMMENT_ADDED',
      targetType: 'TASK',
      targetId: task.id,
      targetLabel: `${task.code} · ${task.title}`,
      metadata: { targetUserId: targetId, kind: resolvedKind },
    });

    return { ok: true, data: serializeTask(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to post task comment.'),
    };
  }
}

export async function addTaskCommentReplyAction(input: {
  taskId: string;
  commentId: string;
  content: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return {
        ok: false,
        error: 'Forbidden: Viewer accounts are read-only and cannot reply.',
      };
    }

    const parsedReply = addTaskCommentReplySchema.safeParse(input);
    if (!parsedReply.success) {
      return {
        ok: false,
        error: parsedReply.error.issues[0]?.message ?? 'Reply cannot be empty.',
      };
    }

    const content = parsedReply.data.content;

    const comment = await prisma.taskComment.findUnique({
      where: { id: input.commentId },
      include: {
        task: {
          include: {
            project: { include: { members: { select: { userId: true } } } },
          },
        },
      },
    });
    if (!comment || comment.taskId !== input.taskId) {
      return { ok: false, error: 'Comment thread not found.' };
    }

    const allowed = canAccessTask(
      user,
      {
        id: comment.task.id,
        projectId: comment.task.projectId,
        assigneeId: comment.task.assigneeId,
        assignedById: comment.task.assignedById,
      },
      {
        id: comment.task.project.id,
        ownerId: comment.task.project.ownerId,
        departmentId: comment.task.project.departmentId,
        memberIds: comment.task.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return {
        ok: false,
        error: 'Forbidden: cannot reply on unauthorized task.',
      };
    }

    const timestamp = nowIsoLocal();
    await prisma.taskCommentReply.create({
      data: {
        commentId: comment.id,
        authorId: user.id,
        content,
        createdAt: timestamp,
      },
    });

    await prisma.taskHistory.create({
      data: {
        taskId: comment.task.id,
        actorId: user.id,
        action: 'Replied to Admin note',
        timestamp,
      },
    });

    if (comment.authorId !== user.id) {
      await prisma.notification.create({
        data: {
          userId: comment.authorId,
          title: `Reply on ${comment.task.code}`,
          message: `${user.name} replied: ${content.slice(0, 100)}`,
          timestamp,
          read: false,
          link: '/dashboard/tasks',
          targetId: comment.task.id,
          targetType: 'task',
        },
      });
    }

    const refreshed = await prisma.task.findUniqueOrThrow({
      where: { id: comment.task.id },
      include: TASK_INCLUDE,
    });

    await recordAuditLog({
      actor: user,
      action: 'TASK_COMMENT_REPLIED',
      targetType: 'TASK',
      targetId: comment.task.id,
      targetLabel: `${comment.task.code} · ${comment.task.title}`,
    });

    return { ok: true, data: serializeTask(refreshed) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to post reply.'),
    };
  }
}

export async function addTaskAttachmentAction(input: {
  taskId: string;
  name: string;
  size: string;
  type: string;
  mimeType?: string;
  dataBase64?: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: Viewer accounts are read-only.' };
    }

    const parsedAttachment = addTaskAttachmentSchema.safeParse(input);
    if (!parsedAttachment.success) {
      return {
        ok: false,
        error: parsedAttachment.error.issues[0]?.message ?? 'Invalid task attachment payload.',
      };
    }

    const parsedBytes = parseAttachmentPayloadBytes({
      name: parsedAttachment.data.name,
      size: parsedAttachment.data.size,
      mimeType: parsedAttachment.data.mimeType,
      dataBase64: parsedAttachment.data.dataBase64,
    });
    if (!parsedBytes.ok) {
      return { ok: false, error: parsedBytes.error };
    }

    const existing = await prisma.task.findUnique({
      where: { id: input.taskId },
      include: {
        project: { include: { members: { select: { userId: true } } } },
      },
    });
    if (!existing) {
      return { ok: false, error: 'Task not found.' };
    }

    const allowed = canAccessTask(
      user,
      {
        id: existing.id,
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        assignedById: existing.assignedById,
      },
      {
        id: existing.project.id,
        ownerId: existing.project.ownerId,
        departmentId: existing.project.departmentId,
        memberIds: existing.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return { ok: false, error: 'Forbidden: task outside your scope.' };
    }

    if (user.roleName === 'EMPLOYEE' && existing.assigneeId !== user.id) {
      return {
        ok: false,
        error: 'Forbidden: employees can only update status on their own assigned tasks.',
      };
    }

    const timestamp = nowIsoLocal();
    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        attachments: {
          create: {
            name: parsedBytes.cleanName,
            size: parsedBytes.resolvedSize,
            type: parsedAttachment.data.type,
            mimeType: parsedBytes.resolvedMime,
            hasFile: parsedBytes.hasFile,
            fileData: parsedBytes.fileData,
            uploadedAt: timestamp.slice(0, 10),
            uploadedById: user.id,
          },
        },
        history: {
          create: {
            actorId: user.id,
            action: `Attached file: ${input.name}`,
            timestamp,
          },
        },
      },
      include: TASK_INCLUDE,
    });

    await recordAuditLog({
      actor: user,
      action: 'TASK_ATTACHMENT_ADDED',
      targetType: 'TASK',
      targetId: updated.id,
      targetLabel: `${updated.code} · ${input.name}`,
    });

    return { ok: true, data: serializeTask(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to add attachment.'),
    };
  }
}
