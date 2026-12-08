import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';

export interface WorkspaceSettingsUpdateInput {
  workspaceName?: string;
  workspaceSlug?: string;
  workspacePlan?: string;
  timezone?: string;
  dateFormat?: string;
  workingDays?: string;
  defaultTaskView?: string;
  density?: string;
  emailNotifications?: boolean;
  deadlineReminders?: boolean;
  commentMentions?: boolean;
}

const USER_PROFILE_INCLUDE = {
  role: {
    select: {
      id: true,
      name: true,
      isAdmin: true,
      rolePermissions: {
        select: { permission: { select: { key: true } } },
      },
    },
  },
  department: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  manager: { select: { id: true, name: true } },
  teamLead: { select: { id: true, name: true } },
} satisfies Prisma.UserInclude;

export async function upsertWorkspaceSettingsRecord(
  workspaceId: string,
  safeUpdates: WorkspaceSettingsUpdateInput
) {
  return prisma.workspaceSettings.upsert({
    where: { id: workspaceId },
    update: {
      ...(safeUpdates.workspaceName !== undefined && {
        workspaceName: safeUpdates.workspaceName,
      }),
      ...(safeUpdates.workspaceSlug !== undefined && {
        workspaceSlug: safeUpdates.workspaceSlug,
      }),
      ...(safeUpdates.workspacePlan !== undefined && {
        workspacePlan: safeUpdates.workspacePlan,
      }),
      ...(safeUpdates.timezone !== undefined && { timezone: safeUpdates.timezone }),
      ...(safeUpdates.dateFormat !== undefined && {
        dateFormat: safeUpdates.dateFormat,
      }),
      ...(safeUpdates.workingDays !== undefined && {
        workingDays: safeUpdates.workingDays,
      }),
      ...(safeUpdates.defaultTaskView !== undefined && {
        defaultTaskView: safeUpdates.defaultTaskView,
      }),
      ...(safeUpdates.density !== undefined && { density: safeUpdates.density }),
      ...(safeUpdates.emailNotifications !== undefined && {
        emailNotifications: safeUpdates.emailNotifications,
      }),
      ...(safeUpdates.deadlineReminders !== undefined && {
        deadlineReminders: safeUpdates.deadlineReminders,
      }),
      ...(safeUpdates.commentMentions !== undefined && {
        commentMentions: safeUpdates.commentMentions,
      }),
    },
    create: {
      id: workspaceId,
      workspaceName: safeUpdates.workspaceName || 'ArthoVista Workspace',
      workspaceSlug: safeUpdates.workspaceSlug || 'arthovista-hq',
      workspacePlan: safeUpdates.workspacePlan || 'Enterprise',
      ...(safeUpdates.timezone !== undefined && { timezone: safeUpdates.timezone }),
      ...(safeUpdates.dateFormat !== undefined && {
        dateFormat: safeUpdates.dateFormat,
      }),
      ...(safeUpdates.workingDays !== undefined && {
        workingDays: safeUpdates.workingDays,
      }),
      ...(safeUpdates.defaultTaskView !== undefined && {
        defaultTaskView: safeUpdates.defaultTaskView,
      }),
      ...(safeUpdates.density !== undefined && { density: safeUpdates.density }),
      ...(safeUpdates.emailNotifications !== undefined && {
        emailNotifications: safeUpdates.emailNotifications,
      }),
      ...(safeUpdates.deadlineReminders !== undefined && {
        deadlineReminders: safeUpdates.deadlineReminders,
      }),
      ...(safeUpdates.commentMentions !== undefined && {
        commentMentions: safeUpdates.commentMentions,
      }),
    },
  });
}

export async function markUserNotificationRead(
  userId: string,
  notificationId: string,
  workspaceId?: string
) {
  return prisma.notification.updateMany({
    where: {
      id: notificationId,
      userId,
      read: false,
      ...(workspaceId ? { workspaceId } : {}),
    },
    data: { read: true, readAt: new Date() },
  });
}

export async function markAllUserNotificationsRead(
  userId: string,
  workspaceId?: string
) {
  return prisma.notification.updateMany({
    where: {
      userId,
      read: false,
      archivedAt: null,
      ...(workspaceId ? { workspaceId } : {}),
    },
    data: { read: true, readAt: new Date() },
  });
}

export async function findUserPasswordHashById(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });
}

export async function updateUserProfileRecord(
  userId: string,
  data: Prisma.UserUpdateInput
) {
  return prisma.user.update({
    where: { id: userId },
    data,
    include: USER_PROFILE_INCLUDE,
  });
}
