import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, invalidateAuthCache, type AuthUser } from '@/lib/rbac';
import type { HrDepartmentDTO, PaginatedResult } from '../types';

export function checkDepartmentDeletionSafety(counts: {
  employeeCount: number;
  teamCount: number;
  projectCount: number;
  reassignDepartmentId?: string | null;
}): { safe: true } | { safe: false; reason: string } {
  const totalDeps =
    counts.employeeCount + counts.teamCount + counts.projectCount;
  if (totalDeps > 0 && !counts.reassignDepartmentId) {
    return {
      safe: false,
      reason: `Cannot delete department while ${counts.employeeCount} employee(s), ${counts.teamCount} team(s), and ${counts.projectCount} project(s) remain assigned. Select a target department to safely reassign them first.`,
    };
  }
  return { safe: true };
}

function serializeDepartment(d: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  isActive: boolean;
  headId: string | null;
  head: { name: string; email: string } | null;
  createdAt: Date;
  updatedAt: Date;
  users: Array<{ id: string; status: string }>;
  _count: { teams: number; projects: number };
}): HrDepartmentDTO {
  return {
    id: d.id,
    workspaceId: d.workspaceId,
    name: d.name,
    description: d.description,
    isActive: d.isActive,
    headId: d.headId,
    headName: d.head?.name ?? null,
    headEmail: d.head?.email ?? null,
    employeeCount: d.users.length,
    activeEmployeeCount: d.users.filter((u) => u.status === 'ACTIVE').length,
    teamCount: d._count.teams,
    projectCount: d._count.projects,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export async function listDepartments(
  workspaceId: string,
  params: {
    search?: string;
    status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
    page?: number;
    pageSize?: number;
  }
): Promise<PaginatedResult<HrDepartmentDTO>> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 12));
  const search = params.search?.trim() ?? '';

  const where: Prisma.DepartmentWhereInput = {
    workspaceId,
    ...(params.status === 'ACTIVE' && { isActive: true }),
    ...(params.status === 'INACTIVE' && { isActive: false }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ],
    }),
  };

  const [total, rows] = await Promise.all([
    prisma.department.count({ where }),
    prisma.department.findMany({
      where,
      include: {
        head: { select: { name: true, email: true } },
        users: {
          where: { deletedAt: null },
          select: { id: true, status: true },
        },
        _count: { select: { teams: true, projects: true } },
      },
      orderBy: { name: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    items: rows.map(serializeDepartment),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

async function validateDepartmentHead(
  workspaceId: string,
  headId: string | null | undefined
): Promise<void> {
  if (!headId) return;
  const head = await prisma.user.findUnique({
    where: { id: headId },
    select: { id: true, workspaceId: true, status: true, deletedAt: true },
  });
  if (
    !head ||
    head.workspaceId !== workspaceId ||
    head.status !== 'ACTIVE' ||
    head.deletedAt !== null
  ) {
    throw new AuthError(
      'Selected department head must be an active employee in this workspace.',
      400
    );
  }
}

export async function createDepartment(
  actor: AuthUser,
  workspaceId: string,
  input: {
    name: string;
    description?: string;
    headId?: string | null;
    isActive?: boolean;
  }
): Promise<HrDepartmentDTO> {
  const existing = await prisma.department.findUnique({
    where: { name: input.name.trim() },
    select: { id: true },
  });
  if (existing) {
    throw new AuthError(`Department "${input.name.trim()}" already exists.`, 400);
  }

  await validateDepartmentHead(workspaceId, input.headId);

  const created = await prisma.department.create({
    data: {
      workspaceId,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      headId: input.headId || null,
      isActive: input.isActive ?? true,
    },
    include: {
      head: { select: { name: true, email: true } },
      users: { where: { deletedAt: null }, select: { id: true, status: true } },
      _count: { select: { teams: true, projects: true } },
    },
  });

  await recordAuditLog({
    actor,
    action: 'DEPARTMENT_CREATED',
    targetType: 'DEPARTMENT',
    targetId: created.id,
    targetLabel: created.name,
    metadata: {
      workspaceId,
      headId: created.headId,
      isActive: created.isActive,
    },
  });

  return serializeDepartment(created);
}

export async function updateDepartment(
  actor: AuthUser,
  workspaceId: string,
  input: {
    id: string;
    name?: string;
    description?: string;
    headId?: string | null;
    isActive?: boolean;
  }
): Promise<HrDepartmentDTO> {
  const existing = await prisma.department.findUnique({
    where: { id: input.id },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Department not found.', 404);
  }

  if (input.name && input.name.trim() !== existing.name) {
    if (existing.name === 'Admin') {
      throw new AuthError('The core Admin department cannot be renamed.', 400);
    }
    const conflict = await prisma.department.findUnique({
      where: { name: input.name.trim() },
      select: { id: true },
    });
    if (conflict && conflict.id !== existing.id) {
      throw new AuthError(`Department "${input.name.trim()}" already exists.`, 400);
    }
  }

  if (input.headId !== undefined) {
    await validateDepartmentHead(workspaceId, input.headId);
  }

  if (existing.name === 'Admin' && input.isActive === false) {
    throw new AuthError('The core Admin department cannot be deactivated.', 400);
  }

  const updated = await prisma.department.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.description !== undefined && {
        description: input.description.trim(),
      }),
      ...(input.headId !== undefined && { headId: input.headId || null }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    },
    include: {
      head: { select: { name: true, email: true } },
      users: { where: { deletedAt: null }, select: { id: true, status: true } },
      _count: { select: { teams: true, projects: true } },
    },
  });

  await recordAuditLog({
    actor,
    action: 'DEPARTMENT_UPDATED',
    targetType: 'DEPARTMENT',
    targetId: updated.id,
    targetLabel: updated.name,
    metadata: {
      previousName: existing.name,
      isActive: updated.isActive,
      headId: updated.headId,
    },
  });

  invalidateAuthCache();
  return serializeDepartment(updated);
}

export async function toggleDepartmentStatus(
  actor: AuthUser,
  workspaceId: string,
  id: string,
  isActive: boolean
): Promise<HrDepartmentDTO> {
  const existing = await prisma.department.findUnique({ where: { id } });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Department not found.', 404);
  }
  if (existing.name === 'Admin' && !isActive) {
    throw new AuthError('The core Admin department cannot be deactivated.', 400);
  }

  const updated = await prisma.department.update({
    where: { id },
    data: { isActive },
    include: {
      head: { select: { name: true, email: true } },
      users: { where: { deletedAt: null }, select: { id: true, status: true } },
      _count: { select: { teams: true, projects: true } },
    },
  });

  await recordAuditLog({
    actor,
    action: isActive ? 'DEPARTMENT_ACTIVATED' : 'DEPARTMENT_DEACTIVATED',
    targetType: 'DEPARTMENT',
    targetId: updated.id,
    targetLabel: updated.name,
    metadata: { previousActive: existing.isActive, isActive },
  });

  return serializeDepartment(updated);
}

export async function deleteDepartment(
  actor: AuthUser,
  workspaceId: string,
  id: string,
  reassignDepartmentId?: string | null
): Promise<void> {
  const existing = await prisma.department.findUnique({
    where: { id },
    include: {
      teams: { select: { id: true, name: true } },
      _count: { select: { users: true, teams: true, projects: true } },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Department not found.', 404);
  }
  if (existing.name === 'Admin') {
    throw new AuthError('The core Admin department cannot be deleted.', 400);
  }

  const safety = checkDepartmentDeletionSafety({
    employeeCount: existing._count.users,
    teamCount: existing._count.teams,
    projectCount: existing._count.projects,
    reassignDepartmentId,
  });
  if (!safety.safe) {
    throw new AuthError(safety.reason, 400);
  }

  if (reassignDepartmentId) {
    if (reassignDepartmentId === existing.id) {
      throw new AuthError('Reassignment department must be different.', 400);
    }
    const targetDept = await prisma.department.findUnique({
      where: { id: reassignDepartmentId },
      include: { teams: { select: { name: true } } },
    });
    if (
      !targetDept ||
      targetDept.workspaceId !== workspaceId ||
      !targetDept.isActive
    ) {
      throw new AuthError(
        'Target reassignment department must exist and be active in this workspace.',
        400
      );
    }

    const targetTeamNames = new Set(
      targetDept.teams.map((t) => t.name.toLowerCase())
    );
    const conflictTeam = existing.teams.find((t) =>
      targetTeamNames.has(t.name.toLowerCase())
    );
    if (conflictTeam) {
      throw new AuthError(
        `Target department already has a team named "${conflictTeam.name}". Rename or merge that team before reassigning.`,
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { departmentId: existing.id },
        data: { departmentId: targetDept.id },
      });
      await tx.team.updateMany({
        where: { departmentId: existing.id },
        data: { departmentId: targetDept.id },
      });
      await tx.project.updateMany({
        where: { departmentId: existing.id },
        data: { departmentId: targetDept.id },
      });
      await tx.department.delete({ where: { id: existing.id } });
    });

    await recordAuditLog({
      actor,
      action: 'DEPARTMENT_DELETED',
      targetType: 'DEPARTMENT',
      targetId: existing.id,
      targetLabel: existing.name,
      metadata: {
        reassignedToDepartmentId: targetDept.id,
        reassignedToDepartmentName: targetDept.name,
        movedUsers: existing._count.users,
        movedTeams: existing._count.teams,
        movedProjects: existing._count.projects,
      },
    });
  } else {
    await prisma.department.delete({ where: { id: existing.id } });
    await recordAuditLog({
      actor,
      action: 'DEPARTMENT_DELETED',
      targetType: 'DEPARTMENT',
      targetId: existing.id,
      targetLabel: existing.name,
    });
  }

  invalidateAuthCache();
}
