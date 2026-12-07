'use server';

import { prisma } from '@/lib/prisma';
import {
  addProjectMemberSchema,
  createProjectSchema,
  projectIdSchema,
  removeProjectMemberSchema,
  updateProjectSchema,
} from '../schemas/projects.schemas';
import {
  canAccessProject,
  getActionErrorMessage,
  invalidateAuthCache,
  isUserAssignable,
  requirePermission,
} from '@/lib/rbac';
import { serializeProject } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import type { ActionResult, DepartmentName, Project, ProjectStatus } from '@/types';

export interface CreateProjectInputAction {
  name: string;
  code: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  department?: DepartmentName;
  departmentId?: string;
}

async function resolveOperationalProjectMemberIds(
  ownerId: string,
  candidateIds: string[]
): Promise<string[]> {
  const uniqueIds = Array.from(new Set([ownerId, ...candidateIds].filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: {
      id: true,
      role: { select: { name: true, isAdmin: true } },
    },
  });

  const nonAdminIds = new Set(
    users
      .filter((u) => !u.role.isAdmin && u.role.name !== 'ADMIN')
      .map((u) => u.id)
  );

  const result = candidateIds.filter((id) => nonAdminIds.has(id));
  if (nonAdminIds.has(ownerId) && !result.includes(ownerId)) {
    result.unshift(ownerId);
  }
  return Array.from(new Set(result));
}

async function findInactiveOrMissingUserError(
  userIds: string[],
  errorMessage: string
): Promise<string | null> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return null;

  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, status: true, deletedAt: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  for (const id of uniqueIds) {
    if (!isUserAssignable(byId.get(id))) {
      return errorMessage;
    }
  }
  return null;
}

export async function createProjectAction(
  input: CreateProjectInputAction
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission('projects.create');

    const parsed = createProjectSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Project name is required.',
      };
    }

    const name = parsed.data.name;

    const baseCode = (
      input.code.trim() ||
      name
        .split(/\s+/)
        .map((w) => w[0] ?? '')
        .join('')
        .slice(0, 4)
    ).toUpperCase();

    const [existingWithCode, dept] = await Promise.all([
      prisma.project.findUnique({
        where: { code: baseCode },
        select: { id: true },
      }),
      input.departmentId && user.isAdmin
        ? prisma.department.findUnique({ where: { id: input.departmentId } })
        : user.isAdmin && !input.department && user.departmentName === 'Admin'
          ? prisma.department.findFirst({
              where: { name: { not: 'Admin' } },
              orderBy: { name: 'asc' },
            })
          : prisma.department.findUnique({
              where: {
                name: user.isAdmin
                  ? input.department || user.departmentName
                  : user.departmentName,
              },
            }),
    ]);

    const code = existingWithCode
      ? `${baseCode.slice(0, 4)}-${Math.floor(10 + Math.random() * 89)}`
      : baseCode;

    if (!dept) {
      return { ok: false, error: 'Department not found.' };
    }

    const ownerId = input.ownerId || user.id;
    const ownerError = await findInactiveOrMissingUserError(
      [ownerId],
      'Project owner must be an active employee account.'
    );
    if (ownerError) {
      return { ok: false, error: ownerError };
    }

    const memberValidationError = await findInactiveOrMissingUserError(
      input.memberIds,
      'Only active employees can be assigned to a new project.'
    );
    if (memberValidationError) {
      return { ok: false, error: memberValidationError };
    }

    const memberIds = await resolveOperationalProjectMemberIds(
      ownerId,
      input.memberIds
    );

    const created = await prisma.project.create({
      data: {
        code,
        name,
        description: input.description.trim(),
        ownerId,
        departmentId: dept.id,
        status: input.status || 'Active',
        startDate: input.startDate,
        deadline: input.deadline,
        members: {
          create: memberIds.map((memberId) => ({
            userId: memberId,
            projectRole: memberId === ownerId ? 'OWNER' : 'MEMBER',
          })),
        },
      },
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
    });

    const timestamp = nowIsoLocal();
    const notifyTargets = memberIds.filter((id) => id !== user.id);

    await Promise.all([
      notifyTargets.length > 0
        ? prisma.notification.createMany({
            data: notifyTargets.map((targetUserId) => ({
              userId: targetUserId,
              title: `Added to project ${created.code}`,
              message: `${user.name} added you to "${created.name}".`,
              timestamp,
              read: false,
              link: `/dashboard/projects/${created.id}`,
              targetId: created.id,
              targetType: 'project',
            })),
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'PROJECT_CREATED',
        targetType: 'PROJECT',
        targetId: created.id,
        targetLabel: `${created.code} · ${created.name}`,
        metadata: { department: dept.name, memberCount: memberIds.length },
      }),
    ]);

    invalidateAuthCache();
    return { ok: true, data: serializeProject(created) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create project.'),
    };
  }
}

