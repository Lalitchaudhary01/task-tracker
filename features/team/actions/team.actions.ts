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
  EmploymentType,
  LoginRole,
  OnboardingStatus,
  TeamMember,
  UserRole,
  UserStatus,
} from '@/types';
import {
  getEmployeeDependencySummary,
  queryEmployeesPaginated,
} from '@/features/hr/services/employee-directory.service';
import {
  softDeleteEmployee,
} from '@/features/hr/services/employee-lifecycle.service';
import {
  ensureDefaultOnboardingTemplates,
  initiateOnboardingInsideTransaction,
} from '@/features/hr/services/onboarding.service';
import type {
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
  PaginatedResult,
} from '@/features/hr/types';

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
  employeeCode?: string | null;
  employmentType?: EmploymentType;
  phone?: string;
  onboardingStatus?: OnboardingStatus;
  onboardingTemplateId?: string | null;
  joiningDate?: string;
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
    if (!dept || dept.workspaceId !== actor.workspaceId) {
      return { ok: false, error: 'Department not found.' };
    }
    if (!dept.isActive) {
      return { ok: false, error: 'Cannot assign new users to an inactive department.' };
    }

    const normalizedEmployeeCode = parsed.data.employeeCode?.trim()
      ? parsed.data.employeeCode.trim().toUpperCase()
      : null;

    if (normalizedEmployeeCode) {
      const codeExists = await prisma.user.findFirst({
        where: {
          workspaceId: actor.workspaceId,
          employeeCode: normalizedEmployeeCode,
        },
        select: { id: true },
      });
      if (codeExists) {
        return {
          ok: false,
          error: `Employee code "${normalizedEmployeeCode}" already exists.`,
        };
      }
    }

    if (input.teamId) {
      const team = await prisma.team.findUnique({
        where: { id: input.teamId },
        select: { id: true, workspaceId: true, departmentId: true, isActive: true },
      });
      if (!team || team.workspaceId !== actor.workspaceId || !team.isActive) {
        return { ok: false, error: 'Selected team must exist and be active.' };
      }
      if (team.departmentId !== dept.id) {
        return {
          ok: false,
          error: 'Selected team does not belong to the chosen department.',
        };
      }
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

    const requestedTemplateId = parsed.data.onboardingTemplateId?.trim() || null;
    if (requestedTemplateId) {
      const canAssignOnboarding =
        actor.isAdmin ||
        actor.roleName === 'ADMIN' ||
        actor.permissions.includes('hr.onboarding.assign') ||
        actor.permissions.includes('hr.onboarding.manage');
      if (!canAssignOnboarding) {
        return {
          ok: false,
          error:
            'Forbidden: missing hr.onboarding.assign or hr.onboarding.manage permission to assign an onboarding template.',
        };
      }
      await ensureDefaultOnboardingTemplates(actor.workspaceId, actor.id);
    }

    const joinedDateYmd = parsed.data.joiningDate?.trim() || todayYmdLocal();

    const created = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          workspaceId: actor.workspaceId,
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
          employeeCode: normalizedEmployeeCode,
          employmentType: parsed.data.employmentType ?? 'FULL_TIME',
          phone: parsed.data.phone?.trim() ?? '',
          // Never auto-mark onboarding COMPLETED on user creation
          onboardingStatus:
            parsed.data.onboardingStatus === 'IN_PROGRESS' ||
            parsed.data.onboardingStatus === 'ON_HOLD'
              ? parsed.data.onboardingStatus
              : 'NOT_STARTED',
          status: 'ACTIVE',
          availability: input.availability || 'Available',
          avatarColor: pickAvatarColor(email),
          initials: computeInitials(name),
          location: input.location?.trim() || 'Remote',
          joinedDate: joinedDateYmd,
          bio: input.bio?.trim() || `${roleTitle} in ${dept.name}.`,
        },
        include: USER_INCLUDE,
      });

      if (requestedTemplateId) {
        await initiateOnboardingInsideTransaction(tx, {
          workspaceId: actor.workspaceId,
          actor,
          employeeId: createdUser.id,
          templateId: requestedTemplateId,
          joiningDate: joinedDateYmd,
          managerId: createdUser.managerId,
        });
        const refreshed = await tx.user.findUnique({
          where: { id: createdUser.id },
          include: USER_INCLUDE,
        });
        if (refreshed) return refreshed;
      }

      return createdUser;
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
    employeeCode: string | null;
    employmentType: EmploymentType;
    phone: string;
    onboardingStatus: OnboardingStatus;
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
    if (!existing || existing.workspaceId !== actor.workspaceId) {
      return { ok: false, error: 'Team member not found.' };
    }
    if (existing.deletedAt !== null) {
      return {
        ok: false,
        error: 'Soft-deleted accounts cannot be edited until restored in HR.',
      };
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

    if (updates.teamId) {
      const targetTeam = await prisma.team.findUnique({
        where: { id: updates.teamId },
        select: { id: true, workspaceId: true, departmentId: true, isActive: true },
      });
      if (
        !targetTeam ||
        targetTeam.workspaceId !== actor.workspaceId ||
        !targetTeam.isActive
      ) {
        return { ok: false, error: 'Selected team must exist and be active.' };
      }
      if (targetTeam.departmentId !== nextDepartmentId) {
        return {
          ok: false,
          error: 'Selected team does not belong to the employee’s department.',
        };
      }
    }

    const normalizedEmployeeCode =
      updates.employeeCode === undefined
        ? undefined
        : updates.employeeCode?.trim()
          ? updates.employeeCode.trim().toUpperCase()
          : null;

    if (normalizedEmployeeCode) {
      const dupCode = await prisma.user.findFirst({
        where: {
          workspaceId: actor.workspaceId,
          employeeCode: normalizedEmployeeCode,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (dupCode) {
        return {
          ok: false,
          error: `Employee code "${normalizedEmployeeCode}" is already in use.`,
        };
      }
    }

    const nextName = updates.name?.trim() ?? existing.name;
    const nextEmail = updates.email?.trim().toLowerCase() ?? existing.email;
    const nextLoginRole = normalizeLoginRole(
      updates.loginRole ?? (updates.department ? undefined : existing.loginRole),
      nextDepartmentName,
      nextRoleIsAdmin
    );

    const passwordReset = Boolean(updates.password && updates.password.length >= 6);
    const shouldRevokeSessions =
      updates.status === 'INACTIVE' ||
      nextRoleId !== existing.roleId ||
      passwordReset;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(updates.name !== undefined && {
          name: nextName,
          initials: updates.initials || computeInitials(nextName),
        }),
        ...(updates.email !== undefined && { email: nextEmail }),
        ...(passwordReset && {
          passwordHash: hashPassword(updates.password!),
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
        ...(normalizedEmployeeCode !== undefined && {
          employeeCode: normalizedEmployeeCode,
        }),
        ...(updates.employmentType !== undefined && {
          employmentType: updates.employmentType,
        }),
        ...(updates.phone !== undefined && { phone: updates.phone.trim() }),
        ...(updates.onboardingStatus !== undefined && {
          onboardingStatus: updates.onboardingStatus,
        }),
        ...(shouldRevokeSessions && { tokenVersion: { increment: 1 } }),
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
  userId: string,
  options?: {
    reassignToUserId?: string | null;
    acknowledgeOutstanding?: boolean;
  }
): Promise<ActionResult> {
  try {
    const actor = await requireAdmin();

    const parsedId = teamUserIdSchema.safeParse(userId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid user ID.' };
    }

    await softDeleteEmployee(actor, actor.workspaceId, {
      userId,
      reassignToUserId: options?.reassignToUserId ?? null,
      acknowledgeOutstanding: options?.acknowledgeOutstanding ?? false,
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to soft-delete user. Check active assignments or provide a reassignment target.'
      ),
    };
  }
}

export async function listUsersDirectoryAction(input?: {
  search?: string;
  departmentId?: string;
  teamId?: string;
  roleId?: string;
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED';
  employmentType?: 'ALL' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<PaginatedResult<HrEmployeeDTO>>> {
  try {
    const actor = await requirePermission('users.view');
    const data = await queryEmployeesPaginated(actor.workspaceId, {
      search: input?.search ?? '',
      departmentId: input?.departmentId ?? 'ALL',
      teamId: input?.teamId ?? 'ALL',
      roleId: input?.roleId ?? 'ALL',
      status: input?.status ?? 'ALL',
      employmentType: input?.employmentType ?? 'ALL',
      includeDeleted: input?.status === 'DELETED',
      page: input?.page ?? 1,
      pageSize: input?.pageSize ?? 12,
    });
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load paginated user directory.'),
    };
  }
}

export async function getUserLifecycleDependenciesAction(
  userId: string
): Promise<ActionResult<HrEmployeeDependencySummaryDTO>> {
  try {
    const actor = await requirePermission(['users.edit', 'users.delete']);
    const parsedId = teamUserIdSchema.safeParse(userId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid user ID.' };
    }
    const data = await getEmployeeDependencySummary(actor.workspaceId, parsedId.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load dependency summary.'),
    };
  }
}
