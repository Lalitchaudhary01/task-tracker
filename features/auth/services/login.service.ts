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

    const dbUser = await findUserForLoginByEmail(email);

    // Always run scrypt verification even when dbUser is null to prevent
    // timing side-channels from enumerating registered workspace emails.
    const passwordMatches = verifyPasswordConstantTime(
      password,
      dbUser?.passwordHash
    );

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

    const [scopeRelations, token] = await Promise.all([
      loadAuthScopeRelations(dbUser.id, isAdmin),
      createSessionToken(dbUser.id, dbUser.tokenVersion),
      clearLoginThrottle(email, fingerprint),
    ]);

    const authUser = hydrateAuthUserFromDbRow(dbUser, scopeRelations);
    setAuthCache(authUser);
    await setAuthSessionCookie(token);

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_LOGIN',
      targetType: 'AUTH',
      targetId: authUser.id,
      targetLabel: `${authUser.name} (${authUser.email})`,
      metadata: {
        loginRole: authUser.loginRole,
        systemRole: authUser.roleName,
      },
    });

    recordPerfMetric('auth:login', performance.now() - start, {
      category: 'auth',
      ok: true,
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
