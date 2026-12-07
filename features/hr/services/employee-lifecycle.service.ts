import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, invalidateAuthCache, type AuthUser } from '@/lib/rbac';
import type { EmploymentType, OnboardingStatus, UserStatus } from '@/types';
import type {
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
} from '../types';
import { getEmployeeDependencySummary } from './employee-directory.service';

const HR_USER_SELECT = {
  id: true,
  workspaceId: true,
  name: true,
  email: true,
  employeeCode: true,
  employmentType: true,
  phone: true,
  onboardingStatus: true,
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
  offboardedAt: true,
  deletedAt: true,
  tokenVersion: true,
  role: { select: { name: true, isAdmin: true } },
  department: { select: { name: true } },
  team: { select: { name: true } },
  manager: { select: { name: true } },
  teamLead: { select: { name: true } },
};

function mapHrEmployee(u: {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  employeeCode: string | null;
  employmentType: string;
  phone: string;
  onboardingStatus: string;
  roleTitle: string;
  roleId: string;
  departmentId: string;
  teamId: string | null;
  managerId: string | null;
  teamLeadId: string | null;
  status: string;
  availability: string;
  avatarColor: string;
  initials: string;
  location: string;
  joinedDate: string;
  bio: string;
  offboardedAt: Date | null;
  deletedAt: Date | null;
  tokenVersion: number;
  role: { name: string; isAdmin: boolean };
  department: { name: string };
  team: { name: string } | null;
  manager: { name: string } | null;
  teamLead: { name: string } | null;
}): HrEmployeeDTO {
  return {
    id: u.id,
    workspaceId: u.workspaceId,
    name: u.name,
    email: u.email,
    employeeCode: u.employeeCode,
    employmentType: (u.employmentType || 'FULL_TIME') as EmploymentType,
    phone: u.phone,
    onboardingStatus: (u.onboardingStatus || 'NOT_STARTED') as OnboardingStatus,
    roleTitle: u.roleTitle,
    roleId: u.roleId,
    roleName: u.role.name,
    departmentId: u.departmentId,
    departmentName: u.department.name,
    teamId: u.teamId,
    teamName: u.team?.name ?? null,
    managerId: u.managerId,
    managerName: u.manager?.name ?? null,
    teamLeadId: u.teamLeadId,
    teamLeadName: u.teamLead?.name ?? null,
    status: u.status as UserStatus,
    availability: u.availability,
    avatarColor: u.avatarColor,
    initials: u.initials,
    location: u.location,
    joinedDate: u.joinedDate,
    bio: u.bio,
    offboardedAt: u.offboardedAt ? u.offboardedAt.toISOString() : null,
    deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
    tokenVersion: u.tokenVersion,
    activeTaskCount: 0,
    projectCount: 0,
  };
}

async function assertNotLastAdminOrForbidden(
  actor: AuthUser,
  target: {
    id: string;
    role: { name: string; isAdmin: boolean };
  },
  operationLabel: string
): Promise<void> {
  if (target.id === actor.id) {
    throw new AuthError(`You cannot ${operationLabel} your own active account.`, 400);
  }
  const targetIsAdmin = target.role.isAdmin || target.role.name === 'ADMIN';
  if (targetIsAdmin && !actor.isAdmin) {
    throw new AuthError(
      `Forbidden: only a Workspace Admin can ${operationLabel} an ADMIN account.`,
      403
    );
  }
  if (targetIsAdmin) {
    const activeAdminsCount = await prisma.user.count({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        role: { OR: [{ isAdmin: true }, { name: 'ADMIN' }] },
      },
    });
    if (activeAdminsCount <= 1) {
      throw new AuthError(
        `Cannot ${operationLabel} the last active ADMIN account.`,
        400
      );
    }
  }
}

async function executeSafeAssignmentHandover(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  sourceUserId: string,
  targetUserId: string
): Promise<{ movedProjects: number; movedOpenTasks: number }> {
  const ownedProjects = await tx.project.findMany({
    where: { ownerId: sourceUserId },
    select: { id: true },
  });

  if (ownedProjects.length > 0) {
    await tx.project.updateMany({
      where: { ownerId: sourceUserId },
      data: { ownerId: targetUserId },
    });

    for (const p of ownedProjects) {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId: p.id, userId: targetUserId } },
        update: { projectRole: 'OWNER' },
        create: {
          projectId: p.id,
          userId: targetUserId,
          projectRole: 'OWNER',
        },
      });
    }
  }

  // Only reassign open/in-flight tasks so completed historical records remain attributed.
  const openTasksResult = await tx.task.updateMany({
    where: {
      assigneeId: sourceUserId,
      status: { not: 'Completed' },
    },
    data: { assigneeId: targetUserId },
  });

  return {
    movedProjects: ownedProjects.length,
    movedOpenTasks: openTasksResult.count,
  };
}

