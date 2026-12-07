import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, invalidateAuthCache, type AuthUser } from '@/lib/rbac';
import type { UserStatus } from '@/types';
import type { HrTeamDTO, PaginatedResult } from '../types';

export interface TeamLeadValidationTarget {
  id: string;
  workspaceId: string;
  departmentId: string;
  teamId: string | null;
  status: string;
  deletedAt: Date | null;
}

export function validateTeamLeadCandidate(
  lead: TeamLeadValidationTarget | null | undefined,
  workspaceId: string,
  targetDepartmentId: string,
  targetTeamId?: string | null
): { valid: true } | { valid: false; error: string } {
  if (!lead || lead.workspaceId !== workspaceId) {
    return { valid: false, error: 'Selected team lead was not found in this workspace.' };
  }
  if (lead.deletedAt !== null || lead.status !== 'ACTIVE') {
    return { valid: false, error: 'Selected team lead must be an active employee.' };
  }
  if (lead.departmentId !== targetDepartmentId) {
    return {
      valid: false,
      error: 'Selected team lead must belong to the same department as the team.',
    };
  }
  if (targetTeamId) {
    if (lead.teamId !== null && lead.teamId !== targetTeamId) {
      return {
        valid: false,
        error:
          'Selected team lead currently belongs to a different team. Reassign their team first.',
      };
    }
  } else if (lead.teamId !== null) {
    return {
      valid: false,
      error:
        'Selected team lead is already assigned to another team. Unassign them before leading a new team.',
    };
  }
  return { valid: true };
}

function serializeTeam(t: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  isActive: boolean;
  departmentId: string;
  department: { name: string; isActive: boolean };
  leadId: string | null;
  lead: { name: string; email: string } | null;
  members: Array<{
    id: string;
    name: string;
    email: string;
    roleTitle: string;
    status: string;
    avatarColor: string;
    initials: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}): HrTeamDTO {
  return {
    id: t.id,
    workspaceId: t.workspaceId,
    name: t.name,
    description: t.description,
    isActive: t.isActive,
    departmentId: t.departmentId,
    departmentName: t.department.name,
    departmentIsActive: t.department.isActive,
    leadId: t.leadId,
    leadName: t.lead?.name ?? null,
    leadEmail: t.lead?.email ?? null,
    memberCount: t.members.length,
    activeMemberCount: t.members.filter((m) => m.status === 'ACTIVE').length,
    members: t.members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      roleTitle: m.roleTitle,
      status: m.status as UserStatus,
      avatarColor: m.avatarColor,
      initials: m.initials,
    })),
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

const TEAM_INCLUDE = {
  department: { select: { name: true, isActive: true } },
  lead: { select: { name: true, email: true } },
  members: {
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      roleTitle: true,
      status: true,
      avatarColor: true,
      initials: true,
    },
    orderBy: { name: 'asc' as const },
  },
};

