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
  type AuthUser,
} from '@/lib/rbac';
import { loadWorkspaceBundleForUser } from '@/lib/workspace-loader';
import { serializeAuthUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials, todayYmdLocal } from '@/lib/domain-helpers';
import type {
  ActionResult,
  LoginRole,
  PermissionKey,
  TeamMember,
  UserRole,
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
    const email = input.email.trim().toLowerCase();
    const password = input.password ?? '';

    if (!email || !password) {
      return { ok: false, error: 'Work email and password are required.' };
    }

    const dbUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        loginRole: true,
        roleTitle: true,
        roleId: true,
        departmentId: true,
        teamId: true,
        managerId: true,
        teamLeadId: true,
        status: true,
        availability: true,
        avatarColor: true,
        initials: true,
        location: true,
        joinedDate: true,
        bio: true,
        role: {
          select: {
            name: true,
            isAdmin: true,
            isSystem: true,
            rolePermissions: {
              select: { permission: { select: { key: true } } },
            },
          },
        },
        department: { select: { name: true } },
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

    const isAdmin = dbUser.role.isAdmin || dbUser.role.name === 'ADMIN';
    const userLoginRole = normalizeLoginRole(
      dbUser.loginRole,
      dbUser.department.name,
      isAdmin
    );

    if (input.role && input.role !== userLoginRole) {
      return {
        ok: false,
        error: `This account is assigned to the ${userLoginRole} role. Select ${userLoginRole} above to sign in.`,
      };
    }

    let memberProjectIds = new Set<string>();
    let ownedProjectIds = new Set<string>();
    let assignedTaskProjectIds = new Set<string>();
    let directLeadReportIds = new Set<string>();
    let directManagerReportIds = new Set<string>();

    if (!isAdmin) {
      const [memberships, owned, assigned, leadReports, directReports] =
        await Promise.all([
          prisma.projectMember.findMany({
            where: { userId: dbUser.id },
            select: { projectId: true },
          }),
          prisma.project.findMany({
            where: { ownerId: dbUser.id },
            select: { id: true },
          }),
          prisma.task.findMany({
            where: { assigneeId: dbUser.id },
            select: { projectId: true },
            distinct: ['projectId'],
          }),
          prisma.user.findMany({
            where: { teamLeadId: dbUser.id },
            select: { id: true },
          }),
          prisma.user.findMany({
            where: { managerId: dbUser.id },
            select: { id: true },
          }),
        ]);
      memberProjectIds = new Set(memberships.map((m) => m.projectId));
      ownedProjectIds = new Set(owned.map((p) => p.id));
      assignedTaskProjectIds = new Set(assigned.map((t) => t.projectId));
      directLeadReportIds = new Set(leadReports.map((r) => r.id));
      directManagerReportIds = new Set(directReports.map((r) => r.id));
    }

    const authUser: AuthUser = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      loginRole: userLoginRole,
      roleTitle: dbUser.roleTitle,
      roleId: dbUser.roleId,
      roleName: dbUser.role.name as UserRole,
      isAdmin,
      isSystemRole: dbUser.role.isSystem,
      departmentId: dbUser.departmentId,
      departmentName: dbUser.department.name,
      teamId: dbUser.teamId,
      managerId: dbUser.managerId,
      teamLeadId: dbUser.teamLeadId,
      status: dbUser.status as 'ACTIVE' | 'INACTIVE',
      availability: dbUser.availability,
      avatarColor: dbUser.avatarColor,
      initials: dbUser.initials,
      location: dbUser.location,
      joinedDate: dbUser.joinedDate,
      bio: dbUser.bio,
      permissions: dbUser.role.rolePermissions.map(
        (rp) => rp.permission.key as PermissionKey
      ),
      memberProjectIds,
      ownedProjectIds,
      assignedTaskProjectIds,
      directLeadReportIds,
      directManagerReportIds,
    };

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
