'use server';

import type { NotificationMutationResult } from '@/features/notifications/types';
import {
  auditLogFilterSchema,
  notificationIdSchema,
  updateMyProfileSchema,
  updateWorkspaceSettingsSchema,
} from '../schemas/workspace.schemas';
import { measurePerf } from '@/lib/perf';
import {
  getActionErrorMessage,
  requireAdmin,
  requireAuth,
  requirePermission,
} from '@/lib/rbac';
import { loadWorkspaceBundleForUser } from '@/lib/workspace-loader';
import { getAuditLogsService } from '@/features/audit/services/audit.service';
import {
  getAnalyticsSummaryService,
  type AnalyticsActionPayload,
} from '@/features/analytics/services/analytics.service';
import {
  markAllNotificationsReadService,
  markNotificationReadService,
  updateMyProfileService,
  updateWorkspaceSettingsService,
} from '../services/workspace.service';
import type {
  ActionResult,
  AuditLogEntry,
  AvailabilityStatus,
  TeamMember,
  WorkspaceBundle,
  WorkspaceSettings,
} from '@/types';

export async function getWorkspaceDataAction(): Promise<ActionResult<WorkspaceBundle>> {
  return measurePerf(
    'action:workspace:getData',
    async () => {
      try {
        const user = await requireAuth();
        const data = await loadWorkspaceBundleForUser(user);
        return { ok: true, data };
      } catch (err) {
        return {
          ok: false,
          error: getActionErrorMessage(err, 'Failed to load workspace data.'),
        };
      }
    },
    'dashboard'
  );
}

export async function updateWorkspaceSettingsAction(
  updates: Partial<WorkspaceSettings>
): Promise<ActionResult<WorkspaceSettings>> {
  try {
    const user = await requirePermission('settings.manage');

    const parsed = updateWorkspaceSettingsSchema.safeParse(updates);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid workspace settings.',
      };
    }

    const data = await updateWorkspaceSettingsService(user, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update settings.'),
    };
  }
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<ActionResult<NotificationMutationResult>> {
  try {
    const user = await requireAuth();
    const parsedId = notificationIdSchema.safeParse(notificationId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid notification ID.' };
    }
    const data = await markNotificationReadService(user, parsedId.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update notification.'),
    };
  }
}

export async function markAllNotificationsReadAction(): Promise<
  ActionResult<NotificationMutationResult>
> {
  try {
    const user = await requireAuth();
    const data = await markAllNotificationsReadService(user);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to mark notifications read.'),
    };
  }
}

export async function updateMyProfileAction(input: {
  name?: string;
  roleTitle?: string;
  availability?: AvailabilityStatus;
  location?: string;
  bio?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<ActionResult<TeamMember>> {
  try {
    const user = await requireAuth();
    const parsedProfile = updateMyProfileSchema.safeParse(input);
    if (!parsedProfile.success) {
      return {
        ok: false,
        error: parsedProfile.error.issues[0]?.message ?? 'Invalid profile update.',
      };
    }

    return await updateMyProfileService(user, parsedProfile.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update profile.'),
    };
  }
}

export async function getAuditLogsAction(filters?: {
  search?: string;
  targetType?: string;
}): Promise<{ ok: true; data: AuditLogEntry[] } | { ok: false; status: number; error: string }> {
  try {
    const user = await requireAdmin();

    const parsedFilter = auditLogFilterSchema.safeParse(filters ?? {});
    if (!parsedFilter.success) {
      return {
        ok: false,
        status: 400,
        error: parsedFilter.error.issues[0]?.message ?? 'Invalid audit log filter.',
      };
    }

    const data = await getAuditLogsService(user, parsedFilter.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Audit logs access denied.'),
    };
  }
}

export async function getAnalyticsAction(): Promise<
  { ok: true; data: AnalyticsActionPayload } | { ok: false; status: number; error: string }
> {
  try {
    const user = await requirePermission(['analytics.view', 'analytics.team_view']);
    const data = await getAnalyticsSummaryService(user);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Analytics access denied.'),
    };
  }
}
