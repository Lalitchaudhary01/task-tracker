import { prisma } from '@/lib/prisma';

export interface AuditLogQueryInput {
  workspaceId: string;
  search?: string;
  targetType?: string;
  limit?: number;
}

export function buildAuditLogWorkspaceWhere(workspaceId: string) {
  return workspaceId === 'default'
    ? {
        OR: [{ actor: { workspaceId } }, { actorId: null }],
      }
    : {
        actor: { workspaceId },
      };
}

export async function findAuditLogRecords({
  workspaceId,
  search,
  targetType,
  limit = 150,
}: AuditLogQueryInput) {
  return prisma.auditLog.findMany({
    where: {
      AND: [
        buildAuditLogWorkspaceWhere(workspaceId),
        ...(targetType && targetType !== 'all' ? [{ targetType }] : []),
        ...(search
          ? [
              {
                OR: [
                  { actorName: { contains: search, mode: 'insensitive' as const } },
                  { actorEmail: { contains: search, mode: 'insensitive' as const } },
                  { action: { contains: search, mode: 'insensitive' as const } },
                  { targetLabel: { contains: search, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
      ],
    },
    select: {
      id: true,
      actorId: true,
      actorName: true,
      actorEmail: true,
      actorRole: true,
      action: true,
      targetType: true,
      targetId: true,
      targetLabel: true,
      metadata: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}
