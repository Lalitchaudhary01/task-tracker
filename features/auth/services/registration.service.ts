import { ensureSystemCatalog } from '@/lib/bootstrap';
import { createSessionToken } from '@/lib/session';
import {
  AuthError,
  createEmptyAuthScopeRelations,
  hydrateAuthUserFromDbRow,
  setAuthCache,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials, todayYmdLocal } from '@/lib/domain-helpers';
import type { ActionResult, LoginRole } from '@/types';
import type {
  RegisterActionData,
  RegisterAdminActionInput,
  RegisterDepartmentActionInput,
} from '../types/auth.types';
import {
  registerAdminInputSchema,
  registerDepartmentUserSchema,
} from '../schemas/registration.schema';
import {
  createWorkspaceUser,
  findDepartmentByName,
  findRoleIdByName,
  findUserIdByEmail,
  hasAnyWorkspaceUsers,
  runSerializableAuthTransaction,
} from '../repositories';
import {
  checkRegistrationThrottle,
  getLoginRequestFingerprint,
  recordRegistrationAttempt,
} from '../lib/rate-limit';
import { hashPassword } from '../lib/password.service';
import { setAuthSessionCookie } from '../lib/cookie.service';
import {
  getSafeAuthErrorMessage,
  isPrismaErrorCode,
} from '../lib/auth-errors';

const SELF_SIGNUP_ROLE_META: Record<
  Exclude<LoginRole, 'Admin'>,
  { defaultTitle: string; avatarColor: string }
> = {
  IT: { defaultTitle: 'IT Specialist', avatarColor: '#2563EB' },
  Marketing: { defaultTitle: 'Marketing Specialist', avatarColor: '#D97706' },
  Operation: { defaultTitle: 'Operations Specialist', avatarColor: '#059669' },
  Backend: { defaultTitle: 'Backend Engineer', avatarColor: '#7C3AED' },
  Finance: { defaultTitle: 'Finance Analyst', avatarColor: '#0284C7' },
  HR: { defaultTitle: 'HR Specialist', avatarColor: '#DB2777' },
  Other: { defaultTitle: 'Workspace Specialist', avatarColor: '#475569' },
};

const WORKSPACE_ALREADY_REGISTERED_ERROR =
  'Workspace already has registered accounts. Sign in with your workspace credentials or ask an Admin to invite you.';

export async function registerFirstAdminService(
  input: RegisterAdminActionInput
): Promise<ActionResult<RegisterActionData>> {
  try {
    const fingerprint = await getLoginRequestFingerprint();
    const throttle = await checkRegistrationThrottle(fingerprint);
    if (!throttle.allowed) {
      return {
        ok: false,
        error:
          'Too many registration attempts. Please wait a few minutes and try again.',
      };
    }

    const parsedAdmin = registerAdminInputSchema.safeParse(input);
    if (!parsedAdmin.success) {
      return {
        ok: false,
        error:
          parsedAdmin.error.issues[0]?.message ??
          'Name, valid email, and password (min 6 characters) are required.',
      };
    }

    await recordRegistrationAttempt(fingerprint);
    await ensureSystemCatalog();

    const { name, email, password, roleTitle, location } = parsedAdmin.data;
    const passwordHash = hashPassword(password);

    // Serializable repository transaction eliminates concurrent bootstrap TOCTOU races
    const created = await runSerializableAuthTransaction(async (tx) => {
      const [hasUsers, adminRole, adminDept] = await Promise.all([
        hasAnyWorkspaceUsers(tx),
        findRoleIdByName('ADMIN', tx),
        findDepartmentByName('Admin', tx),
      ]);

      if (hasUsers) {
        throw new AuthError(WORKSPACE_ALREADY_REGISTERED_ERROR, 409);
      }
      if (!adminRole || !adminDept) {
        throw new AuthError('System RBAC roles could not be initialized.', 500);
      }

      return createWorkspaceUser(
        {
          name,
          email,
          passwordHash,
          loginRole: 'Admin',
          roleTitle: roleTitle || 'Workspace Administrator',
          roleId: adminRole.id,
          departmentId: adminDept.id,
          status: 'ACTIVE',
          availability: 'Available',
          avatarColor: '#635BDB',
          initials: computeInitials(name),
          location: location || 'Headquarters',
          joinedDate: todayYmdLocal(),
          bio: 'Initial Workspace Administrator',
        },
        tx
      );
    });

    const authUser = hydrateAuthUserFromDbRow(
      created,
      createEmptyAuthScopeRelations()
    );
    setAuthCache(authUser);

    const token = await createSessionToken(created.id, created.tokenVersion);
    await setAuthSessionCookie(token);

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_BOOTSTRAP_ADMIN',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.name} (${created.email})`,
      metadata: { loginRole: 'Admin', systemRole: 'ADMIN' },
    });

    return { ok: true, data: { user: serializeAuthUser(authUser) } };
  } catch (err) {
    if (isPrismaErrorCode(err, 'P2002') || isPrismaErrorCode(err, 'P2034')) {
      return { ok: false, error: WORKSPACE_ALREADY_REGISTERED_ERROR };
    }
    return {
      ok: false,
      error: getSafeAuthErrorMessage(
        err,
        'Failed to create administrator account.'
      ),
    };
  }
}

