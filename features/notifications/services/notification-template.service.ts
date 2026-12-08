import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { runAfterResponseSafely } from '@/lib/server-after';
import {
  findActiveNotificationTemplate,
  listWorkspaceNotificationTemplates,
  updateWorkspaceNotificationTemplateActive,
  upsertWorkspaceNotificationTemplateRecord,
} from '../repositories';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationDbClient,
  NotificationTemplateDTO,
} from '../types';
import {
  renderNotificationTemplateString,
  sanitizeNotificationLink,
} from '../utils';

export async function resolveRenderedNotificationTemplate(params: {
  db?: NotificationDbClient;
  workspaceId: string;
  key?: string;
  category: NotificationCategory;
  eventType: string;
  channel: NotificationChannel;
  fallbackTitle: string;
  fallbackMessage: string;
  fallbackLink?: string;
  variables?: Record<string, string | number | boolean | null | undefined>;
}): Promise<{
  template: NotificationTemplateDTO | null;
  title: string;
  message: string;
  link: string;
}> {
  const db = params.db ?? prisma;
  const template = await findActiveNotificationTemplate(db, {
    workspaceId: params.workspaceId,
    key: params.key,
    category: params.category,
    eventType: params.eventType,
    channel: params.channel,
  });

  const titleSource = template?.subjectTemplate || params.fallbackTitle;
  const messageSource = template?.messageTemplate || params.fallbackMessage;
  const linkSource = params.fallbackLink || template?.defaultLink || '';

  const title = params.variables
    ? renderNotificationTemplateString(titleSource, params.variables, 200) ||
      params.fallbackTitle.slice(0, 200)
    : titleSource.trim().slice(0, 200);

  const message = params.variables
    ? renderNotificationTemplateString(messageSource, params.variables, 2000) ||
      params.fallbackMessage.slice(0, 2000)
    : messageSource.trim().slice(0, 2000);

  return {
    template,
    title,
    message,
    link: sanitizeNotificationLink(linkSource),
  };
}

export async function listNotificationTemplatesService(
  user: AuthUser
): Promise<NotificationTemplateDTO[]> {
  return listWorkspaceNotificationTemplates(user.workspaceId);
}

export async function upsertNotificationTemplateService(
  user: AuthUser,
  input: {
    key: string;
    name: string;
    category: NotificationCategory;
    eventType: string;
    channel: NotificationChannel;
    subjectTemplate: string;
    messageTemplate: string;
    defaultLink: string;
    isActive: boolean;
  }
): Promise<NotificationTemplateDTO> {
  const saved = await upsertWorkspaceNotificationTemplateRecord({
    workspaceId: user.workspaceId,
    key: input.key,
    name: input.name,
    category: input.category,
    eventType: input.eventType,
    channel: input.channel,
    subjectTemplate: input.subjectTemplate,
    messageTemplate: input.messageTemplate,
    defaultLink: input.defaultLink
      ? sanitizeNotificationLink(input.defaultLink, '')
      : '',
    isActive: input.isActive,
  });

  await runAfterResponseSafely('notifications:templateUpsert:audit', () =>
    recordAuditLog({
      actor: user,
      action: 'NOTIFICATION_TEMPLATE_SAVED',
      targetType: 'NOTIFICATION_TEMPLATE',
      targetId: saved.id,
      targetLabel: `${saved.key} (${saved.eventType})`,
      metadata: {
        workspaceId: user.workspaceId,
        category: saved.category,
        channel: saved.channel,
        isActive: saved.isActive,
      },
    })
  );

  return saved;
}

export async function toggleNotificationTemplateService(
  user: AuthUser,
  templateId: string,
  isActive: boolean
): Promise<NotificationTemplateDTO> {
  const updated = await updateWorkspaceNotificationTemplateActive({
    workspaceId: user.workspaceId,
    templateId,
    isActive,
  });
  if (!updated) {
    throw new AuthError('Notification template not found in this workspace.', 404);
  }
  return updated;
}
