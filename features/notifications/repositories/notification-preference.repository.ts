import { prisma } from '@/lib/prisma';
import type {
  NotificationCategory,
  NotificationDbClient,
  NotificationPreferenceScope,
  UserNotificationPreferenceDTO,
} from '../types';

function mapPreferenceRowToDTO(row: {
  id: string;
  workspaceId: string;
  userId: string;
  preferenceScope: NotificationPreferenceScope;
  category: NotificationCategory;
  eventType: string;
  enabled: boolean;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsAppEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}): UserNotificationPreferenceDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    preferenceScope: row.preferenceScope,
    category: row.category,
    eventType: row.eventType,
    enabled: row.enabled,
    inAppEnabled: row.inAppEnabled,
    emailEnabled: row.emailEnabled,
    whatsAppEnabled: row.whatsAppEnabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findUserPreferencesForUsers(
  db: NotificationDbClient,
  workspaceId: string,
  userIds: string[]
): Promise<UserNotificationPreferenceDTO[]> {
  if (userIds.length === 0) return [];
  const rows = await db.userNotificationPreference.findMany({
    where: {
      workspaceId,
      userId: { in: userIds },
    },
  });
  return rows.map(mapPreferenceRowToDTO);
}

export async function listUserNotificationPreferences(
  workspaceId: string,
  userId: string
): Promise<UserNotificationPreferenceDTO[]> {
  const rows = await prisma.userNotificationPreference.findMany({
    where: { workspaceId, userId },
    orderBy: [
      { preferenceScope: 'asc' },
      { category: 'asc' },
      { eventType: 'asc' },
    ],
  });
  return rows.map(mapPreferenceRowToDTO);
}

export async function upsertUserNotificationPreferenceRecord(params: {
  workspaceId: string;
  userId: string;
  preferenceScope: NotificationPreferenceScope;
  category: NotificationCategory;
  eventType: string;
  enabled: boolean;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsAppEnabled: boolean;
}): Promise<UserNotificationPreferenceDTO> {
  const row = await prisma.userNotificationPreference.upsert({
    where: {
      workspaceId_userId_preferenceScope_category_eventType: {
        workspaceId: params.workspaceId,
        userId: params.userId,
        preferenceScope: params.preferenceScope,
        category: params.category,
        eventType: params.eventType,
      },
    },
    update: {
      enabled: params.enabled,
      inAppEnabled: params.inAppEnabled,
      emailEnabled: params.emailEnabled,
      whatsAppEnabled: params.whatsAppEnabled,
    },
    create: {
      workspaceId: params.workspaceId,
      userId: params.userId,
      preferenceScope: params.preferenceScope,
      category: params.category,
      eventType: params.eventType,
      enabled: params.enabled,
      inAppEnabled: params.inAppEnabled,
      emailEnabled: params.emailEnabled,
      whatsAppEnabled: params.whatsAppEnabled,
    },
  });

  return mapPreferenceRowToDTO(row);
}

export async function resetUserNotificationPreferencesRecord(
  workspaceId: string,
  userId: string
): Promise<number> {
  const result = await prisma.userNotificationPreference.deleteMany({
    where: { workspaceId, userId },
  });
  return result.count;
}
