'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { ensureSystemCatalog } from '@/lib/bootstrap';
import { hashPassword, verifyPassword } from '@/lib/password';
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/session';
import {
  getAuthenticatedUser,
  getActionErrorMessage,
  loadAuthUserById,
  normalizeLoginRole,
} from '@/lib/rbac';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials, todayYmdLocal } from '@/lib/domain-helpers';
import type { ActionResult, LoginRole, TeamMember } from '@/types';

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
    const userCount = await prisma.user.count();
    const authUser = await getAuthenticatedUser();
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
}): Promise<ActionResult<{ user: TeamMember }>> {
  try {
    await ensureSystemCatalog();
    const email = input.email.trim().toLowerCase();
    const password = input.password ?? '';

    if (!email || !password) {
      return { ok: false, error: 'Work email and password are required.' };
    }

    const dbUser = await prisma.user.findUnique({
      where: { email },
      include: {
        role: true,
        department: true,
      },
    });

    if (!dbUser || !verifyPassword(password, dbUser.passwordHash)) {
      return { ok: false, error: 'Invalid email or password.' };
    }

    if (dbUser.status !== 'ACTIVE') {
      return {
        ok: false,
        error: 'Account is deactivated. Contact your workspace administrator.',
      };
    }

    const userLoginRole = normalizeLoginRole(
      dbUser.loginRole,
      dbUser.department.name,
      dbUser.role.isAdmin || dbUser.role.name === 'ADMIN'
    );

    if (input.role && input.role !== userLoginRole) {
      return {
        ok: false,
        error: `This account is assigned to the ${userLoginRole} role. Select ${userLoginRole} above to sign in.`,
      };
    }

    const authUser = await loadAuthUserById(dbUser.id);
    if (!authUser) {
      return { ok: false, error: 'Unable to load active user session.' };
    }

    const token = await createSessionToken(dbUser.id);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_LOGIN',
      targetType: 'AUTH',
      targetId: authUser.id,
      targetLabel: `${authUser.name} (${authUser.email})`,
      metadata: { loginRole: authUser.loginRole, systemRole: authUser.roleName },
    });

    revalidatePath('/dashboard', 'layout');
    return { ok: true, data: { user: serializeAuthUser(authUser) } };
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

    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password ?? '';

    if (!name || !email || password.length < 6) {
      return {
        ok: false,
        error: 'Name, valid email, and password (min 6 characters) are required.',
      };
    }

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

    await recordAuditLog({
      actor: authUser,
      action: 'AUTH_BOOTSTRAP_ADMIN',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.name} (${created.email})`,
      metadata: { loginRole: 'Admin', systemRole: 'ADMIN' },
    });

    revalidatePath('/dashboard', 'layout');
    return { ok: true, data: { user: serializeAuthUser(authUser) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create administrator account.'),
    };
  }
}

export async function registerDepartmentUserAction(input: {
  name: string;
  email: string;
  password: string;
  loginRole: LoginRole;
  roleTitle?: string;
}): Promise<ActionResult<{ user: TeamMember }>> {
  try {
    await ensureSystemCatalog();

    if (input.loginRole !== 'IT' && input.loginRole !== 'Marketing') {
      return {
        ok: false,
        error: 'Public registration is only available for IT and Marketing workspaces.',
      };
    }

    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password ?? '';

    if (name.length < 2) {
      return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'Please enter a valid work email address.' };
    }

    if (password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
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

    const defaultTitle =
      input.loginRole === 'IT' ? 'IT Specialist' : 'Marketing Specialist';
    const avatarColor = input.loginRole === 'IT' ? '#2563EB' : '#D97706';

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

    revalidatePath('/dashboard', 'layout');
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
    if (authUser) {
      await recordAuditLog({
        actor: authUser,
        action: 'AUTH_LOGOUT',
        targetType: 'AUTH',
        targetId: authUser.id,
        targetLabel: `${authUser.name} (${authUser.email})`,
      });
    }

    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE_NAME);
    revalidatePath('/dashboard', 'layout');
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err, 'Logout failed.') };
  }
}
