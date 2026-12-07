import { recordPerfMetric } from '@/lib/perf';
import { createSessionToken } from '@/lib/session';
import {
  hydrateAuthUserFromDbRow,
  loadAuthScopeRelations,
  normalizeLoginRole,
  setAuthCache,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { runAfterResponseSafely } from '@/lib/server-after';
import type { ActionResult } from '@/types';
import type { LoginActionData, LoginActionInput } from '../types/auth.types';
import { loginInputSchema } from '../schemas/login.schema';
import { findUserForLoginByEmail } from '../repositories';
import {
  checkLoginThrottle,
  clearLoginThrottle,
  getLoginRequestFingerprint,
  recordLoginFailure,
} from '../lib/rate-limit';
import { verifyPasswordConstantTime } from '../lib/password.service';
import { setAuthSessionCookie } from '../lib/cookie.service';
import { getSafeAuthErrorMessage } from '../lib/auth-errors';

export async function loginWithCredentialsService(
  input: LoginActionInput
): Promise<ActionResult<LoginActionData>> {
  const start = performance.now();
  try {
    const parsed = loginInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Work email and password are required.',
      };
    }

    const email = parsed.data.email;
    const password = parsed.data.password;
    const fingerprint = await getLoginRequestFingerprint();
    const throttle = await checkLoginThrottle(email, fingerprint);
    if (!throttle.allowed) {
      return {
        ok: false,
        error:
          'Too many failed sign-in attempts. Please wait a few minutes and try again.',
      };
    }

    const userQueryStart = performance.now();
    const dbUser = await findUserForLoginByEmail(email);
    const userQueryMs = performance.now() - userQueryStart;

    // Always run scrypt verification even when dbUser is null to prevent
    // timing side-channels from enumerating registered workspace emails.
    const verifyStart = performance.now();
    const passwordMatches = verifyPasswordConstantTime(
      password,
      dbUser?.passwordHash
    );
    const verifyMs = performance.now() - verifyStart;

    if (
      !dbUser ||
      !passwordMatches ||
      dbUser.status !== 'ACTIVE' ||
      dbUser.deletedAt !== null
    ) {
      await recordLoginFailure(email, fingerprint);
      recordPerfMetric('auth:login:rejected', performance.now() - start, {
        category: 'auth',
        ok: false,
        breakdown: {
          queryCount: 1,
          queryDurationMs: userQueryMs,
          authVerificationDurationMs: verifyMs,
        },
      });
      return { ok: false, error: 'Invalid email or password.' };
    }

    const isAdmin = dbUser.role.isAdmin || dbUser.role.name === 'ADMIN';
    const userLoginRole = normalizeLoginRole(
      dbUser.loginRole,
      dbUser.department.name,
      isAdmin
    );

    if (parsed.data.role && parsed.data.role !== userLoginRole) {
      return {
        ok: false,
        error: `This account is assigned to the ${userLoginRole} role. Select ${userLoginRole} above to sign in.`,
      };
    }

    // Run RBAC scope lookup (1 SQL query for non-admin, 0 for admin), token signing,
    // and throttle reset together; persist audit log reliably post-response via after().
    const rbacStart = performance.now();
    const [scopeRelations, token] = await Promise.all([
      loadAuthScopeRelations(dbUser.id, isAdmin),
      createSessionToken(dbUser.id, dbUser.tokenVersion),
      clearLoginThrottle(email, fingerprint),
    ]);
    const rbacMs = performance.now() - rbacStart;

    const authUser = hydrateAuthUserFromDbRow(dbUser, scopeRelations);
    setAuthCache(authUser);
    await setAuthSessionCookie(token);

    await runAfterResponseSafely('auth:login:audit', () =>
      recordAuditLog({
        actor: authUser,
        action: 'AUTH_LOGIN',
        targetType: 'AUTH',
        targetId: authUser.id,
        targetLabel: `${authUser.name} (${authUser.email})`,
        metadata: {
          loginRole: authUser.loginRole,
          systemRole: authUser.roleName,
        },
      })
    );

    recordPerfMetric('auth:login', performance.now() - start, {
      category: 'auth',
      ok: true,
      breakdown: {
        queryCount: isAdmin ? 1 : 2,
        queryDurationMs: userQueryMs + rbacMs,
        authVerificationDurationMs: verifyMs,
        rbacDurationMs: rbacMs,
      },
    });
    return { ok: true, data: { user: serializeAuthUser(authUser) } };
  } catch (err) {
    recordPerfMetric('auth:login', performance.now() - start, {
      category: 'auth',
      ok: false,
    });
    return {
      ok: false,
      error: getSafeAuthErrorMessage(err, 'Authentication failed.'),
    };
  }
}
