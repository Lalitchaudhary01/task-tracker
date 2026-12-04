import { prisma } from '@/lib/prisma';
import { AuthUser } from '@/lib/rbac';

export interface AuditLogInput {
  actor: Pick<AuthUser, 'id' | 'name' | 'email' | 'roleName'> | {
    id: string | null;
    name: string;
    email: string;
    roleName: string;
  };
  action: string;
  targetType:
    | 'USER'
    | 'ROLE'
    | 'PROJECT'
    | 'TASK'
    | 'SETTINGS'
    | 'AUTH'
    | 'FINANCE_PROFILE'
    | 'FINANCE_ACCESS'
    | 'PAYMENT_SCHEDULE'
    | 'PAYMENT_INSTALLMENT'
    | 'MANUAL_PAYMENT'
    | 'FINANCE_PAYMENT_LINK'
    | 'PAYMENT_TRANSACTION'
    | 'PAYMENT_REFUND'
    | 'RECONCILIATION_ISSUE'
    | 'PAYMENT_GATEWAY'
    | 'PROJECT_MILESTONE'
    | 'FINANCE_COLLECTION'
    | 'FINANCE_REMINDER'
    | 'REMINDER_SETTINGS'
    | 'CLIENT_COMM_PREF'
    | 'FINANCE_CONTRACT'
    | 'FINANCE_CONTRACT_TEMPLATE'
    | 'FINANCE_REPORT';
  targetId: string;
  targetLabel: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actor.id,
        actorName: input.actor.name,
        actorEmail: input.actor.email,
        actorRole: input.actor.roleName,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        targetLabel: input.targetLabel,
        metadata: JSON.stringify(input.metadata ?? {}),
      },
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit log:', err);
  }
}

