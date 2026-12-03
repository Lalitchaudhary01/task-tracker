import { prisma } from '@/lib/prisma';

function formatNotificationTimestamp(now = new Date()): string {
  return now.toISOString();
}

/**
 * Sends a notification through the shared Workspace Notification table while
 * preventing duplicate unread notifications for the same event/target.
 */
export async function sendDeduplicatedDriveNotifications(input: {
  userIds: string[];
  title: string;
  message: string;
  link: string;
  targetId: string;
  targetType?: string;
}): Promise<number> {
  const uniqueUserIds = Array.from(new Set(input.userIds.filter(Boolean)));
  if (uniqueUserIds.length === 0) return 0;

  const targetType = input.targetType ?? 'drive_access_request';
  const existingUnread = await prisma.notification.findMany({
    where: {
      userId: { in: uniqueUserIds },
      targetId: input.targetId,
      targetType,
      title: input.title,
      read: false,
    },
    select: { userId: true },
  });

  const alreadyNotified = new Set(existingUnread.map((n) => n.userId));
  const recipients = uniqueUserIds.filter((uid) => !alreadyNotified.has(uid));
  if (recipients.length === 0) return 0;

  const timestamp = formatNotificationTimestamp();
  await prisma.notification.createMany({
    data: recipients.map((userId) => ({
      userId,
      title: input.title,
      message: input.message,
      timestamp,
      read: false,
      link: input.link,
      targetId: input.targetId,
      targetType,
    })),
  });

  return recipients.length;
}

export async function notifyWorkspaceAdminsOfAccessRequest(input: {
  requestId: string;
  requesterName: string;
  clientName: string;
  folderPath: string;
}): Promise<number> {
  const admins = await prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      role: { isAdmin: true },
    },
    select: { id: true },
  });

  return sendDeduplicatedDriveNotifications({
    userIds: admins.map((a) => a.id),
    title: 'New Drive Access Request',
    message: `${input.requesterName} requested access to ${input.clientName} (${input.folderPath}).`,
    link: '/admin/drive-management/requests',
    targetId: input.requestId,
    targetType: 'drive_access_request',
  });
}

export async function notifyEmployeeOfRequestDecision(input: {
  requesterId: string;
  requestId: string;
  decision: 'APPROVED' | 'REJECTED' | 'CANCELLED';
  folderPath: string;
  internalNote?: string;
}): Promise<number> {
  const titleMap = {
    APPROVED: 'Drive Access Request Approved',
    REJECTED: 'Drive Access Request Declined',
    CANCELLED: 'Drive Access Request Cancelled',
  } as const;

  const baseMessage =
    input.decision === 'APPROVED'
      ? `Your request for ${input.folderPath} has been approved.`
      : input.decision === 'REJECTED'
        ? `Your request for ${input.folderPath} was declined.`
        : `Your pending access request for ${input.folderPath} was cancelled.`;

  const message = input.internalNote?.trim()
    ? `${baseMessage} Note: ${input.internalNote.trim()}`
    : baseMessage;

  return sendDeduplicatedDriveNotifications({
    userIds: [input.requesterId],
    title: titleMap[input.decision],
    message,
    link: '/dashboard/my-drive/requests',
    targetId: input.requestId,
    targetType: 'drive_access_request',
  });
}
