'use server';

import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { ensureSystemCatalog } from '@/lib/bootstrap';
import { hashPassword, verifyPassword } from '@/lib/password';
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/session';
import { VAULT_COOKIE_NAME } from '@/lib/vault';
import { ZK_VAULT_COOKIE_NAME } from '@/features/passwords/lib/session';
import {
  getAuthenticatedUser,
  getActionErrorMessage,
  invalidateAuthCache,
  loadAuthUserById,
  normalizeLoginRole,
} from '@/lib/rbac';
import { loadWorkspaceBundleForUser } from '@/lib/workspace-loader';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials, todayYmdLocal } from '@/lib/domain-helpers';
import {
  loginInputSchema,
  registerAdminInputSchema,
  registerDepartmentUserSchema,
} from '../schemas/auth.schemas';
import {
  checkLoginThrottle,
  clearLoginThrottle,
  getLoginRequestFingerprint,
  recordLoginFailure,
} from '../lib/rate-limit';
import type {
  ActionResult,
  LoginRole,
  TeamMember,
  WorkspaceBundle,
} from '@/types';

export interface AuthSessionStatus {
  authenticated: boolean;
  user: TeamMember | null;
  hasAnyUsers: boolean;
  dbReady: boolean;
  dbError?: string;
}

export async function getAuthStatusAction(): Promise<AuthSessionStatus> {
  try {
    await ensureSystemCatalog();
    const [userCount, authUser] = await Promise.all([
      prisma.user.count(),
      getAuthenticatedUser(),
    ]);
    return {
      authenticated: Boolean(authUser),
      user: authUser ? serializeAuthUser(authUser) : null,
      hasAnyUsers: userCount > 0,
      dbReady: true,
    };
  } catch (err) {
    return {
      authenticated: false,
      user: null,
      hasAnyUsers: false,
      dbReady: false,
      dbError: getActionErrorMessage(
        err,
        'Database connection unavailable. Set DATABASE_URL and run prisma db push.'
      ),
    };
  }
}

export async function loginAction(input: {
  email: string;
  password: string;
  role?: LoginRole;
}): Promise<ActionResult<{ user: TeamMember; workspace: WorkspaceBundle }>> {
  try {
    const parsed = loginInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Work email and password are required.',
      };
    }

    const email = parsed.data.email;
    const password = parsed.data.password;
    const fingerprint = await getLoginRequestFingerprint();
    const throttle = await checkLoginThrottle(email, fingerprint);
    if (!throttle.allowed) {
      return {
        ok: false,
        error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
      };
    }

    const dbUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        passwordHash: true,
        loginRole: true,
        status: true,
        role: {
          select: {
            name: true,
            isAdmin: true,
          },
        },
        department: { select: { name: true } },
      },
    });

    if (!dbUser || !verifyPassword(password, dbUser.passwordHash) || dbUser.status !== 'ACTIVE') {
      await recordLoginFailure(email, fingerprint);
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

    await clearLoginThrottle(email, fingerprint);
    invalidateAuthCache(dbUser.id);
    const authUser = await loadAuthUserById(dbUser.id);
    if (!authUser) {
      return { ok: false, error: 'Failed to load authenticated user profile.' };
    }

    const [workspace, token] = await Promise.all([
      loadWorkspaceBundleForUser(authUser),
      createSessionToken(dbUser.id),
      recordAuditLog({
        actor: authUser,
        action: 'AUTH_LOGIN',
        targetType: 'AUTH',
        targetId: authUser.id,
        targetLabel: `${authUser.name} (${authUser.email})`,
        metadata: { loginRole: authUser.loginRole, systemRole: authUser.roleName },
      }),
    ]);

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
    cookieStore.delete(VAULT_COOKIE_NAME);
    cookieStore.delete(ZK_VAULT_COOKIE_NAME);

    return { ok: true, data: { user: workspace.currentUser, workspace } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Authentication failed.'),
    };
  }
}