export async function updateProjectAction(
  projectId: string,
  updates: Partial<{
    name: string;
    code: string;
    description: string;
    ownerId: string;
    memberIds: string[];
    startDate: string;
    deadline: string;
    status: ProjectStatus;
    department: DepartmentName;
    departmentId: string;
  }>
): Promise<ActionResult<Project>> {
  try {
    const canManageMembersOnly =
      updates.memberIds !== undefined &&
      Object.keys(updates).length === 1;

    const user = await requirePermission(
      canManageMembersOnly ? ['projects.manage_members', 'projects.edit'] : 'projects.edit'
    );

    const parsedId = projectIdSchema.safeParse(projectId);
    const parsedUpdates = updateProjectSchema.safeParse(updates);
    if (!parsedId.success || !parsedUpdates.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsedUpdates.error?.issues[0]?.message ??
          'Invalid project update payload.',
      };
    }

    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
    });

    if (!existing) {
      return { ok: false, error: 'Project not found.' };
    }

    const allowed = canAccessProject(user, {
      id: existing.id,
      ownerId: existing.ownerId,
      departmentId: existing.departmentId,
      memberIds: existing.members.map((m) => m.userId),
    });

    if (!allowed) {
      return { ok: false, error: 'Forbidden: outside authorized project scope.' };
    }

    let nextDepartmentId = existing.departmentId;
    if (updates.departmentId && user.isAdmin) {
      const dept = await prisma.department.findUnique({
        where: { id: updates.departmentId },
      });
      if (dept) {
        nextDepartmentId = dept.id;
      }
    } else if (updates.department && user.isAdmin) {
      const dept = await prisma.department.findUnique({
        where: { name: updates.department },
      });
      if (dept) {
        nextDepartmentId = dept.id;
      }
    }

    const nextOwnerId = updates.ownerId ?? existing.ownerId;
    if (updates.ownerId !== undefined && updates.ownerId !== existing.ownerId) {
      const ownerError = await findInactiveOrMissingUserError(
        [updates.ownerId],
        'New project owner must be an active employee account.'
      );
      if (ownerError) {
        return { ok: false, error: ownerError };
      }
    }

    if (updates.memberIds !== undefined) {
      const existingMemberSet = new Set([
        existing.ownerId,
        ...existing.members.map((m) => m.userId),
      ]);
      const newlyAddedMemberIds = updates.memberIds.filter(
        (id) => !existingMemberSet.has(id)
      );
      const memberError = await findInactiveOrMissingUserError(
        newlyAddedMemberIds,
        'Inactive or deleted employees cannot be newly added to a project.'
      );
      if (memberError) {
        return { ok: false, error: memberError };
      }
    }

    const nextMemberIds =
      updates.memberIds !== undefined
        ? await resolveOperationalProjectMemberIds(nextOwnerId, updates.memberIds)
        : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      if (nextMemberIds !== undefined) {
        await tx.projectMember.deleteMany({
          where: {
            projectId,
            userId: { notIn: nextMemberIds },
          },
        });
        for (const memberId of nextMemberIds) {
          await tx.projectMember.upsert({
            where: {
              projectId_userId: { projectId, userId: memberId },
            },
            update: {
              projectRole: memberId === nextOwnerId ? 'OWNER' : 'MEMBER',
            },
            create: {
              projectId,
              userId: memberId,
              projectRole: memberId === nextOwnerId ? 'OWNER' : 'MEMBER',
            },
          });
        }
      }

      return tx.project.update({
        where: { id: projectId },
        data: {
          ...(updates.name !== undefined && { name: updates.name.trim() }),
          ...(updates.code !== undefined && {
            code: updates.code.trim().toUpperCase(),
          }),
          ...(updates.description !== undefined && {
            description: updates.description.trim(),
          }),
          ...(updates.ownerId !== undefined && { ownerId: updates.ownerId }),
          ...(nextDepartmentId !== existing.departmentId && {
            departmentId: nextDepartmentId,
          }),
          ...(updates.status !== undefined && { status: updates.status }),
          ...(updates.startDate !== undefined && {
            startDate: updates.startDate,
          }),
          ...(updates.deadline !== undefined && { deadline: updates.deadline }),
        },
        include: {
          department: true,
          members: { select: { userId: true, projectRole: true } },
        },
      });
    });

    await recordAuditLog({
      actor: user,
      action: 'PROJECT_UPDATED',
      targetType: 'PROJECT',
      targetId: updated.id,
      targetLabel: `${updated.code} · ${updated.name}`,
    });

    invalidateAuthCache();
    return { ok: true, data: serializeProject(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update project.'),
    };
  }
}

