'use server';

import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import {
  createTeamMemberSchema,
  teamUserIdSchema,
  updateTeamMemberSchema,
} from '../schemas/team.schemas';
import { hashPassword } from '@/lib/password';
import {
  getActionErrorMessage,
  invalidateAuthCache,
  normalizeLoginRole,
  requireAdmin,
  requirePermission,
} from '@/lib/rbac';
import { serializeUser } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import {
  computeInitials,
  pickAvatarColor,
  todayYmdLocal,
} from '@/lib/domain-helpers';
import type {
  ActionResult,
  AvailabilityStatus,
  DepartmentName,
  LoginRole,
  TeamMember,
  UserRole,
  UserStatus,
} from '@/types';

const USER_INCLUDE = {
  role: {
    select: {
      id: true,
      name: true,
      isAdmin: true,
      rolePermissions: { include: { permission: true } },
    },
  },
  department: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  manager: { select: { id: true, name: true } },
  teamLead: { select: { id: true, name: true } },
};

export interface CreateTeamMemberInputAction {
  name: string;
  email: string;
  password?: string;
  roleTitle: string;
  systemRole?: UserRole;
  roleId?: string;
  department?: DepartmentName;
  departmentId?: string;
  loginRole?: LoginRole;
  availability?: AvailabilityStatus;
  location?: string;
  bio?: string;
  teamId?: string | null;
  managerId?: string | null;
  teamLeadId?: string | null;
}

