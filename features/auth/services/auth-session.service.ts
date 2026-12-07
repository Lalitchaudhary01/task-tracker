import { ensureSystemCatalog } from '@/lib/bootstrap';
import { recordPerfMetric } from '@/lib/perf';
import { recordAuditLog } from '@/lib/audit';
import {
  getAuthenticatedUser,
  invalidateAuthCache,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import type { ActionResult } from '@/types';
import type { AuthSessionStatus } from '../types/auth.types';
import { hasAnyWorkspaceUsers } from '../repositories';
import { clearAllAuthCookies } from '../lib/cookie.service';
import {
  getSafeAuthErrorMessage,
  sanitizeDbStatusError,
} from '../lib/auth-errors';

export async function getAuthStatusService(): Promise<AuthSessionStatus> {
  const start = performance.now();
  try {
    const queryStart = performance.now();
    const [, authUser] = await Promise.all([
      ensureSystemCatalog(),
      getAuthenticatedUser(),
    ]);

    // Skip the extra User table probe when the caller already holds a valid session.
    const hasAnyUsers = authUser ? true : await hasAnyWorkspaceUsers();
    const queryDurationMs = performance.now() - queryStart;

    recordPerfMetric('auth:getStatus', performance.now() - start, {
      category: 'auth',
      ok: true,
      breakdown: {
        queryDurationMs,
        queryCount: authUser ? 1 : 2,
      },
    });

    return {
      authenticated: Boolean(authUser),
      user: authUser ? serializeAuthUser(authUser) : null,
      hasAnyUsers,
      dbReady: true,
    };
  } catch (err) {
    recordPerfMetric('auth:getStatus', performance.now() - start, {
      category: 'auth',
      ok: false,
    });
    return {
      authenticated: false,
      user: null,
      hasAnyUsers: false,
      dbReady: false,
      dbError: sanitizeDbStatusError(err),
    };
  }
}

export async function logoutUserService(): Promise<ActionResult> {
  try {
    const authUser = await getAuthenticatedUser();
    await clearAllAuthCookies();
    if (authUser) {
      invalidateAuthCache(authUser.id);
      await recordAuditLog({
        actor: authUser,
        action: 'AUTH_LOGOUT',
        targetType: 'AUTH',
        targetId: authUser.id,
        targetLabel: `${authUser.name} (${authUser.email})`,
      });
    }
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getSafeAuthErrorMessage(err, 'Logout failed.'),
    };
  }
}
