import { prisma } from '@/lib/prisma';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationDbClient,
  NotificationTemplateDTO,
} from '../types';

function mapTemplateRowToDTO(row: {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  category: NotificationCategory;
  eventType: string;
  channel: NotificationChannel;
  subjectTemplate: string;
  messageTemplate: string;
  defaultLink: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): NotificationTemplateDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    key: row.key,
    category: row.category,
    eventType: row.eventType,
    channel: row.channel,
    subjectTemplate: row.subjectTemplate,
    messageTemplate: row.messageTemplate,
    defaultLink: row.defaultLink,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findActiveNotificationTemplate(
  db: NotificationDbClient,
  params: {
    workspaceId: string;
    key?: string;
    category: NotificationCategory;
    eventType: string;
    channel: NotificationChannel;
  }
): Promise<NotificationTemplateDTO | null> {
  if (params.key) {
    const byKey = await db.notificationTemplate.findFirst({
      where: {
        workspaceId: params.workspaceId,
        key: params.key,
        channel: params.channel,
        isActive: true,
      },
    });
    if (byKey) return mapTemplateRowToDTO(byKey);
  }

  const byEvent = await db.notificationTemplate.findFirst({
    where: {
      workspaceId: params.workspaceId,
      category: params.category,
      eventType: params.eventType,
      channel: params.channel,
      isActive: true,
    },
    orderBy: { updatedAt: 'desc' },
  });

  return byEvent ? mapTemplateRowToDTO(byEvent) : null;
}

export async function listWorkspaceNotificationTemplates(
  workspaceId: string
): Promise<NotificationTemplateDTO[]> {
  const rows = await prisma.notificationTemplate.findMany({
    where: { workspaceId },
    orderBy: [{ category: 'asc' }, { eventType: 'asc' }, { key: 'asc' }],
  });
  return rows.map(mapTemplateRowToDTO);
}

export async function upsertWorkspaceNotificationTemplateRecord(params: {
  workspaceId: string;
  key: string;
  name: string;
  category: NotificationCategory;
  eventType: string;
  channel: NotificationChannel;
  subjectTemplate: string;
  messageTemplate: string;
  defaultLink: string;
  isActive: boolean;
}): Promise<NotificationTemplateDTO> {
  const row = await prisma.notificationTemplate.upsert({
    where: {
      workspaceId_key: {
        workspaceId: params.workspaceId,
        key: params.key,
      },
    },
    update: {
      name: params.name,
      category: params.category,
      eventType: params.eventType,
      channel: params.channel,
      subjectTemplate: params.subjectTemplate,
      messageTemplate: params.messageTemplate,
      defaultLink: params.defaultLink,
      isActive: params.isActive,
    },
    create: {
      workspaceId: params.workspaceId,
      key: params.key,
      name: params.name,
      category: params.category,
      eventType: params.eventType,
      channel: params.channel,
      subjectTemplate: params.subjectTemplate,
      messageTemplate: params.messageTemplate,
      defaultLink: params.defaultLink,
      isActive: params.isActive,
    },
  });

  return mapTemplateRowToDTO(row);
}

export async function updateWorkspaceNotificationTemplateActive(params: {
  workspaceId: string;
  templateId: string;
  isActive: boolean;
}): Promise<NotificationTemplateDTO | null> {
  const existing = await prisma.notificationTemplate.findFirst({
    where: { id: params.templateId, workspaceId: params.workspaceId },
    select: { id: true },
  });
  if (!existing) return null;

  const updated = await prisma.notificationTemplate.update({
    where: { id: existing.id },
    data: { isActive: params.isActive },
  });
  return mapTemplateRowToDTO(updated);
}