export async function updateEmployeeHrProfile(
  actor: AuthUser,
  workspaceId: string,
  input: {
    userId: string;
    employeeCode?: string | null;
    employmentType?: EmploymentType;
    phone?: string;
    onboardingStatus?: OnboardingStatus;
    roleTitle?: string;
    departmentId?: string;
    teamId?: string | null;
    managerId?: string | null;
    teamLeadId?: string | null;
    location?: string;
    joinedDate?: string;
    bio?: string;
  }
): Promise<HrEmployeeDTO> {
  const existing = await prisma.user.findUnique({
    where: { id: input.userId },
    select: HR_USER_SELECT,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if ((existing.role.isAdmin || existing.role.name === 'ADMIN') && !actor.isAdmin) {
    throw new AuthError(
      'Forbidden: ADMIN profiles cannot be modified by non-ADMIN HR users.',
      403
    );
  }

  const nextDepartmentId = input.departmentId ?? existing.departmentId;
  if (input.departmentId && input.departmentId !== existing.departmentId) {
    const dept = await prisma.department.findUnique({
      where: { id: input.departmentId },
      select: { id: true, workspaceId: true, isActive: true },
    });
    if (!dept || dept.workspaceId !== workspaceId || !dept.isActive) {
      throw new AuthError('Target department must exist and be active.', 400);
    }
  }

  if (input.teamId) {
    const team = await prisma.team.findUnique({
      where: { id: input.teamId },
      select: { id: true, workspaceId: true, departmentId: true, isActive: true },
    });
    if (!team || team.workspaceId !== workspaceId || !team.isActive) {
      throw new AuthError('Selected team must exist and be active.', 400);
    }
    if (team.departmentId !== nextDepartmentId) {
      throw new AuthError(
        'Selected team does not belong to the employee’s department.',
        400
      );
    }
  }

  if (input.managerId) {
    if (input.managerId === existing.id) {
      throw new AuthError('An employee cannot be their own reporting manager.', 400);
    }
    const mgr = await prisma.user.findUnique({
      where: { id: input.managerId },
      select: { id: true, workspaceId: true, status: true, deletedAt: true },
    });
    if (
      !mgr ||
      mgr.workspaceId !== workspaceId ||
      mgr.status !== 'ACTIVE' ||
      mgr.deletedAt !== null
    ) {
      throw new AuthError('Selected manager must be an active employee.', 400);
    }
  }

  if (input.teamLeadId) {
    if (input.teamLeadId === existing.id) {
      throw new AuthError('An employee cannot be their own team lead.', 400);
    }
    const lead = await prisma.user.findUnique({
      where: { id: input.teamLeadId },
      select: { id: true, workspaceId: true, status: true, deletedAt: true },
    });
    if (
      !lead ||
      lead.workspaceId !== workspaceId ||
      lead.status !== 'ACTIVE' ||
      lead.deletedAt !== null
    ) {
      throw new AuthError('Selected team lead must be an active employee.', 400);
    }
  }

  const normalizedCode =
    input.employeeCode === undefined
      ? undefined
      : input.employeeCode?.trim()
        ? input.employeeCode.trim().toUpperCase()
        : null;

  if (normalizedCode) {
    const dup = await prisma.user.findFirst({
      where: {
        workspaceId,
        employeeCode: normalizedCode,
        id: { not: existing.id },
      },
      select: { id: true },
    });
    if (dup) {
      throw new AuthError(
        `Employee code "${normalizedCode}" is already assigned to another employee.`,
        400
      );
    }
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      ...(normalizedCode !== undefined && { employeeCode: normalizedCode }),
      ...(input.employmentType !== undefined && {
        employmentType: input.employmentType,
      }),
      ...(input.phone !== undefined && { phone: input.phone.trim() }),
      ...(input.onboardingStatus !== undefined && {
        onboardingStatus: input.onboardingStatus,
      }),
      ...(input.roleTitle !== undefined && { roleTitle: input.roleTitle.trim() }),
      ...(input.departmentId !== undefined && { departmentId: nextDepartmentId }),
      ...(input.teamId !== undefined && { teamId: input.teamId || null }),
      ...(input.managerId !== undefined && { managerId: input.managerId || null }),
      ...(input.teamLeadId !== undefined && {
        teamLeadId: input.teamLeadId || null,
      }),
      ...(input.location !== undefined && { location: input.location.trim() }),
      ...(input.joinedDate !== undefined && { joinedDate: input.joinedDate.trim() }),
      ...(input.bio !== undefined && { bio: input.bio.trim() }),
    },
    select: HR_USER_SELECT,
  });

  await recordAuditLog({
    actor,
    action: 'USER_HR_UPDATED',
    targetType: 'USER',
    targetId: updated.id,
    targetLabel: `${updated.name} (${updated.email})`,
    metadata: {
      employeeCode: updated.employeeCode,
      employmentType: updated.employmentType,
      onboardingStatus: updated.onboardingStatus,
      departmentId: updated.departmentId,
      teamId: updated.teamId,
    },
  });

  invalidateAuthCache(updated.id);
  return mapHrEmployee(updated);
}

