import {
  ensureSystemCatalog,
  ensureSystemCatalogWithUserProbe,
  isSystemCatalogVerified,
} from '@/lib/bootstrap';
import { recordPerfMetric, runWithPerfTrace } from '@/lib/perf';
import { recordAuditLog } from '@/lib/audit';
import {
  getAuthenticatedUser,
  invalidateAuthCache,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import { getSessionFromCookies } from '@/lib/session';
import type { ActionResult } from '@/types';
import type { AuthSessionStatus } from '../types/auth.types';
import { hasAnyWorkspaceUsers } from '../repositories';
import { clearAllAuthCookies } from '../lib/cookie.service';
import {
  getSafeAuthErrorMessage,
  sanitizeDbStatusError,
} from '../lib/auth-errors';

export async function getAuthStatusService(): Promise<AuthSessionStatus> {
  return runWithPerfTrace({ route: '/login' }, async () => {
    const start = performance.now();
    let queryCount = 0;
    let queryDurationMs = 0;
    let authVerificationDurationMs = 0;
    let serializationDurationMs = 0;

    try {
      const verifyStart = performance.now();
      const session = await getSessionFromCookies();
      authVerificationDurationMs = performance.now() - verifyStart;

      let authUser = null;
      let hasAnyUsers = false;

      if (session) {
        const authStart = performance.now();
        authUser = await getAuthenticatedUser();
        queryDurationMs += performance.now() - authStart;
        queryCount += 1;

        if (authUser) {
          hasAnyUsers = true;
          if (!isSystemCatalogVerified()) {
            const catStart = performance.now();
            await ensureSystemCatalog();
            queryDurationMs += performance.now() - catStart;
            queryCount += 1;
          }
        }
      }

      if (!authUser) {
        const probeStart = performance.now();
        const probe = await ensureSystemCatalogWithUserProbe();
        if (probe.executedQuery) queryCount += 1;
        if (probe.hasAnyUsers !== null) {
          hasAnyUsers = probe.hasAnyUsers;
        } else {
          hasAnyUsers = await hasAnyWorkspaceUsers();
          queryCount += 1;
        }
        queryDurationMs += performance.now() - probeStart;
      }

      const serStart = performance.now();
      const serializedUser = authUser ? serializeAuthUser(authUser) : null;
      serializationDurationMs = performance.now() - serStart;

      recordPerfMetric('auth:getStatus', performance.now() - start, {
        category: 'auth',
        ok: true,
        breakdown: {
          queryCount,
          queryDurationMs,
          authVerificationDurationMs,
          serializationDurationMs,
        },
      });

      return {
        authenticated: Boolean(authUser),
        user: serializedUser,
        hasAnyUsers,
        dbReady: true,
      };
    } catch (err) {
      recordPerfMetric('auth:getStatus', performance.now() - start, {
        category: 'auth',
        ok: false,
        breakdown: {
          queryCount,
          queryDurationMs,
          authVerificationDurationMs,
        },
      });
      return {
        authenticated: false,
        user: null,
        hasAnyUsers: false,
        dbReady: false,
        dbError: sanitizeDbStatusError(err),
      };
    }
  });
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
