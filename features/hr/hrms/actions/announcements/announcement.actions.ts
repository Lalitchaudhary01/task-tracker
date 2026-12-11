'use server';

import { prisma } from '@/lib/prisma';
import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import { upsertAnnouncementSchema } from '../../schemas';
import {
  listAnnouncements,
  markAnnouncementRead,
  setAnnouncementArchived,
  upsertAnnouncement,
} from '../../services/announcements.service';
import { listHrmsDepartmentsLite } from '../../services/shared.service';
import type { HrAnnouncementDTO } from '../../types';

export async function listMyAnnouncementsAction(): Promise<
  ActionResult<HrAnnouncementDTO[]>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: { departmentId: true },
    });

    const items = await listAnnouncements({
      workspaceId,
      viewerUserId: user.id,
      viewerRole: user.roleName,
      viewerDepartmentId: profile?.departmentId ?? null,
      includeArchived: false,
      filterForViewer: true,
    });
    return { ok: true, data: items };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load announcements.'),
    };
  }
}

export async function markAnnouncementReadAction(
  announcementId: string
): Promise<ActionResult<{ read: boolean }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    await markAnnouncementRead({
      workspaceId,
      announcementId,
      userId: user.id,
    });
    return { ok: true, data: { read: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to mark announcement as read.'),
    };
  }
}

export async function listHrAnnouncementsWorkspaceAction(params?: {
  includeArchived?: boolean;
}): Promise<
  ActionResult<{
    announcements: HrAnnouncementDTO[];
    departments: Array<{ id: string; name: string }>;
  }>
> {
  try {
    const { user, context } = await requireHrContext([
      'hr.announcements.manage',
    ]);
    const [announcements, departments] = await Promise.all([
      listAnnouncements({
        workspaceId: context.workspaceId,
        viewerUserId: user.id,
        includeArchived: Boolean(params?.includeArchived),
        filterForViewer: false,
      }),
      listHrmsDepartmentsLite(context.workspaceId),
    ]);
    return { ok: true, data: { announcements, departments } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR announcements.'),
    };
  }
}

export async function upsertAnnouncementAction(
  input: unknown
): Promise<ActionResult<HrAnnouncementDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.announcements.manage');
    const parsed = upsertAnnouncementSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid announcement details.',
      };
    }

    const saved = await upsertAnnouncement({
      actor: user,
      workspaceId: context.workspaceId,
      id: parsed.data.id,
      title: parsed.data.title,
      content: parsed.data.content,
      priority: parsed.data.priority,
      targetRole: parsed.data.targetRole,
      targetDepartmentId: parsed.data.targetDepartmentId,
      isPinned: parsed.data.isPinned,
      expiresAtDateKey: parsed.data.expiresAtDateKey,
    });
    return { ok: true, data: saved };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to save announcement.'),
    };
  }
}

export async function archiveAnnouncementAction(params: {
  announcementId: string;
  isArchived: boolean;
}): Promise<ActionResult<{ archived: boolean }>> {
  try {
    const { user, context } = await requireHrContext('hr.announcements.manage');
    await setAnnouncementArchived({
      actor: user,
      workspaceId: context.workspaceId,
      announcementId: params.announcementId,
      isArchived: params.isArchived,
    });
    return { ok: true, data: { archived: params.isArchived } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to archive announcement.'),
    };
  }
}