export async function deactivateEmployee(
  actor: AuthUser,
  workspaceId: string,
  input: {
    userId: string;
    reassignToUserId?: string | null;
    reason?: string;
  }
): Promise<{
  employee: HrEmployeeDTO;
  summary: HrEmployeeDependencySummaryDTO;
  reassigned?: { movedProjects: number; movedOpenTasks: number };
}> {
  const existing = await prisma.user.findUnique({
    where: { id: input.userId },
    select: HR_USER_SELECT,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if (existing.deletedAt !== null) {
    throw new AuthError('Soft-deleted employees are already inactive.', 400);
  }

  await assertNotLastAdminOrForbidden(actor, existing, 'deactivate');

  if (input.reassignToUserId) {
    if (input.reassignToUserId === existing.id) {
      throw new AuthError('Reassignment target must be a different active employee.', 400);
    }
    const target = await prisma.user.findUnique({
      where: { id: input.reassignToUserId },
      select: { id: true, workspaceId: true, status: true, deletedAt: true },
    });
    if (
      !target ||
      target.workspaceId !== workspaceId ||
      target.status !== 'ACTIVE' ||
      target.deletedAt !== null
    ) {
      throw new AuthError(
        'Reassignment target must be an active employee in this workspace.',
        400
      );
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    let reassigned: { movedProjects: number; movedOpenTasks: number } | undefined;
    if (input.reassignToUserId) {
      reassigned = await executeSafeAssignmentHandover(
        tx,
        existing.id,
        input.reassignToUserId
      );
    }

    const updated = await tx.user.update({
      where: { id: existing.id },
      data: {
        status: 'INACTIVE',
        tokenVersion: { increment: 1 },
      },
      select: HR_USER_SELECT,
    });

    return { updated, reassigned };
  });

  await recordAuditLog({
    actor,
    action: 'USER_DEACTIVATED',
    targetType: 'USER',
    targetId: existing.id,
    targetLabel: `${existing.name} (${existing.email})`,
    metadata: {
      previousStatus: existing.status,
      newStatus: 'INACTIVE',
      tokenVersionRevoked: true,
      reason: input.reason?.trim() || undefined,
    },
  });

  if (result.reassigned && input.reassignToUserId) {
    await recordAuditLog({
      actor,
      action: 'USER_REASSIGNED',
      targetType: 'USER',
      targetId: existing.id,
      targetLabel: `${existing.name} (${existing.email})`,
      metadata: {
        reassignedToUserId: input.reassignToUserId,
        ...result.reassigned,
      },
    });
  }

  invalidateAuthCache(existing.id);
  const summary = await getEmployeeDependencySummary(workspaceId, existing.id);
  return {
    employee: mapHrEmployee(result.updated),
    summary,
    reassigned: result.reassigned,
  };
}

export async function activateEmployee(
  actor: AuthUser,
  workspaceId: string,
  userId: string
): Promise<HrEmployeeDTO> {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: HR_USER_SELECT,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if (existing.deletedAt !== null) {
    throw new AuthError(
      'Cannot activate a soft-deleted employee directly. Restore the employee record first.',
      400
    );
  }
  if ((existing.role.isAdmin || existing.role.name === 'ADMIN') && !actor.isAdmin) {
    throw new AuthError(
      'Forbidden: only a Workspace Admin can modify an ADMIN account.',
      403
    );
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: { status: 'ACTIVE' },
    select: HR_USER_SELECT,
  });

  await recordAuditLog({
    actor,
    action: 'USER_ACTIVATED',
    targetType: 'USER',
    targetId: updated.id,
    targetLabel: `${updated.name} (${updated.email})`,
    metadata: { previousStatus: existing.status, newStatus: 'ACTIVE' },
  });

  invalidateAuthCache(updated.id);
  return mapHrEmployee(updated);
}

export async function softDeleteEmployee(
  actor: AuthUser,
  workspaceId: string,
  input: {
    userId: string;
    reassignToUserId?: string | null;
    acknowledgeOutstanding?: boolean;
  }
): Promise<{
  employee: HrEmployeeDTO;
  reassigned?: { movedProjects: number; movedOpenTasks: number };
}> {
  const existing = await prisma.user.findUnique({
    where: { id: input.userId },
    select: HR_USER_SELECT,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if (existing.deletedAt !== null) {
    throw new AuthError('Employee is already soft-deleted.', 400);
  }

  await assertNotLastAdminOrForbidden(actor, existing, 'soft-delete');

  const summary = await getEmployeeDependencySummary(workspaceId, existing.id);
  const hasOutstandingWork =
    summary.ownedProjectCount > 0 || summary.openAssignedTaskCount > 0;

  if (hasOutstandingWork && !input.reassignToUserId && !input.acknowledgeOutstanding) {
    throw new AuthError(
      `Employee owns ${summary.ownedProjectCount} project(s) and has ${summary.openAssignedTaskCount} open task(s). Select an active employee for reassignment or confirm preservation before soft-deleting.`,
      400
    );
  }

  if (input.reassignToUserId) {
    if (input.reassignToUserId === existing.id) {
      throw new AuthError('Reassignment target must be another active employee.', 400);
    }
    const target = await prisma.user.findUnique({
      where: { id: input.reassignToUserId },
      select: { id: true, workspaceId: true, status: true, deletedAt: true },
    });
    if (
      !target ||
      target.workspaceId !== workspaceId ||
      target.status !== 'ACTIVE' ||
      target.deletedAt !== null
    ) {
      throw new AuthError(
        'Reassignment target must be an active employee in this workspace.',
        400
      );
    }
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    let reassigned: { movedProjects: number; movedOpenTasks: number } | undefined;
    if (input.reassignToUserId) {
      reassigned = await executeSafeAssignmentHandover(
        tx,
        existing.id,
        input.reassignToUserId
      );
    }

    const updated = await tx.user.update({
      where: { id: existing.id },
      data: {
        status: 'INACTIVE',
        deletedAt: now,
        offboardedAt: existing.offboardedAt ?? now,
        tokenVersion: { increment: 1 },
      },
      select: HR_USER_SELECT,
    });

    return { updated, reassigned };
  });

  await recordAuditLog({
    actor,
    action: 'USER_SOFT_DELETED',
    targetType: 'USER',
    targetId: existing.id,
    targetLabel: `${existing.name} (${existing.email})`,
    metadata: {
      preservedHistory: true,
      ownedProjectCount: summary.ownedProjectCount,
      openAssignedTaskCount: summary.openAssignedTaskCount,
      reassignedToUserId: input.reassignToUserId ?? null,
    },
  });

  if (result.reassigned && input.reassignToUserId) {
    await recordAuditLog({
      actor,
      action: 'USER_REASSIGNED',
      targetType: 'USER',
      targetId: existing.id,
      targetLabel: `${existing.name} (${existing.email})`,
      metadata: {
        reassignedToUserId: input.reassignToUserId,
        ...result.reassigned,
      },
    });
  }

  invalidateAuthCache(existing.id);
  return {
    employee: mapHrEmployee(result.updated),
    reassigned: result.reassigned,
  };
}

export async function restoreEmployee(
  actor: AuthUser,
  workspaceId: string,
  userId: string,
  activateImmediately = false
): Promise<HrEmployeeDTO> {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: HR_USER_SELECT,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if (existing.deletedAt === null) {
    throw new AuthError('Employee is not soft-deleted.', 400);
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      deletedAt: null,
      status: activateImmediately ? 'ACTIVE' : 'INACTIVE',
      tokenVersion: { increment: 1 },
    },
    select: HR_USER_SELECT,
  });

  await recordAuditLog({
    actor,
    action: 'USER_RESTORED',
    targetType: 'USER',
    targetId: updated.id,
    targetLabel: `${updated.name} (${updated.email})`,
    metadata: { status: updated.status },
  });

  invalidateAuthCache(updated.id);
  return mapHrEmployee(updated);
}

export async function revokeEmployeeSessions(
  actor: AuthUser,
  workspaceId: string,
  userId: string
): Promise<{ tokenVersion: number }> {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      email: true,
      role: { select: { name: true, isAdmin: true } },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if ((existing.role.isAdmin || existing.role.name === 'ADMIN') && !actor.isAdmin) {
    throw new AuthError(
      'Forbidden: only a Workspace Admin can revoke an ADMIN session.',
      403
    );
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });

  await recordAuditLog({
    actor,
    action: 'USER_SESSIONS_REVOKED',
    targetType: 'USER',
    targetId: existing.id,
    targetLabel: `${existing.name} (${existing.email})`,
    metadata: { tokenVersion: updated.tokenVersion },
  });

  invalidateAuthCache(existing.id);
  return { tokenVersion: updated.tokenVersion };
}
