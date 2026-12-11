import { prisma } from '@/lib/prisma';
import { AuthUser } from '@/lib/rbac';
import { runWithDbRetry } from '@/lib/server-after';
import {
  sanitizeAuditString,
  sanitizeSharedAuditMetadata,
} from '@/lib/audit-sanitize';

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
    | 'DEPARTMENT'
    | 'TEAM'
    | 'HR_SETTINGS'
    | 'EMPLOYEE_DOCUMENT'
    | 'OFFBOARDING_CASE'
    | 'ONBOARDING_TEMPLATE'
    | 'EMPLOYEE_ONBOARDING'
    | 'TRAINING_COURSE'
    | 'TRAINING_ASSIGNMENT'
    | 'TRAINING_CERTIFICATE'
    | 'ATTENDANCE_RECORD'
    | 'ATTENDANCE_CORRECTION'
    | 'EMPLOYEE_BIOMETRIC'
    | 'LEAVE_REQUEST'
    | 'LEAVE_BALANCE'
    | 'HOLIDAY'
    | 'COMPANY_EVENT'
    | 'HR_ANNOUNCEMENT'
    | 'HRMS_SETTINGS'
    | 'PROJECT'
    | 'TASK'
    | 'SETTINGS'
    | 'AUTH'
    | 'FINANCE_PROFILE'
    | 'FINANCE_ACCESS'
    | 'HR_ACCESS'
    | 'MARKETING_ACCESS'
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
    | 'FINANCE_REPORT'
    | 'BUSINESS_ANALYTICS'
    | 'NOTIFICATION_TEMPLATE'
    | 'NOTIFICATION_DELIVERY'
    | 'MARKETING_CAMPAIGN'
    | 'MARKETING_ATTRIBUTION'
    | 'MARKETING_BUDGET'
    | 'MARKETING_PLATFORM_ACCOUNT';
  targetId: string;
  targetLabel: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await runWithDbRetry(`audit:${input.action}`, () =>
      prisma.auditLog.create({
        data: {
          actorId: input.actor.id,
          actorName: input.actor.name,
          actorEmail: input.actor.email,
          actorRole: input.actor.roleName,
          action: input.action,
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: sanitizeAuditString(input.targetLabel),
          metadata: JSON.stringify(sanitizeSharedAuditMetadata(input.metadata)),
        },
      })
    );
  } catch (err) {
    console.error('[AuditLog] Failed to record audit log:', err);
  }
}