export async function listTeams(
  workspaceId: string,
  params: {
    search?: string;
    departmentId?: string;
    status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
    page?: number;
    pageSize?: number;
  }
): Promise<PaginatedResult<HrTeamDTO>> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 12));
  const search = params.search?.trim() ?? '';

  const where: Prisma.TeamWhereInput = {
    workspaceId,
    ...(params.departmentId &&
      params.departmentId !== 'ALL' && { departmentId: params.departmentId }),
    ...(params.status === 'ACTIVE' && { isActive: true }),
    ...(params.status === 'INACTIVE' && { isActive: false }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { department: { name: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [total, rows] = await Promise.all([
    prisma.team.count({ where }),
    prisma.team.findMany({
      where,
      include: TEAM_INCLUDE,
      orderBy: [{ department: { name: 'asc' } }, { name: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    items: rows.map(serializeTeam),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createTeam(
  actor: AuthUser,
  workspaceId: string,
  input: {
    name: string;
    description?: string;
    departmentId: string;
    leadId?: string | null;
    isActive?: boolean;
  }
): Promise<HrTeamDTO> {
  const department = await prisma.department.findUnique({
    where: { id: input.departmentId },
  });
  if (!department || department.workspaceId !== workspaceId) {
    throw new AuthError('Department not found in this workspace.', 404);
  }
  if (!department.isActive) {
    throw new AuthError('Cannot create a team inside an inactive department.', 400);
  }

  const dup = await prisma.team.findUnique({
    where: {
      departmentId_name: {
        departmentId: department.id,
        name: input.name.trim(),
      },
    },
    select: { id: true },
  });
  if (dup) {
    throw new AuthError(
      `Team "${input.name.trim()}" already exists in ${department.name}.`,
      400
    );
  }

  if (input.leadId) {
    const lead = await prisma.user.findUnique({
      where: { id: input.leadId },
      select: {
        id: true,
        workspaceId: true,
        departmentId: true,
        teamId: true,
        status: true,
        deletedAt: true,
      },
    });
    const validation = validateTeamLeadCandidate(
      lead,
      workspaceId,
      department.id,
      null
    );
    if (!validation.valid) {
      throw new AuthError(validation.error, 400);
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const team = await tx.team.create({
      data: {
        workspaceId,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        departmentId: department.id,
        leadId: input.leadId || null,
        isActive: input.isActive ?? true,
      },
    });

    if (input.leadId) {
      await tx.user.update({
        where: { id: input.leadId },
        data: { teamId: team.id },
      });
    }

    return tx.team.findUniqueOrThrow({
      where: { id: team.id },
      include: TEAM_INCLUDE,
    });
  });

  await recordAuditLog({
    actor,
    action: 'TEAM_CREATED',
    targetType: 'TEAM',
    targetId: created.id,
    targetLabel: `${created.name} (${department.name})`,
    metadata: {
      departmentId: department.id,
      leadId: created.leadId,
      isActive: created.isActive,
    },
  });

  invalidateAuthCache();
  return serializeTeam(created);
}

export async function updateTeam(
  actor: AuthUser,
  workspaceId: string,
  input: {
    id: string;
    name?: string;
    description?: string;
    departmentId?: string;
    leadId?: string | null;
    isActive?: boolean;
  }
): Promise<HrTeamDTO> {
  const existing = await prisma.team.findUnique({
    where: { id: input.id },
    include: {
      members: { where: { deletedAt: null }, select: { id: true } },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Team not found.', 404);
  }

  const nextDepartmentId = input.departmentId ?? existing.departmentId;
  if (nextDepartmentId !== existing.departmentId) {
    const dept = await prisma.department.findUnique({
      where: { id: nextDepartmentId },
    });
    if (!dept || dept.workspaceId !== workspaceId || !dept.isActive) {
      throw new AuthError(
        'Target department must exist and be active in this workspace.',
        400
      );
    }
    if (existing.members.length > 0) {
      throw new AuthError(
        'Reassign or remove active team members before changing the team department.',
        400
      );
    }
  }

  const nextName = input.name?.trim() ?? existing.name;
  if (
    nextName !== existing.name ||
    nextDepartmentId !== existing.departmentId
  ) {
    const dup = await prisma.team.findUnique({
      where: {
        departmentId_name: {
          departmentId: nextDepartmentId,
          name: nextName,
        },
      },
      select: { id: true },
    });
    if (dup && dup.id !== existing.id) {
      throw new AuthError(`Team "${nextName}" already exists in the selected department.`, 400);
    }
  }

  const effectiveLeadId =
    input.leadId !== undefined ? input.leadId : existing.leadId;

  if (effectiveLeadId) {
    const lead = await prisma.user.findUnique({
      where: { id: effectiveLeadId },
      select: {
        id: true,
        workspaceId: true,
        departmentId: true,
        teamId: true,
        status: true,
        deletedAt: true,
      },
    });
    const validation = validateTeamLeadCandidate(
      lead,
      workspaceId,
      nextDepartmentId,
      existing.id
    );
    if (!validation.valid) {
      throw new AuthError(validation.error, 400);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.team.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        ...(input.description !== undefined && {
          description: input.description.trim(),
        }),
        departmentId: nextDepartmentId,
        ...(input.leadId !== undefined && { leadId: input.leadId || null }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
      },
    });

    if (input.leadId) {
      await tx.user.update({
        where: { id: input.leadId },
        data: { teamId: row.id },
      });
    }

    return tx.team.findUniqueOrThrow({
      where: { id: row.id },
      include: TEAM_INCLUDE,
    });
  });

  await recordAuditLog({
    actor,
    action: 'TEAM_UPDATED',
    targetType: 'TEAM',
    targetId: updated.id,
    targetLabel: `${updated.name} (${updated.department.name})`,
    metadata: {
      departmentId: updated.departmentId,
      leadId: updated.leadId,
      isActive: updated.isActive,
    },
  });

  invalidateAuthCache();
  return serializeTeam(updated);
}

export async function toggleTeamStatus(
  actor: AuthUser,
  workspaceId: string,
  id: string,
  isActive: boolean
): Promise<HrTeamDTO> {
  const existing = await prisma.team.findUnique({
    where: { id },
    include: { department: { select: { name: true } } },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Team not found.', 404);
  }

  const updated = await prisma.team.update({
    where: { id },
    data: { isActive },
    include: TEAM_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: isActive ? 'TEAM_ACTIVATED' : 'TEAM_DEACTIVATED',
    targetType: 'TEAM',
    targetId: updated.id,
    targetLabel: `${updated.name} (${updated.department.name})`,
    metadata: { previousActive: existing.isActive, isActive },
  });

  return serializeTeam(updated);
}

export async function deleteTeam(
  actor: AuthUser,
  workspaceId: string,
  id: string,
  reassignToTeamId?: string | null
): Promise<void> {
  const existing = await prisma.team.findUnique({
    where: { id },
    include: {
      department: { select: { name: true } },
      _count: { select: { members: true } },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Team not found.', 404);
  }

  const activeOrHistoricalUsersCount = await prisma.user.count({
    where: { teamId: id },
  });

  if (activeOrHistoricalUsersCount > 0) {
    if (!reassignToTeamId) {
      throw new AuthError(
        `Cannot delete team "${existing.name}" while ${activeOrHistoricalUsersCount} employee(s) remain assigned. Select a target team in the same department to reassign them first.`,
        400
      );
    }
    if (reassignToTeamId === existing.id) {
      throw new AuthError('Reassignment team must be different.', 400);
    }

    const targetTeam = await prisma.team.findUnique({
      where: { id: reassignToTeamId },
    });
    if (
      !targetTeam ||
      targetTeam.workspaceId !== workspaceId ||
      !targetTeam.isActive ||
      targetTeam.departmentId !== existing.departmentId
    ) {
      throw new AuthError(
        'Target reassignment team must be an active team inside the same department.',
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { teamId: existing.id },
        data: { teamId: targetTeam.id },
      });
      await tx.team.delete({ where: { id: existing.id } });
    });

    await recordAuditLog({
      actor,
      action: 'TEAM_DELETED',
      targetType: 'TEAM',
      targetId: existing.id,
      targetLabel: `${existing.name} (${existing.department.name})`,
      metadata: {
        reassignedToTeamId: targetTeam.id,
        reassignedToTeamName: targetTeam.name,
        movedMembers: activeOrHistoricalUsersCount,
      },
    });
  } else {
    await prisma.team.delete({ where: { id: existing.id } });
    await recordAuditLog({
      actor,
      action: 'TEAM_DELETED',
      targetType: 'TEAM',
      targetId: existing.id,
      targetLabel: `${existing.name} (${existing.department.name})`,
    });
  }

  invalidateAuthCache();
}