export async function registerDepartmentUserService(
  input: RegisterDepartmentActionInput
): Promise<ActionResult<RegisterActionData>> {
  try {
    const fingerprint = await getLoginRequestFingerprint();
    const throttle = await checkRegistrationThrottle(fingerprint);
    if (!throttle.allowed) {
      return {
        ok: false,
        error:
          'Too many registration attempts. Please wait a few minutes and try again.',
      };
    }

    if (
      input.loginRole === 'Admin' ||
      !(input.loginRole in SELF_SIGNUP_ROLE_META)
    ) {
      return {
        ok: false,
        error:
          'Public registration is only available for IT, Marketing, Operation, Backend, Finance, HR, and Other workspaces.',
      };
    }

    const parsed = registerDepartmentUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Please enter valid registration details.',
      };
    }

    await recordRegistrationAttempt(fingerprint);
    await ensureSystemCatalog();

    const { name, email, password, loginRole, roleTitle } = parsed.data;

    // Parallel single round-trip via auth repository: uniqueness + role + department
    const [existingUser, employeeRole, department] = await Promise.all([
      findUserIdByEmail(email),
      findRoleIdByName('EMPLOYEE'),
      findDepartmentByName(loginRole),
    ]);

    if (existingUser) {
      return {
        ok: false,
        error:
          'An account with this work email already exists. Please sign in instead.',
      };
    }

    if (!employeeRole || !department) {
      return {
        ok: false,
        error: `${loginRole} workspace roles could not be initialized.`,
      };
    }

    const roleMeta = SELF_SIGNUP_ROLE_META[loginRole];
    const passwordHash = hashPassword(password);

    const created = await createWorkspaceUser({
      name,
      email,
      passwordHash,
      loginRole,
      roleTitle: roleTitle || roleMeta.defaultTitle,
      roleId: employeeRole.id,
      departmentId: department.id,
      status: 'ACTIVE',
      availability: 'Available',
      avatarColor: roleMeta.avatarColor,
      initials: computeInitials(name),
      location: 'Remote',
      joinedDate: todayYmdLocal(),
      bio: `${loginRole} workspace member`,
    });

    const authUser = hydrateAuthUserFromDbRow(
      created,
      createEmptyAuthScopeRelations()
    );

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_REGISTER_USER',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.name} (${created.email})`,
      metadata: {
        loginRole,
        systemRole: 'EMPLOYEE',
        department: department.name,
      },
    });

    return { ok: true, data: { user: serializeAuthUser(authUser) } };
  } catch (err) {
    if (isPrismaErrorCode(err, 'P2002')) {
      return {
        ok: false,
        error:
          'An account with this work email already exists. Please sign in instead.',
      };
    }
    return {
      ok: false,
      error: getSafeAuthErrorMessage(err, 'Failed to register workspace account.'),
    };
  }
}