export async function deleteProjectAction(
  projectId: string
): Promise<ActionResult> {
  try {
    const user = await requirePermission('projects.delete');

    const parsedId = projectIdSchema.safeParse(projectId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid project ID.' };
    }

    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      include: { members: { select: { userId: true } } },
    });

    if (!existing) {
      return { ok: false, error: 'Project not found.' };
    }

    const allowed = canAccessProject(user, {
      id: existing.id,
      ownerId: existing.ownerId,
      departmentId: existing.departmentId,
      memberIds: existing.members.map((m) => m.userId),
    });
    if (!allowed) {
      return { ok: false, error: 'Forbidden: outside project scope.' };
    }

    await Promise.all([
      prisma.project.delete({ where: { id: projectId } }),
      recordAuditLog({
        actor: user,
        action: 'PROJECT_DELETED',
        targetType: 'PROJECT',
        targetId: existing.id,
        targetLabel: `${existing.code} · ${existing.name}`,
      }),
    ]);

    invalidateAuthCache();
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete project.'),
    };
  }
}

export async function addProjectMemberAction(
  projectId: string,
  userId: string,
  projectRole = 'MEMBER'
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission(['projects.manage_members', 'projects.edit']);

    const parsed = addProjectMemberSchema.safeParse({ projectId, userId, projectRole });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid project member input.',
      };
    }

    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      include: { members: { select: { userId: true } } },
    });
    if (!existing) {
      return { ok: false, error: 'Project not found.' };
    }
    if (
      !canAccessProject(user, {
        id: existing.id,
        ownerId: existing.ownerId,
        departmentId: existing.departmentId,
        memberIds: existing.members.map((m) => m.userId),
      })
    ) {
      return { ok: false, error: 'Forbidden: outside project scope.' };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        role: { select: { isAdmin: true, name: true } },
      },
    });
    if (!targetUser) {
      return { ok: false, error: 'User not found.' };
    }
    if (!isUserAssignable(targetUser)) {
      return {
        ok: false,
        error: 'Inactive or deleted employees cannot be added to a project.',
      };
    }
    if (targetUser.role.isAdmin || targetUser.role.name === 'ADMIN') {
      return {
        ok: false,
        error: 'Workspace Admin accounts have automatic access and do not need project member assignment.',
      };
    }

    await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId } },
      update: { projectRole },
      create: { projectId, userId, projectRole },
    });

    const refreshed = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
    });

    invalidateAuthCache(userId);
    return { ok: true, data: serializeProject(refreshed) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to add member to project.'),
    };
  }
}

export async function getProjectByIdAction(
  projectId: string
): Promise<{ ok: true; data: Project } | { ok: false; status: number; error: string }> {
  try {
    const user = await requirePermission('projects.view');
    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
    });
    if (!existing) {
      return { ok: false, status: 404, error: 'Project not found.' };
    }
    const allowed = canAccessProject(user, {
      id: existing.id,
      ownerId: existing.ownerId,
      departmentId: existing.departmentId,
      memberIds: existing.members.map((m) => m.userId),
    });
    if (!allowed) {
      return { ok: false, status: 403, error: 'Project access denied.' };
    }
    return { ok: true, data: serializeProject(existing) };
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Project access denied.'),
    };
  }
}

export async function removeProjectMemberAction(
  projectId: string,
  userId: string
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission(['projects.manage_members', 'projects.edit']);

    const parsed = removeProjectMemberSchema.safeParse({ projectId, userId });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid project member input.',
      };
    }

    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      include: { members: { select: { userId: true } } },
    });
    if (!existing) {
      return { ok: false, error: 'Project not found.' };
    }
    if (existing.ownerId === userId) {
      return { ok: false, error: 'Cannot remove the project owner.' };
    }
    if (
      !canAccessProject(user, {
        id: existing.id,
        ownerId: existing.ownerId,
        departmentId: existing.departmentId,
        memberIds: existing.members.map((m) => m.userId),
      })
    ) {
      return { ok: false, error: 'Forbidden: outside project scope.' };
    }

    await prisma.projectMember.deleteMany({
      where: { projectId, userId },
    });

    const refreshed = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
    });

    invalidateAuthCache(userId);
    return { ok: true, data: serializeProject(refreshed) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to remove project member.'),
    };
  }
}
