import type { AuthUser } from '@/lib/rbac';
import type { AuditLogEntry } from '@/types';
import { findAuditLogRecords } from '../repositories/audit.repository';

export async function getAuditLogsService(
  user: AuthUser,
  filters: { search?: string; targetType?: string }
): Promise<AuditLogEntry[]> {
  const logs = await findAuditLogRecords({
    workspaceId: user.workspaceId,
    search: filters.search,
    targetType: filters.targetType,
    limit: 150,
  });

  return logs.map((log) => {
    let metadata: Record<string, unknown> = {};
    try {
      metadata = JSON.parse(log.metadata) as Record<string, unknown>;
    } catch {
      metadata = {};
    }
    return {
      id: log.id,
      actorId: log.actorId,
      actorName: log.actorName,
      actorEmail: log.actorEmail,
      actorRole: log.actorRole,
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      targetLabel: log.targetLabel,
      metadata,
      createdAt: log.createdAt.toISOString(),
    };
  });
}
