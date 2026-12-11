import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { HrAnnouncementPriority } from '@prisma/client';
import { parseZonedDateTime } from '../utils/dateTime';
import { getOrInitHrmsPolicy } from './attendance/policy.service';
import { dispatchHrmsWorkspaceFanOutSafely } from './notifications/hrms-notification.service';
import type { HrAnnouncementDTO } from '../types';

const ANNOUNCEMENT_INCLUDE = {
  targetDepartment: { select: { name: true } },
  createdBy: { select: { name: true } },
  _count: { select: { reads: true } },
};

export async function listAnnouncements(params: {
  workspaceId: string;
  viewerUserId: string;
  viewerRole?: string;
  viewerDepartmentId?: string | null;
  includeArchived?: boolean;
  filterForViewer?: boolean;
}): Promise<HrAnnouncementDTO[]> {
  const now = new Date();
  const rows = await prisma.hrAnnouncement.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.includeArchived ? {} : { isArchived: false }),
      ...(params.filterForViewer
        ? {
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          }
        : {}),
    },
    include: {
      ...ANNOUNCEMENT_INCLUDE,
      reads: {
        where: { userId: params.viewerUserId },
        select: { id: true },
      },
    },
    orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    take: 150,
  });

  const filtered = params.filterForViewer
    ? rows.filter((row) => {
        const roleMatch =
          row.targetRole === 'ALL' ||
          !params.viewerRole ||
          row.targetRole === params.viewerRole;
        const deptMatch =
          !row.targetDepartmentId ||
          row.targetDepartmentId === params.viewerDepartmentId;
        return roleMatch && deptMatch;
      })
    : rows;

  return filtered.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    content: row.content,
    priority: row.priority,
    targetRole: row.targetRole,
    targetDepartmentId: row.targetDepartmentId,
    targetDepartmentName: row.targetDepartment?.name ?? null,
    isPinned: row.isPinned,
    isArchived: row.isArchived,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
    readCount: row._count.reads,
    isReadByMe: row.reads.length > 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function upsertAnnouncement(params: {
  actor: AuthUser;
  workspaceId: string;
  id?: string;
  title: string;
  content: string;
  priority: HrAnnouncementPriority;
  targetRole: string;
  targetDepartmentId?: string | null;
  isPinned?: boolean;
  expiresAtDateKey?: string | null;
}): Promise<HrAnnouncementDTO> {
  const policy = await getOrInitHrmsPolicy(params.workspaceId);
  const expiresAt = params.expiresAtDateKey
    ? parseZonedDateTime(params.expiresAtDateKey, '23:59', policy.timezone)
    : null;

  let row;
  let isNew = false;

  if (params.id) {
    const existing = await prisma.hrAnnouncement.findFirst({
      where: { id: params.id, workspaceId: params.workspaceId },
    });
    if (!existing) {
      throw new AuthError('Announcement not found.', 404);
    }
    row = await prisma.hrAnnouncement.update({
      where: { id: existing.id },
      data: {
        title: params.title.trim(),
        content: params.content.trim(),
        priority: params.priority,
        targetRole: params.targetRole,
        targetDepartmentId: params.targetDepartmentId || null,
        isPinned: Boolean(params.isPinned),
        expiresAt,
      },
      include: ANNOUNCEMENT_INCLUDE,
    });
  } else {
    isNew = true;
    row = await prisma.hrAnnouncement.create({
      data: {
        workspaceId: params.workspaceId,
        title: params.title.trim(),
        content: params.content.trim(),
        priority: params.priority,
        targetRole: params.targetRole,
        targetDepartmentId: params.targetDepartmentId || null,
        isPinned: Boolean(params.isPinned),
        expiresAt,
        createdById: params.actor.id,
      },
      include: ANNOUNCEMENT_INCLUDE,
    });
  }

  await recordAuditLog({
    actor: params.actor,
    action: isNew ? 'HR_ANNOUNCEMENT_CREATED' : 'HR_ANNOUNCEMENT_UPDATED',
    targetType: 'HR_ANNOUNCEMENT',
    targetId: row.id,
    targetLabel: row.title,
    metadata: {
      priority: row.priority,
      targetRole: row.targetRole,
      targetDepartmentId: row.targetDepartmentId,
    },
  });

  if (isNew) {
    await dispatchHrmsWorkspaceFanOutSafely({
      workspaceId: params.workspaceId,
      actorId: params.actor.id,
      targetRole: row.targetRole,
      targetDepartmentId: row.targetDepartmentId,
      eventType: 'HR_ANNOUNCEMENT_PUBLISHED',
      severity: row.priority === 'URGENT' ? 'URGENT' : 'INFO',
      title: `HR Announcement: ${row.title}`,
      message: row.content.slice(0, 160),
      link: '/dashboard/my-announcements',
      targetId: row.id,
      targetType: 'hr_announcement',
    });
  }

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    content: row.content,
    priority: row.priority,
    targetRole: row.targetRole,
    targetDepartmentId: row.targetDepartmentId,
    targetDepartmentName: row.targetDepartment?.name ?? null,
    isPinned: row.isPinned,
    isArchived: row.isArchived,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
    readCount: row._count.reads,
    isReadByMe: false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function setAnnouncementArchived(params: {
  actor: AuthUser;
  workspaceId: string;
  announcementId: string;
  isArchived: boolean;
}): Promise<void> {
  const existing = await prisma.hrAnnouncement.findFirst({
    where: { id: params.announcementId, workspaceId: params.workspaceId },
  });
  if (!existing) {
    throw new AuthError('Announcement not found.', 404);
  }
  await prisma.hrAnnouncement.update({
    where: { id: existing.id },
    data: { isArchived: params.isArchived },
  });
  await recordAuditLog({
    actor: params.actor,
    action: params.isArchived ? 'HR_ANNOUNCEMENT_ARCHIVED' : 'HR_ANNOUNCEMENT_RESTORED',
    targetType: 'HR_ANNOUNCEMENT',
    targetId: existing.id,
    targetLabel: existing.title,
  });
}

export async function markAnnouncementRead(params: {
  workspaceId: string;
  announcementId: string;
  userId: string;
}): Promise<void> {
  const existing = await prisma.hrAnnouncement.findFirst({
    where: { id: params.announcementId, workspaceId: params.workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AuthError('Announcement not found.', 404);
  }

  await prisma.hrAnnouncementRead.upsert({
    where: {
      announcementId_userId: {
        announcementId: params.announcementId,
        userId: params.userId,
      },
    },
    update: {},
    create: {
      workspaceId: params.workspaceId,
      announcementId: params.announcementId,
      userId: params.userId,
    },
  });
}
