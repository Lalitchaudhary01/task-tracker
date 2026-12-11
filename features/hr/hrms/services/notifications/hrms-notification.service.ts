import { prisma } from '@/lib/prisma';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type {
  NotificationDeduplicationMode,
  NotificationSeverity,
} from '@/features/notifications/types';

const NOTIFICATION_BATCH_CHUNK_SIZE = 200;

export async function dispatchHrmsNotificationToUsers(params: {
  workspaceId: string;
  actorId: string | null;
  recipientIds: string[];
  eventType: string;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  targetId?: string;
  targetType?: string;
  deduplicate?: NotificationDeduplicationMode;
}): Promise<void> {
  const uniqueRecipients = Array.from(new Set(params.recipientIds.filter(Boolean)));
  if (uniqueRecipients.length === 0) return;

  try {
    for (let i = 0; i < uniqueRecipients.length; i += NOTIFICATION_BATCH_CHUNK_SIZE) {
      const chunk = uniqueRecipients.slice(i, i + NOTIFICATION_BATCH_CHUNK_SIZE);
      await NotificationDispatcherService.dispatch({
        workspaceId: params.workspaceId,
        recipientIds: chunk,
        actorId: params.actorId,
        category: 'HR',
        eventType: params.eventType,
        severity: params.severity ?? 'INFO',
        title: params.title,
        message: params.message,
        link: params.link,
        targetId: params.targetId,
        targetType: params.targetType ?? 'hrms',
        deduplicate: params.deduplicate ?? 'UNREAD_OR_SAME_DAY',
      });
    }
  } catch (err) {
    console.error('[HRMS Notification] Non-fatal dispatch error:', err);
  }
}

/**
 * Safely fans out large workspace-wide HRMS notifications (holidays, events, announcements)
 * without failing committed DB mutations and with deduplication enabled.
 */
export async function dispatchHrmsWorkspaceFanOutSafely(params: {
  workspaceId: string;
  actorId: string | null;
  targetRole?: string;
  targetDepartmentId?: string | null;
  eventType: string;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  targetId?: string;
  targetType?: string;
}): Promise<void> {
  await runAfterResponseSafely(`hrms-notify:${params.eventType}`, async () => {
    const recipientIds = await listActiveWorkspaceRecipientIds({
      workspaceId: params.workspaceId,
      targetRole: params.targetRole,
      targetDepartmentId: params.targetDepartmentId,
    });
    await dispatchHrmsNotificationToUsers({
      workspaceId: params.workspaceId,
      actorId: params.actorId,
      recipientIds,
      eventType: params.eventType,
      severity: params.severity,
      title: params.title,
      message: params.message,
      link: params.link,
      targetId: params.targetId,
      targetType: params.targetType,
      deduplicate: 'UNREAD_OR_SAME_DAY',
    });
  });
}

export async function dispatchHrmsNotificationToReviewersAndManager(params: {
  workspaceId: string;
  actorId: string | null;
  managerId?: string | null;
  eventType: string;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  targetId?: string;
  targetType?: string;
}): Promise<void> {
  try {
    if (params.managerId) {
      await dispatchHrmsNotificationToUsers({
        workspaceId: params.workspaceId,
        actorId: params.actorId,
        recipientIds: [params.managerId],
        eventType: params.eventType,
        severity: params.severity,
        title: params.title,
        message: params.message,
        link: params.link,
        targetId: params.targetId,
        targetType: params.targetType,
        deduplicate: 'UNREAD_OR_SAME_DAY',
      });
    }

    await NotificationDispatcherService.dispatchToHrReviewers({
      workspaceId: params.workspaceId,
      actorId: params.actorId,
      category: 'HR',
      eventType: params.eventType,
      severity: params.severity ?? 'INFO',
      title: params.title,
      message: params.message,
      link: params.link,
      targetId: params.targetId,
      targetType: params.targetType ?? 'hrms',
      deduplicate: 'UNREAD_OR_SAME_DAY',
    });
  } catch (err) {
    console.error('[HRMS Notification] Failed to dispatch notification:', err);
  }
}

export async function listActiveWorkspaceRecipientIds(params: {
  workspaceId: string;
  targetRole?: string;
  targetDepartmentId?: string | null;
}): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: {
      workspaceId: params.workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
      ...(params.targetDepartmentId
        ? { departmentId: params.targetDepartmentId }
        : {}),
      ...(params.targetRole && params.targetRole !== 'ALL'
        ? {
            OR: [
              { role: { name: params.targetRole } },
              { loginRole: params.targetRole },
            ],
          }
        : {}),
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
