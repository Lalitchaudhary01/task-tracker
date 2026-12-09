import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { measurePerf, recordPerfMetric } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import {
  canAccessProject,
  canAccessTask,
  canDeleteOwnedTask,
  canEditTaskDetails,
  hasPermission,
  invalidateAuthCache,
  invalidateAuthCacheForUsers,
  isUserAssignable,
  type AuthUser,
} from '@/lib/rbac';
import { serializeSlimTask, serializeTask } from '@/lib/serializers';
import type { ActionResult, Task } from '@/types';
import { parseAttachmentPayloadBytes } from '../lib/attachment-server';
import {
  createTaskWithRelations,
  deleteTaskById,
  findAssignableUserInWorkspace,
  findOrCreatePersonalProjectForUser,
  findProjectForTaskAccess,
  findTaskAttachmentIds,
  findTaskDtoWithAccessById,
  searchScopedTasks,
  updateTaskSlimReturn,
  updateTaskWithOptionalAttachments,
} from '../repositories/task.repository';
import type {
  CreateTaskInputAction,
  TaskByIdResult,
  TaskSearchInput,
  TaskSearchResult,
  UpdateTaskInputAction,
} from '../types/task.types';
import {
  buildTaskProjectScopeTarget,
  generateNextTaskCode,
} from '../utils/task.utils';
import {
  authorizeTaskAccess,
  prepareProjectAndAssigneeForCreate,
} from './task-validation.service';

export async function createTaskService(
  user: AuthUser,
  input: CreateTaskInputAction
): Promise<ActionResult<Task>> {
  const totalStart = performance.now();
  let queryCount = 0;
  let queryDurationMs = 0;
  let ok = true;

  try {
    const canAssignOthers = hasPermission(user, 'tasks.assign');
    if (
      !canAssignOthers &&
      input.assigneeId &&
      input.assigneeId !== user.id
    ) {
      ok = false;
      return {
        ok: false,
        error: 'Forbidden: you can only create self-assigned tasks for yourself.',
      };
    }

    const timestamp = nowIsoLocal();
    const todayYmd = timestamp.slice(0, 10);

    const validationStart = performance.now();
    const preparedTarget = await prepareProjectAndAssigneeForCreate({
      user,
      requestedProjectId: input.projectId,
      requestedAssigneeId: input.assigneeId,
      canAssignOthers,
      todayYmd,
    });
    const validationDurationMs = performance.now() - validationStart;
    queryDurationMs += validationDurationMs;
    queryCount += input.projectId === '__personal__' ? 2 : 3;

    if (!preparedTarget.ok) {
      ok = false;
      return preparedTarget;
    }

    const { project, assigneeId, existingCodes, seedCount } = preparedTarget;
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

    for (const att of input.attachments ?? []) {
      const parsedBytes = parseAttachmentPayloadBytes({
        name: att.name,
        size: att.size,
        mimeType: att.mimeType,
        dataBase64: att.dataBase64,
      });
      if (!parsedBytes.ok) {
        ok = false;
        return { ok: false, error: parsedBytes.error };
      }
      preparedAttachments.push({
        name: parsedBytes.cleanName,
        size: parsedBytes.resolvedSize,
        type: att.type,
        mimeType: parsedBytes.resolvedMime,
        hasFile: parsedBytes.hasFile,
        fileData: parsedBytes.fileData,
        uploadedAt: att.uploadedAt || todayYmd,
        uploadedById: user.id,
      });
    }

    const code = generateNextTaskCode(project.code, existingCodes, seedCount);
    const taskSource =
      user.roleName === 'EMPLOYEE' ||
      (!canAssignOthers && assigneeId === user.id)
        ? 'SELF_ASSIGNED'
        : 'ADMIN_ASSIGNED';
    const initialStatus = input.status || 'Todo';
    const resolvedPlannedDate =
      input.plannedDate ?? (input.startDate || todayYmd);

    const writeStart = performance.now();
    const created = await createTaskWithRelations({
      code,
      title: input.title,
      description: input.description.trim(),
      projectId: project.id,
      assignedById: user.id,
      assigneeId,
      priority: input.priority || 'Medium',
      status: initialStatus,
      startDate: input.startDate,
      dueDate: input.dueDate || input.startDate,
      plannedDate: resolvedPlannedDate,
      taskSource,
      completedAt: initialStatus === 'Completed' ? new Date() : null,
      estimatedMinutes: input.estimatedMinutes ?? null,
      plannerNotes: input.plannerNotes?.trim() ?? '',
      createdAt: timestamp,
      historyAction: `Created ${
        taskSource === 'SELF_ASSIGNED' ? 'self-assigned ' : ''
      }task (${initialStatus})`,
      attachments: preparedAttachments,
    });
    const writeDurationMs = performance.now() - writeStart;
    queryDurationMs += writeDurationMs;
    queryCount += 1;

    invalidateAuthCache(assigneeId);

    // Execute notification & audit persistence reliably via Next.js after() (waitUntil on Vercel)
    // or awaited inline outside request lifecycle so logs are never lost.
    await runAfterResponseSafely('tasks:create:postWrite', async () => {
      await Promise.all([
        assigneeId !== user.id
          ? NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: [assigneeId],
              actorId: user.id,
              category: 'TASKS',
              eventType: 'TASK_ASSIGNED',
              severity: 'INFO',
              title: `Task assigned: ${created.code}`,
              message: `${user.name} assigned "${created.title}" to you.`,
              timestamp,
              link: '/dashboard/tasks',
              targetId: created.id,
              targetType: 'task',
              skipRecipientUserValidation: true,
            })
          : Promise.resolve(),
        recordAuditLog({
          actor: user,
          action: 'TASK_CREATED',
          targetType: 'TASK',
          targetId: created.id,
          targetLabel: `${created.code} · ${created.title}`,
          metadata: {
            workspaceId: user.workspaceId,
            projectId: project.id,
            assigneeId,
            taskSource,
          },
        }),
      ]);
    });

    const serStart = performance.now();
    const serialized = serializeTask(created);
    const serializationDurationMs = performance.now() - serStart;

    recordPerfMetric('tasks:create', performance.now() - totalStart, {
      category: 'action',
      ok: true,
      breakdown: {
        queryCount,
        queryDurationMs,
        rbacDurationMs: validationDurationMs,
        serializationDurationMs,
      },
    });
    return { ok: true, data: serialized };
  } catch (err) {
    ok = false;
    recordPerfMetric('tasks:create', performance.now() - totalStart, {
      category: 'action',
      ok,
      breakdown: {
        queryCount,
        queryDurationMs,
      },
    });
    throw err;
  }
}

