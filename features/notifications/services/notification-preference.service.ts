import { AuthError, type AuthUser } from '@/lib/rbac';
import {
  listUserNotificationPreferences,
  resetUserNotificationPreferencesRecord,
  upsertUserNotificationPreferenceRecord,
} from '../repositories';
import type {
  NotificationCategory,
  NotificationPreferenceScope,
  UserNotificationPreferenceDTO,
} from '../types';

export interface NotificationPreferenceDeps {
  listFn?: (
    workspaceId: string,
    userId: string
  ) => Promise<UserNotificationPreferenceDTO[]>;
  upsertFn?: typeof upsertUserNotificationPreferenceRecord;
  resetFn?: (workspaceId: string, userId: string) => Promise<number>;
}

export async function getUserNotificationPreferencesService(
  user: Pick<AuthUser, 'id' | 'workspaceId'>,
  deps: NotificationPreferenceDeps = {}
): Promise<UserNotificationPreferenceDTO[]> {
  const fn = deps.listFn ?? listUserNotificationPreferences;
  return fn(user.workspaceId, user.id);
}

export async function upsertUserNotificationPreferenceService(
  user: Pick<AuthUser, 'id' | 'workspaceId'>,
  input: {
    preferenceScope: NotificationPreferenceScope;
    category: NotificationCategory;
    eventType: string;
    enabled: boolean;
    inAppEnabled: boolean;
    emailEnabled: boolean;
    whatsAppEnabled: boolean;
  },
  deps: NotificationPreferenceDeps = {}
): Promise<UserNotificationPreferenceDTO> {
  if (
    input.category === 'SECURITY' &&
    (!input.enabled || !input.inAppEnabled)
  ) {
    throw new AuthError(
      'Mandatory Security in-app notifications cannot be disabled.',
      400
    );
  }

  const fn = deps.upsertFn ?? upsertUserNotificationPreferenceRecord;
  return fn({
    workspaceId: user.workspaceId,
    userId: user.id,
    preferenceScope: input.preferenceScope,
    category: input.category,
    eventType: input.eventType,
    enabled: input.enabled,
    inAppEnabled: input.inAppEnabled,
    emailEnabled: input.emailEnabled,
    whatsAppEnabled: input.whatsAppEnabled,
  });
}

export async function resetUserNotificationPreferencesService(
  user: Pick<AuthUser, 'id' | 'workspaceId'>,
  deps: NotificationPreferenceDeps = {}
): Promise<{ deletedCount: number }> {
  const fn = deps.resetFn ?? resetUserNotificationPreferencesRecord;
  const deletedCount = await fn(user.workspaceId, user.id);
  return { deletedCount };
}