export async function createTeamMemberAction(
  input: CreateTeamMemberInputAction
): Promise<ActionResult<TeamMember>> {
  try {
    const actor = await requirePermission('users.create');

    const parsed = createTeamMemberSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Name, email, and role title are required.',
      };
    }

    const name = parsed.data.name;
    const email = parsed.data.email.toLowerCase();
    const roleTitle = parsed.data.roleTitle;

    const existingEmail = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingEmail) {
      return { ok: false, error: 'A user with this email already exists.' };
    }

    const roleLookup = input.roleId || input.systemRole || 'EMPLOYEE';
    const targetRole = await prisma.role.findFirst({
      where: {
        OR: [{ id: roleLookup }, { name: roleLookup }],
      },
      include: { rolePermissions: { include: { permission: true } } },
    });

    if (!targetRole) {
      return { ok: false, error: `Role "${roleLookup}" not found.` };
    }

    const grantsAdminAuthority =
      targetRole.isAdmin ||
      targetRole.name === 'ADMIN' ||
      targetRole.rolePermissions.some((rp) => rp.permission.isAdminOnly);

    if (grantsAdminAuthority && !actor.isAdmin) {
      return {
        ok: false,
        error:
          'Forbidden: only Admin users can assign ADMIN or privileged roles.',
      };
    }

    const dept = input.departmentId
      ? await prisma.department.findUnique({ where: { id: input.departmentId } })
      : await prisma.department.findUnique({
          where: { name: input.department || actor.departmentName || 'IT' },
        });
    if (!dept) {
      return { ok: false, error: 'Department not found.' };
    }

    const loginRole = normalizeLoginRole(
      input.loginRole,
      dept.name,
      targetRole.isAdmin || targetRole.name === 'ADMIN'
    );

    const initialPassword =
      parsed.data.password && parsed.data.password.length >= 6
        ? parsed.data.password
        : randomBytes(12).toString('base64url');

    const created = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: hashPassword(initialPassword),
        loginRole,
        roleTitle,
        roleId: targetRole.id,
        departmentId: dept.id,
        teamId: input.teamId ?? null,
        managerId: input.managerId ?? null,
        teamLeadId: input.teamLeadId ?? null,
        status: 'ACTIVE',
        availability: input.availability || 'Available',
        avatarColor: pickAvatarColor(email),
        initials: computeInitials(name),
        location: input.location?.trim() || 'Remote',
        joinedDate: todayYmdLocal(),
        bio: input.bio?.trim() || `${roleTitle} in ${dept.name}.`,
      },
      include: USER_INCLUDE,
    });

    await recordAuditLog({
      actor,
      action: 'USER_CREATED',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.name} (${created.email})`,
      metadata: {
        role: targetRole.name,
        department: dept.name,
        loginRole,
      },
    });

    return { ok: true, data: serializeUser(created) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create team member.'),
    };
  }
}

export async function updateTeamMemberAction(
  userId: string,
  updates: Partial<{
    name: string;
    email: string;
    password: string;
    roleTitle: string;
    systemRole: UserRole;
    roleId: string;
    department: DepartmentName;
    departmentId: string;
    loginRole: LoginRole;
    status: UserStatus;
    availability: AvailabilityStatus;
    location: string;
    bio: string;
    initials: string;
    teamId: string | null;
    managerId: string | null;
    teamLeadId: string | null;
  }>
): Promise<ActionResult<TeamMember>> {
  try {
    const actor = await requirePermission('users.edit');

    const parsedId = teamUserIdSchema.safeParse(userId);
    const parsedUpdates = updateTeamMemberSchema.safeParse(updates);
    if (!parsedId.success || !parsedUpdates.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsedUpdates.error?.issues[0]?.message ??
          'Invalid team member update.',
      };
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      include: USER_INCLUDE,
    });
    if (!existing) {
      return { ok: false, error: 'Team member not found.' };
    }

    const existingIsAdmin =
      existing.role.isAdmin || existing.role.name === 'ADMIN';
    if (existingIsAdmin && !actor.isAdmin) {
      return {
        ok: false,
        error:
          'Forbidden: ADMIN accounts cannot be modified or deactivated by non-ADMIN roles.',
      };
    }

    let nextRoleId = existing.roleId;
    let nextRoleName = existing.role.name;
    let nextRoleIsAdmin = existingIsAdmin;

    if (updates.roleId || updates.systemRole) {
      const requestedRoleKey = updates.roleId ?? updates.systemRole!;
      const nextRole = await prisma.role.findFirst({
        where: {
          OR: [{ id: requestedRoleKey }, { name: requestedRoleKey }],
        },
        include: { rolePermissions: { include: { permission: true } } },
      });

      if (!nextRole) {
        return { ok: false, error: `Role "${requestedRoleKey}" not found.` };
      }

      if (nextRole.id !== existing.roleId) {
        if (!actor.isAdmin) {
          return {
            ok: false,
            error: 'Forbidden: only Admin can reassign user roles.',
          };
        }
        nextRoleId = nextRole.id;
        nextRoleName = nextRole.name;
        nextRoleIsAdmin = nextRole.isAdmin || nextRole.name === 'ADMIN';
      }
    }

    // Prevent demoting or deactivating the last active ADMIN
    if (
      existingIsAdmin &&
      ((nextRoleId !== existing.roleId && !nextRoleIsAdmin) ||
        updates.status === 'INACTIVE')
    ) {
      const activeAdminsCount = await prisma.user.count({
        where: {
          status: 'ACTIVE',
          role: { OR: [{ isAdmin: true }, { name: 'ADMIN' }] },
        },
      });
      if (activeAdminsCount <= 1) {
        return {
          ok: false,
          error: 'Cannot demote or deactivate the last active ADMIN account.',
        };
      }
    }

    let nextDepartmentId = existing.departmentId;
    let nextDepartmentName = existing.department.name;
    if (updates.departmentId || updates.department) {
      const dept = updates.departmentId
        ? await prisma.department.findUnique({ where: { id: updates.departmentId } })
        : await prisma.department.findUnique({ where: { name: updates.department! } });
      if (!dept) {
        return { ok: false, error: 'Department not found.' };
      }
      nextDepartmentId = dept.id;
      nextDepartmentName = dept.name;
    }

    if (
      updates.status === 'INACTIVE' &&
      existing.id === actor.id
    ) {
      return { ok: false, error: 'You cannot deactivate your own active session.' };
    }

    const nextName = updates.name?.trim() ?? existing.name;
    const nextEmail = updates.email?.trim().toLowerCase() ?? existing.email;
    const nextLoginRole = normalizeLoginRole(
      updates.loginRole ?? (updates.department ? undefined : existing.loginRole),
      nextDepartmentName,
      nextRoleIsAdmin
    );

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(updates.name !== undefined && {
          name: nextName,
          initials: updates.initials || computeInitials(nextName),
        }),
        ...(updates.email !== undefined && { email: nextEmail }),
        ...(updates.password && updates.password.length >= 6 && {
          passwordHash: hashPassword(updates.password),
        }),
        ...(updates.roleTitle !== undefined && {
          roleTitle: updates.roleTitle.trim(),
        }),
        ...(nextRoleId !== existing.roleId && { roleId: nextRoleId }),
        ...(nextDepartmentId !== existing.departmentId && {
          departmentId: nextDepartmentId,
        }),
        loginRole: nextLoginRole,
        ...(updates.status !== undefined && { status: updates.status }),
        ...(updates.availability !== undefined && {
          availability: updates.availability,
        }),
        ...(updates.location !== undefined && {
          location: updates.location.trim(),
        }),
        ...(updates.bio !== undefined && { bio: updates.bio.trim() }),
        ...(updates.teamId !== undefined && { teamId: updates.teamId }),
        ...(updates.managerId !== undefined && { managerId: updates.managerId }),
        ...(updates.teamLeadId !== undefined && { teamLeadId: updates.teamLeadId }),
      },
      include: USER_INCLUDE,
    });

    const roleChanged = nextRoleId !== existing.roleId;
    const statusChanged =
      updates.status !== undefined && updates.status !== existing.status;

    await recordAuditLog({
      actor,
      action: roleChanged
        ? 'USER_ROLE_CHANGED'
        : statusChanged
        ? updated.status === 'ACTIVE'
          ? 'USER_ACTIVATED'
          : 'USER_DEACTIVATED'
        : 'USER_UPDATED',
      targetType: 'USER',
      targetId: updated.id,
      targetLabel: `${updated.name} (${updated.email})`,
      metadata: roleChanged
        ? { previousRole: existing.role.name, newRole: nextRoleName }
        : statusChanged
        ? { previousStatus: existing.status, newStatus: updated.status }
        : {},
    });

    invalidateAuthCache(userId);
    return { ok: true, data: serializeUser(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update team member.'),
    };
  }
}

export async function getUserByIdAction(
  userId: string
): Promise<ActionResult<TeamMember>> {
  try {
    const actor = await requirePermission('users.view');
    const parsedId = teamUserIdSchema.safeParse(userId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid user ID.' };
    }
    const target = await prisma.user.findUnique({
      where: { id: userId },
      include: USER_INCLUDE,
    });
    if (!target) {
      return { ok: false, error: 'User not found.' };
    }
    if (!actor.isAdmin && actor.id !== target.id && actor.departmentId !== target.departmentId) {
      return { ok: false, error: 'Forbidden: outside your department directory scope.' };
    }
    return { ok: true, data: serializeUser(target) };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err, 'Unable to load user.') };
  }
}

export async function deleteTeamMemberAction(
  userId: string
): Promise<ActionResult> {
  try {
    const actor = await requireAdmin();

    const parsedId = teamUserIdSchema.safeParse(userId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid user ID.' };
    }

    if (userId === actor.id) {
      return { ok: false, error: 'You cannot delete your own Admin account.' };
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!existing) {
      return { ok: false, error: 'User not found.' };
    }

    await prisma.user.delete({ where: { id: userId } });

    await recordAuditLog({
      actor,
      action: 'USER_DELETED',
      targetType: 'USER',
      targetId: existing.id,
      targetLabel: `${existing.name} (${existing.email})`,
    });

    invalidateAuthCache(userId);
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Cannot remove user while they own active projects or tasks. Reassign ownership or mark INACTIVE instead.'
      ),
    };
  }
}
