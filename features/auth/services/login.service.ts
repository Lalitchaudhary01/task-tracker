import { recordPerfMetric, runWithPerfTrace } from '@/lib/perf';
import { createSessionToken } from '@/lib/session';
import {
  hydrateAuthUserFromDbRow,
  normalizeLoginRole,
  setAuthCache,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { ActionResult } from '@/types';
import type { LoginActionData, LoginActionInput } from '../types/auth.types';
import { loginInputSchema } from '../schemas/login.schema';
import { findUserWithScopesForLoginByEmail } from '../repositories';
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
  return runWithPerfTrace({ route: '/api/auth/login' }, async () => {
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
        const lockedUserRec = await findUserWithScopesForLoginByEmail(email).catch(
          () => null
        );
        const lockedUser = lockedUserRec?.user;
        if (
          lockedUser &&
          lockedUser.status === 'ACTIVE' &&
          lockedUser.deletedAt === null
        ) {
          await NotificationDispatcherService.dispatch({
            workspaceId: lockedUser.workspaceId,
            recipientIds: [lockedUser.id],
            category: 'SECURITY',
            eventType: 'SECURITY_LOGIN_LOCKOUT',
            severity: 'URGENT',
            title: 'Security alert: Multiple failed sign-in attempts',
            message:
              'Multiple failed sign-in attempts triggered temporary rate-limit protection on your account.',
            link: '/dashboard/profile',
            targetId: lockedUser.id,
            targetType: 'user_security',
            deduplicate: 'UNREAD_OR_SAME_DAY',
            skipRecipientUserValidation: true,
          });
        }
        return {
          ok: false,
          error:
            'Too many failed sign-in attempts. Please wait a few minutes and try again.',
        };
      }

      const userQueryStart = performance.now();
      const loginRecord = await findUserWithScopesForLoginByEmail(email);
      const userQueryMs = performance.now() - userQueryStart;
      const dbUser = loginRecord?.user ?? null;

      // Always run scrypt verification even when dbUser is null to prevent
      // timing side-channels from enumerating registered workspace emails.
      const verifyStart = performance.now();
      const passwordMatches = verifyPasswordConstantTime(
        password,
        dbUser?.passwordHash
      );
      const verifyMs = performance.now() - verifyStart;

      if (
        !loginRecord ||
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

      // Token signing, throttle reset, and AUTH_LOGIN audit run in parallel; scopes are already loaded.
      const postAuthStart = performance.now();
      const [token] = await Promise.all([
        createSessionToken(dbUser.id, dbUser.tokenVersion),
        clearLoginThrottle(email, fingerprint),
        recordAuditLog({
          actor: {
            id: dbUser.id,
            name: dbUser.name,
            email: dbUser.email,
            roleName: dbUser.role.name,
          },
          action: 'AUTH_LOGIN',
          targetType: 'AUTH',
          targetId: dbUser.id,
          targetLabel: `${dbUser.name} (${dbUser.email})`,
          metadata: {
            loginRole: userLoginRole,
            systemRole: dbUser.role.name,
          },
        }),
      ]);
      const auditWriteMs = performance.now() - postAuthStart;

      const serStart = performance.now();
      const authUser = hydrateAuthUserFromDbRow(dbUser, loginRecord.scopes);
      setAuthCache(authUser);
      const serializedUser = serializeAuthUser(authUser);
      const serializationDurationMs = performance.now() - serStart;

      await setAuthSessionCookie(token);

      recordPerfMetric('auth:login', performance.now() - start, {
        category: 'auth',
        ok: true,
        breakdown: {
          queryCount: 2,
          queryDurationMs: userQueryMs + auditWriteMs,
          authVerificationDurationMs: verifyMs,
          serializationDurationMs,
        },
      });
      return { ok: true, data: { user: serializedUser } };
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
  });
}
