import { prisma } from '@/lib/prisma';
import { measurePerf } from '@/lib/perf';
import type { AuthUser } from '@/lib/rbac';
import { aggregateUserUnreadCountsByCategory } from '../repositories';
import type { UnreadCountSummary } from '../types';

export interface NotificationUnreadDeps {
  aggregateUnreadFn?: (
    workspaceId: string,
    userId: string
  ) => Promise<UnreadCountSummary>;
}

/**
 * Centralized unread-count service using a single database GROUP BY query
 * scoped strictly to the authenticated user's active workspace and excluding
 * archived notifications.
 */
export async function getUnreadNotificationSummaryService(
  user: Pick<AuthUser, 'id' | 'workspaceId'>,
  deps: NotificationUnreadDeps = {}
): Promise<UnreadCountSummary> {
  return measurePerf(
    'notifications:unreadSummary',
    async () => {
      const aggregateFn =
        deps.aggregateUnreadFn ??
        ((wsId: string, uid: string) =>
          aggregateUserUnreadCountsByCategory(prisma, wsId, uid));
      return aggregateFn(user.workspaceId, user.id);
    },
    'action'
  );
}

export async function getUnreadNotificationCountService(
  user: Pick<AuthUser, 'id' | 'workspaceId'>,
  deps: NotificationUnreadDeps = {}
): Promise<number> {
  const summary = await getUnreadNotificationSummaryService(user, deps);
  return summary.unreadCount;
}
