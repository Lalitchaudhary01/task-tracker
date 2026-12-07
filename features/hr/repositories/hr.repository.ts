import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export type HrDbClient = Prisma.TransactionClient | typeof prisma;

export async function findHrDepartmentInWorkspace(
  departmentId: string,
  workspaceId: string,
  db: HrDbClient = prisma
): Promise<{ id: string; name: string; workspaceId: string; isActive: boolean } | null> {
  return db.department.findFirst({
    where: { id: departmentId, workspaceId },
    select: { id: true, name: true, workspaceId: true, isActive: true },
  });
}

export async function findHrTeamInWorkspace(
  teamId: string,
  workspaceId: string,
  db: HrDbClient = prisma
): Promise<{
  id: string;
  workspaceId: string;
  departmentId: string;
  isActive: boolean;
} | null> {
  return db.team.findFirst({
    where: { id: teamId, workspaceId },
    select: { id: true, workspaceId: true, departmentId: true, isActive: true },
  });
}

export async function findHrRoleById(
  roleId: string,
  db: HrDbClient = prisma
): Promise<{ id: string } | null> {
  return db.role.findUnique({
    where: { id: roleId },
    select: { id: true },
  });
}

export async function findHrActiveUsersByIds(
  userIds: string[],
  workspaceId: string,
  db: HrDbClient = prisma
): Promise<Array<{ id: string }>> {
  if (userIds.length === 0) return [];
  return db.user.findMany({
    where: {
      id: { in: userIds },
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    select: { id: true },
  });
}

export async function findHrDocumentForTrainingMaterial(
  documentId: string,
  workspaceId: string,
  db: HrDbClient = prisma
): Promise<{ id: string; workspaceId: string; archivedAt: Date | null } | null> {
  return db.employeeDocument.findUnique({
    where: { id: documentId },
    select: { id: true, workspaceId: true, archivedAt: true },
  });
}

export async function batchPromoteProjectOwnershipInTx(
  tx: Prisma.TransactionClient,
  projectIds: string[],
  targetUserId: string
): Promise<void> {
  if (projectIds.length === 0) return;
  await tx.projectMember.updateMany({
    where: { projectId: { in: projectIds }, userId: targetUserId },
    data: { projectRole: 'OWNER' },
  });
  await tx.projectMember.createMany({
    data: projectIds.map((projectId) => ({
      projectId,
      userId: targetUserId,
      projectRole: 'OWNER',
    })),
    skipDuplicates: true,
  });
}