export async function updateTaskService(
  user: AuthUser,
  taskId: string,
  updates: UpdateTaskInputAction
): Promise<ActionResult<Task>> {
  return measurePerf(
    'tasks:update',
    async () => {
      const access = await authorizeTaskAccess(user, taskId);
      if (!access.ok) {
        return { ok: false, error: access.error };
      }

      const { task: existing, taskTarget, projectTarget: existingProjectTarget } =
        access;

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

      const assigneeChanged =
        updates.assigneeId !== undefined &&
        updates.assigneeId !== existing.assigneeId;

      if (assigneeChanged && !hasPermission(user, 'tasks.assign')) {
        return {
          ok: false,
          error: 'Forbidden: missing tasks.assign permission.',
        };
      }

      const timestamp = nowIsoLocal();
      const todayYmd = timestamp.slice(0, 10);
      const wantsPersonalProject = updates.projectId === '__personal__';
      const explicitProjectChanged = Boolean(
        updates.projectId &&
          !wantsPersonalProject &&
          updates.projectId !== existing.projectId
      );
      const nextAssigneeId = updates.assigneeId ?? existing.assigneeId;

      // Parallelize independent follow-up lookups
      const [personalProjectResult, nextProj, nextAssigneeRecord, existingAttachmentIds] =
        await Promise.all([
          wantsPersonalProject
            ? findOrCreatePersonalProjectForUser(user, todayYmd)
            : Promise.resolve(null),
          explicitProjectChanged
            ? findProjectForTaskAccess(updates.projectId!, user.workspaceId)
            : Promise.resolve(null),
          assigneeChanged
            ? findAssignableUserInWorkspace(nextAssigneeId, user.workspaceId)
            : Promise.resolve(null),
          updates.attachments !== undefined
            ? findTaskAttachmentIds(taskId)
            : Promise.resolve<string[]>([]),
        ]);

      let targetProject = existing.project;
      let resolvedProjectId: string | undefined = updates.projectId;
      let projectChanged = explicitProjectChanged;

      if (personalProjectResult) {
        if (personalProjectResult.created) {
          invalidateAuthCache(user.id);
        }
        targetProject = personalProjectResult.project;
        resolvedProjectId = personalProjectResult.project.id;
        projectChanged = personalProjectResult.project.id !== existing.projectId;
      } else if (explicitProjectChanged) {
        if (!nextProj) {
          return { ok: false, error: 'Selected project not found.' };
        }
        if (
          !canAccessProject(user, buildTaskProjectScopeTarget(nextProj))
        ) {
          return {
            ok: false,
            error: 'Forbidden: target project outside your scope.',
          };
        }
        targetProject = nextProj;
      }

      if (assigneeChanged || projectChanged) {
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
        if (assigneeChanged && !isUserAssignable(nextAssigneeRecord)) {
          return {
            ok: false,
            error: 'Inactive or deleted employees cannot be assigned tasks.',
          };
        }
      }
      const notes: string[] = [];
      if (updates.status && updates.status !== existing.status) {
        notes.push(`Status changed from ${existing.status} to ${updates.status}`);
      }
      if (assigneeChanged) {
        notes.push('Task reassigned');
      }

      let attachmentsSync:
        | {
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
          }
        | undefined;

      if (updates.attachments !== undefined) {
        const existingIdSet = new Set(existingAttachmentIds);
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

        for (const att of updates.attachments) {
          if (att.id && existingIdSet.has(att.id) && !att.dataBase64) {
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

        attachmentsSync = { retainedAttachmentIds, newAttachmentsToCreate };
      }

      const taskUpdateData = {
        ...(updates.title !== undefined && { title: updates.title.trim() }),
        ...(updates.description !== undefined && {
          description: updates.description.trim(),
        }),
        ...(resolvedProjectId !== undefined && { projectId: resolvedProjectId }),
        ...(updates.assigneeId !== undefined && {
          assigneeId: updates.assigneeId,
        }),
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
            action:
              notes.length > 0 ? notes.join(' · ') : 'Updated task details',
            timestamp,
          },
        },
      };

      const updated = attachmentsSync
        ? serializeTask(
            await updateTaskWithOptionalAttachments({
              taskId,
              attachmentsSync,
              data: taskUpdateData,
            })
          )
        : serializeSlimTask(
            await updateTaskSlimReturn({
              taskId,
              data: taskUpdateData,
            })
          );

      const reassignedOther = Boolean(
        assigneeChanged && updates.assigneeId && updates.assigneeId !== user.id
      );

      if (assigneeChanged) {
        invalidateAuthCacheForUsers([existing.assigneeId, updates.assigneeId]);
      }

      const statusChanged = Boolean(
        updates.status && updates.status !== existing.status
      );
      const priorityChanged = Boolean(updates.priority);
      const deadlineChanged = updates.dueDate !== undefined;

      await runAfterResponseSafely('tasks:update:postWrite', async () => {
        const notifications: Promise<unknown>[] = [];

        if (reassignedOther && updates.assigneeId) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: [updates.assigneeId],
              actorId: user.id,
              category: 'TASKS',
              eventType: 'TASK_REASSIGNED',
              severity: 'INFO',
              title: `Task reassigned: ${updated.code}`,
              message: `${user.name} assigned "${updated.title}" to you.`,
              timestamp,
              link: '/dashboard/tasks',
              targetId: updated.id,
              targetType: 'task',
              skipRecipientUserValidation: true,
            })
          );
        }

        const stakeholderIds = [updated.assigneeId, existing.assignedById].filter(
          (id): id is string => Boolean(id) && id !== (reassignedOther ? updates.assigneeId : '')
        );

        if (statusChanged && stakeholderIds.length > 0) {
          const isCompleted = updated.status === 'Completed';
          const isReopened = existing.status === 'Completed' && !isCompleted;
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: stakeholderIds,
              actorId: user.id,
              category: 'TASKS',
              eventType: isCompleted
                ? 'TASK_COMPLETED'
                : isReopened
                  ? 'TASK_REOPENED'
                  : 'TASK_STATUS_CHANGED',
              severity: isCompleted ? 'SUCCESS' : isReopened ? 'WARNING' : 'INFO',
              title: isCompleted
                ? `Task completed: ${updated.code}`
                : isReopened
                  ? `Task reopened: ${updated.code}`
                  : `Task status updated: ${updated.code}`,
              message: `${user.name} updated "${updated.title}" from ${existing.status} to ${updated.status}.`,
              timestamp,
              link: '/dashboard/tasks',
              targetId: updated.id,
              targetType: 'task',
            })
          );
        }

        if (priorityChanged && stakeholderIds.length > 0) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: stakeholderIds,
              actorId: user.id,
              category: 'TASKS',
              eventType: 'TASK_PRIORITY_CHANGED',
              severity: updated.priority === 'Urgent' ? 'URGENT' : 'WARNING',
              title: `Task priority updated: ${updated.code}`,
              message: `${user.name} changed priority of "${updated.title}" to ${updated.priority}.`,
              timestamp,
              link: '/dashboard/tasks',
              targetId: updated.id,
              targetType: 'task',
            })
          );
        }

        if (deadlineChanged && stakeholderIds.length > 0) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: stakeholderIds,
              actorId: user.id,
              category: 'TASKS',
              eventType: 'TASK_DEADLINE_CHANGED',
              severity: 'WARNING',
              title: `Task deadline updated: ${updated.code}`,
              message: `${user.name} updated deadline for "${updated.title}" to ${updated.dueDate || 'unset'}.`,
              timestamp,
              link: '/dashboard/tasks',
              targetId: updated.id,
              targetType: 'task',
            })
          );
        }

        await Promise.all([
          ...notifications,
          recordAuditLog({
            actor: user,
            action: 'TASK_UPDATED',
            targetType: 'TASK',
            targetId: updated.id,
            targetLabel: `${updated.code} · ${updated.title}`,
            metadata: { workspaceId: user.workspaceId },
          }),
        ]);
      });

      return { ok: true, data: updated };
    },
    'action'
  );
}

