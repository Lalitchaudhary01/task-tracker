import { measurePerf } from '@/lib/perf';
import type { AuthUser } from '@/lib/rbac';
import type { AuditLogEntry } from '@/types';
import { findAuditLogRecords } from '../repositories/audit.repository';

export async function getAuditLogsService(
  user: AuthUser,
  filters: { search?: string; targetType?: string; limit?: number }
): Promise<AuditLogEntry[]> {
  return measurePerf(
    'audit:list',
    async () => {
      const logs = await findAuditLogRecords({
        workspaceId: user.workspaceId,
        search: filters.search,
        targetType: filters.targetType,
        limit: filters.limit ?? 150,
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
    },
    'action'
  );
}