export async function registerFirstAdminAction(input: {
  name: string;
  email: string;
  password: string;
  roleTitle?: string;
  location?: string;
}): Promise<ActionResult<{ user: TeamMember }>> {
  try {
    await ensureSystemCatalog();

    const existingCount = await prisma.user.count();
    if (existingCount > 0) {
      return {
        ok: false,
        error:
          'Workspace already has registered accounts. Sign in with your workspace credentials or ask an Admin to invite you.',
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

    const name = parsedAdmin.data.name;
    const email = parsedAdmin.data.email.toLowerCase();
    const password = parsedAdmin.data.password;

    const adminRole = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
    const adminDept = await prisma.department.findUnique({ where: { name: 'Admin' } });

    if (!adminRole || !adminDept) {
      return { ok: false, error: 'System RBAC roles could not be initialized.' };
    }

    const created = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: hashPassword(password),
        loginRole: 'Admin',
        roleTitle: input.roleTitle?.trim() || 'Workspace Administrator',
        roleId: adminRole.id,
        departmentId: adminDept.id,
        status: 'ACTIVE',
        availability: 'Available',
        avatarColor: '#635BDB',
        initials: computeInitials(name),
        location: input.location?.trim() || 'Headquarters',
        joinedDate: todayYmdLocal(),
        bio: 'Initial Workspace Administrator',
      },
    });

    const authUser = await loadAuthUserById(created.id);
    if (!authUser) {
      return { ok: false, error: 'Failed to initialize admin session.' };
    }

    const token = await createSessionToken(created.id);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
    cookieStore.delete(VAULT_COOKIE_NAME);
    cookieStore.delete(ZK_VAULT_COOKIE_NAME);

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
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create administrator account.'),
    };
  }
}

const SELF_SIGNUP_ROLE_META: Record<
  Exclude<LoginRole, 'Admin'>,
  { defaultTitle: string; avatarColor: string }
> = {
  IT: { defaultTitle: 'IT Specialist', avatarColor: '#2563EB' },
  Marketing: { defaultTitle: 'Marketing Specialist', avatarColor: '#D97706' },
  Operation: { defaultTitle: 'Operations Specialist', avatarColor: '#059669' },
  Backend: { defaultTitle: 'Backend Engineer', avatarColor: '#7C3AED' },
  Finance: { defaultTitle: 'Finance Analyst', avatarColor: '#0284C7' },
};

export async function registerDepartmentUserAction(input: {
  name: string;
  email: string;
  password: string;
  loginRole: LoginRole;
  roleTitle?: string;
}): Promise<ActionResult<{ user: TeamMember }>> {
  try {
    await ensureSystemCatalog();

    if (input.loginRole === 'Admin' || !(input.loginRole in SELF_SIGNUP_ROLE_META)) {
      return {
        ok: false,
        error:
          'Public registration is only available for IT, Marketing, Operation, Backend, and Finance workspaces.',
      };
    }

    const parsed = registerDepartmentUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Please enter valid registration details.',
      };
    }

    const name = parsed.data.name;
    const email = parsed.data.email;
    const password = parsed.data.password;

    if (name.length < 2) {
      return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return {
        ok: false,
        error: 'An account with this work email already exists. Please sign in instead.',
      };
    }

    // Always assign least-privilege EMPLOYEE role on public self-registration.
    const [employeeRole, department] = await Promise.all([
      prisma.role.findUnique({ where: { name: 'EMPLOYEE' } }),
      prisma.department.findUnique({ where: { name: input.loginRole } }),
    ]);

    if (!employeeRole || !department) {
      return {
        ok: false,
        error: `${input.loginRole} workspace roles could not be initialized.`,
      };
    }

    const roleMeta = SELF_SIGNUP_ROLE_META[input.loginRole];
    const defaultTitle = roleMeta.defaultTitle;
    const avatarColor = roleMeta.avatarColor;

    const created = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: hashPassword(password),
        loginRole: input.loginRole,
        roleTitle: input.roleTitle?.trim() || defaultTitle,
        roleId: employeeRole.id,
        departmentId: department.id,
        status: 'ACTIVE',
        availability: 'Available',
        avatarColor,
        initials: computeInitials(name),
        location: 'Remote',
        joinedDate: todayYmdLocal(),
        bio: `${input.loginRole} workspace member`,
      },
    });

    const authUser = await loadAuthUserById(created.id);
    if (!authUser) {
      return { ok: false, error: 'Account created, but failed to load profile.' };
    }

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_REGISTER_USER',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.name} (${created.email})`,
      metadata: {
        loginRole: input.loginRole,
        systemRole: 'EMPLOYEE',
        department: department.name,
      },
    });

    return { ok: true, data: { user: serializeAuthUser(authUser) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to register workspace account.'),
    };
  }
}

export async function logoutAction(): Promise<ActionResult> {
  try {
    const authUser = await getAuthenticatedUser();
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE_NAME);
    cookieStore.delete(VAULT_COOKIE_NAME);
    cookieStore.delete(ZK_VAULT_COOKIE_NAME);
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
    return { ok: false, error: getActionErrorMessage(err, 'Logout failed.') };
  }
}