export async function deleteTaskService(
  user: AuthUser,
  taskId: string
): Promise<ActionResult> {
  return measurePerf(
    'tasks:delete',
    async () => {
      const access = await authorizeTaskAccess(user, taskId);
      if (!access.ok) {
        return {
          ok: false,
          error:
            access.status === 404
              ? access.error
              : 'Forbidden: tasks assigned by Admin or managers cannot be deleted.',
        };
      }

      const allowed = canDeleteOwnedTask(
        user,
        access.taskTarget,
        access.projectTarget
      );
      if (!allowed) {
        return {
          ok: false,
          error:
            'Forbidden: tasks assigned by Admin or managers cannot be deleted.',
        };
      }

      await deleteTaskById(taskId);
      await runAfterResponseSafely('tasks:delete:postWrite', async () => {
        await Promise.all([
          NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: [access.task.assigneeId, access.task.assignedById].filter(
              (id): id is string => Boolean(id)
            ),
            actorId: user.id,
            category: 'TASKS',
            eventType: 'TASK_DELETED',
            severity: 'WARNING',
            title: `Task deleted: ${access.task.code}`,
            message: `${user.name} deleted "${access.task.title}".`,
            link: '/dashboard/tasks',
            targetId: access.task.id,
            targetType: 'task',
          }),
          recordAuditLog({
            actor: user,
            action: 'TASK_DELETED',
            targetType: 'TASK',
            targetId: access.task.id,
            targetLabel: `${access.task.code} · ${access.task.title}`,
            metadata: { workspaceId: user.workspaceId },
          }),
        ]);
      });

      return { ok: true, data: undefined };
    },
    'action'
  );
}

export async function getTaskByIdService(
  user: AuthUser,
  taskId: string
): Promise<TaskByIdResult> {
  return measurePerf(
    'tasks:getById',
    async () => {
      const result = await findTaskDtoWithAccessById(taskId, user.workspaceId);
      if (!result) {
        return { ok: false, status: 404, error: 'Task not found.' };
      }

      const { dto, projectAccess } = result;
      if (
        !canAccessTask(
          user,
          {
            id: dto.id,
            projectId: dto.projectId,
            assigneeId: dto.assigneeId,
            assignedById: dto.assignedById,
            taskSource: dto.taskSource,
          },
          buildTaskProjectScopeTarget(projectAccess)
        )
      ) {
        return { ok: false, status: 403, error: 'Task access denied.' };
      }

      return { ok: true, data: serializeTask(dto) };
    },
    'action'
  );
}

export async function listTasksService(
  user: AuthUser,
  filters: Partial<TaskSearchInput> = {}
): Promise<TaskSearchResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const sortBy = filters.sortBy ?? 'createdAt';
  const sortOrder = filters.sortOrder ?? 'desc';

  const { rows, total } = await searchScopedTasks(user, {
    ...filters,
    page,
    pageSize,
    sortBy,
    sortOrder,
  });

  return {
    items: rows.map(serializeTask),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
