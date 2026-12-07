import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { AuthError, requireAuth, type AuthUser } from '@/lib/rbac';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import type {
  FinanceAccessContextDTO,
  FinanceCapability,
  FinanceEffectiveRole,
  FinanceRole,
} from '../types';

const VALID_FINANCE_ROLES = new Set<FinanceRole>([
  'FINANCE_ADMIN',
  'FINANCE_EXECUTIVE',
  'FINANCE_VIEWER',
]);

const ROLE_CAPABILITIES: Record<FinanceEffectiveRole, FinanceCapability[]> = {
  ADMIN_OVERSIGHT: [
    'finance.overview.view',
    'finance.settings.view',
    'finance.settings.manage',
    'finance.users.view',
    'finance.schedules.view',
    'finance.schedules.create',
    'finance.schedules.update',
    'finance.schedules.cancel',
    'finance.installments.view',
    'finance.installments.manage',
    'finance.payments.record',
    'finance.payments.verify',
    'finance.paymentLinks.view',
    'finance.paymentLinks.create',
    'finance.paymentLinks.cancel',
    'finance.transactions.view',
    'finance.refunds.view',
    'finance.refunds.request',
    'finance.refunds.approve',
    'finance.refunds.initiate',
    'finance.reconciliation.view',
    'finance.reconciliation.resolve',
    'finance.gateway.manage',
    'finance.milestones.view',
    'finance.milestones.create',
    'finance.milestones.update',
    'finance.milestones.cancel',
    'finance.milestones.mapPayments',
    'finance.milestones.release',
    'finance.milestones.override',
    'finance.milestones.viewHistory',
    'finance.collections.view',
    'finance.collections.manage',
    'finance.collections.assign',
    'finance.collections.addNote',
    'finance.reminders.view',
    'finance.reminders.create',
    'finance.reminders.send',
    'finance.reminders.cancel',
    'finance.reminders.retry',
    'finance.reminders.configure',
    'finance.reminders.viewActivity',
    'finance.contracts.view',
    'finance.contracts.create',
    'finance.contracts.update',
    'finance.contracts.submit',
    'finance.contracts.approve',
    'finance.contracts.reject',
    'finance.contracts.activate',
    'finance.contracts.terminate',
    'finance.contracts.archive',
    'finance.contracts.download',
    'finance.reports.view',
    'finance.reports.export',
    'finance.reports.viewSensitive',
  ],
  FINANCE_ADMIN: [
    'finance.overview.view',
    'finance.settings.view',
    'finance.settings.manage',
    'finance.users.view',
    'finance.schedules.view',
    'finance.schedules.create',
    'finance.schedules.update',
    'finance.schedules.cancel',
    'finance.installments.view',
    'finance.installments.manage',
    'finance.payments.record',
    'finance.payments.verify',
    'finance.paymentLinks.view',
    'finance.paymentLinks.create',
    'finance.paymentLinks.cancel',
    'finance.transactions.view',
    'finance.refunds.view',
    'finance.refunds.request',
    'finance.refunds.approve',
    'finance.refunds.initiate',
    'finance.reconciliation.view',
    'finance.reconciliation.resolve',
    'finance.gateway.manage',
    'finance.milestones.view',
    'finance.milestones.create',
    'finance.milestones.update',
    'finance.milestones.cancel',
    'finance.milestones.mapPayments',
    'finance.milestones.release',
    'finance.milestones.override',
    'finance.milestones.viewHistory',
    'finance.collections.view',
    'finance.collections.manage',
    'finance.collections.assign',
    'finance.collections.addNote',
    'finance.reminders.view',
    'finance.reminders.create',
    'finance.reminders.send',
    'finance.reminders.cancel',
    'finance.reminders.retry',
    'finance.reminders.configure',
    'finance.reminders.viewActivity',
    'finance.contracts.view',
    'finance.contracts.create',
    'finance.contracts.update',
    'finance.contracts.submit',
    'finance.contracts.approve',
    'finance.contracts.reject',
    'finance.contracts.activate',
    'finance.contracts.terminate',
    'finance.contracts.archive',
    'finance.contracts.download',
    'finance.reports.view',
    'finance.reports.export',
    'finance.reports.viewSensitive',
  ],
  FINANCE_EXECUTIVE: [
    'finance.overview.view',
    'finance.settings.view',
    'finance.users.view',
    'finance.schedules.view',
    'finance.schedules.create',
    'finance.schedules.update',
    'finance.installments.view',
    'finance.payments.record',
    'finance.paymentLinks.view',
    'finance.paymentLinks.create',
    'finance.transactions.view',
    'finance.refunds.view',
    'finance.refunds.request',
    'finance.reconciliation.view',
    'finance.milestones.view',
    'finance.milestones.create',
    'finance.milestones.update',
    'finance.milestones.mapPayments',
    'finance.milestones.viewHistory',
    'finance.collections.view',
    'finance.collections.addNote',
    'finance.reminders.view',
    'finance.reminders.create',
    'finance.reminders.send',
    'finance.reminders.retry',
    'finance.reminders.viewActivity',
    'finance.contracts.view',
    'finance.contracts.create',
    'finance.contracts.update',
    'finance.contracts.submit',
    'finance.contracts.download',
    'finance.reports.view',
    'finance.reports.export',
  ],
  FINANCE_VIEWER: [
    'finance.overview.view',
    'finance.settings.view',
    'finance.schedules.view',
    'finance.installments.view',
    'finance.paymentLinks.view',
    'finance.transactions.view',
    'finance.refunds.view',
    'finance.reconciliation.view',
    'finance.milestones.view',
    'finance.milestones.viewHistory',
    'finance.collections.view',
    'finance.reminders.view',
    'finance.reminders.viewActivity',
    'finance.contracts.view',
    'finance.contracts.download',
    'finance.reports.view',
  ],
};

export interface FinanceAccessRecordInput {
  financeRole: string;
  isActive: boolean;
}

export type FinanceAuthorizationDecision =
  | {
      authorized: true;
      effectiveRole: FinanceEffectiveRole;
      explicitFinanceRole: FinanceRole | null;
      accessSource: 'EXPLICIT_FINANCE_ACCESS' | 'ADMIN_OVERSIGHT';
      capabilities: FinanceCapability[];
    }
  | {
      authorized: false;
      reason: 'ACCOUNT_INACTIVE' | 'NO_FINANCE_ACCESS' | 'INVALID_FINANCE_ROLE';
      message: string;
    };

export function isValidFinanceRole(value: string): value is FinanceRole {
  return VALID_FINANCE_ROLES.has(value as FinanceRole);
}

export function getFinanceCapabilities(role: FinanceEffectiveRole): FinanceCapability[] {
  return [...ROLE_CAPABILITIES[role]];
}

export function resolveFinanceAuthorizationForUser(
  user: Pick<AuthUser, 'id' | 'isAdmin' | 'roleName' | 'status'> & {
    deletedAt?: Date | null;
  },
  accessRecord: FinanceAccessRecordInput | null
): FinanceAuthorizationDecision {
  if (user.status !== 'ACTIVE' || (user.deletedAt ?? null) !== null) {
    return {
      authorized: false,
      reason: 'ACCOUNT_INACTIVE',
      message: 'Forbidden: Inactive accounts cannot access the Finance workspace.',
    };
  }

  if (accessRecord && accessRecord.isActive) {
    if (!isValidFinanceRole(accessRecord.financeRole)) {
      return {
        authorized: false,
        reason: 'INVALID_FINANCE_ROLE',
        message: 'Forbidden: Assigned Finance role is invalid.',
      };
    }

    return {
      authorized: true,
      effectiveRole: accessRecord.financeRole,
      explicitFinanceRole: accessRecord.financeRole,
      accessSource: 'EXPLICIT_FINANCE_ACCESS',
      capabilities: getFinanceCapabilities(accessRecord.financeRole),
    };
  }

  // Main Admin (Founder / Workspace Admin) retains oversight visibility into Finance.
  // Non-Admin employees (even with loginRole === 'Finance' or manager roles) get NO access by default.
  if (user.isAdmin || user.roleName === 'ADMIN') {
    return {
      authorized: true,
      effectiveRole: 'ADMIN_OVERSIGHT',
      explicitFinanceRole: null,
      accessSource: 'ADMIN_OVERSIGHT',
      capabilities: getFinanceCapabilities('ADMIN_OVERSIGHT'),
    };
  }

  return {
    authorized: false,
    reason: 'NO_FINANCE_ACCESS',
    message:
      'Forbidden: Finance workspace access has not been granted to your account. Contact a Main Admin.',
  };
}

export function hasFinanceCapability(
  decision: Pick<
    Extract<FinanceAuthorizationDecision, { authorized: true }>,
    'capabilities'
  >,
  capability: FinanceCapability
): boolean {
  return decision.capabilities.includes(capability);
}

export function buildFinanceAccessContext(
  user: AuthUser,
  decision: Extract<FinanceAuthorizationDecision, { authorized: true }>,
  workspaceId: string,
  workspaceName: string
): FinanceAccessContextDTO {
  const isMainAdmin = Boolean(user.isAdmin || user.roleName === 'ADMIN');
  return {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    userInitials: user.initials,
    avatarColor: user.avatarColor,
    systemRole: user.roleName,
    isMainAdmin,
    workspaceId,
    workspaceName,
    effectiveRole: decision.effectiveRole,
    explicitFinanceRole: decision.explicitFinanceRole,
    accessSource: decision.accessSource,
    capabilities: decision.capabilities,
    canEditSettings: decision.capabilities.includes('finance.settings.manage'),
    canManageFinanceAccessInAdmin: isMainAdmin,
    canCreateSchedules: decision.capabilities.includes('finance.schedules.create'),
    canUpdateSchedules: decision.capabilities.includes('finance.schedules.update'),
    canCancelSchedules: decision.capabilities.includes('finance.schedules.cancel'),
    canManageInstallments: decision.capabilities.includes('finance.installments.manage'),
    canRecordManualPayments: decision.capabilities.includes('finance.payments.record'),
    canVerifyManualPayments: decision.capabilities.includes('finance.payments.verify'),
    canCreatePaymentLinks: decision.capabilities.includes('finance.paymentLinks.create'),
    canCancelPaymentLinks: decision.capabilities.includes('finance.paymentLinks.cancel'),
    canRequestRefunds: decision.capabilities.includes('finance.refunds.request'),
    canApproveRefunds: decision.capabilities.includes('finance.refunds.approve'),
    canInitiateRefunds: decision.capabilities.includes('finance.refunds.initiate'),
    canResolveReconciliation: decision.capabilities.includes('finance.reconciliation.resolve'),
    canManageGateway: decision.capabilities.includes('finance.gateway.manage'),
    canCreateMilestones: decision.capabilities.includes('finance.milestones.create'),
    canUpdateMilestones: decision.capabilities.includes('finance.milestones.update'),
    canCancelMilestones: decision.capabilities.includes('finance.milestones.cancel'),
    canMapMilestonePayments: decision.capabilities.includes('finance.milestones.mapPayments'),
    canReleaseMilestones: decision.capabilities.includes('finance.milestones.release'),
    canOverrideMilestones: decision.capabilities.includes('finance.milestones.override'),
    canViewMilestoneHistory: decision.capabilities.includes('finance.milestones.viewHistory'),
    canViewCollections: decision.capabilities.includes('finance.collections.view'),
    canManageCollections: decision.capabilities.includes('finance.collections.manage'),
    canAssignCollections: decision.capabilities.includes('finance.collections.assign'),
    canAddCollectionNotes: decision.capabilities.includes('finance.collections.addNote'),
    canViewReminders: decision.capabilities.includes('finance.reminders.view'),
    canCreateReminders: decision.capabilities.includes('finance.reminders.create'),
    canSendReminders: decision.capabilities.includes('finance.reminders.send'),
    canCancelReminders: decision.capabilities.includes('finance.reminders.cancel'),
    canRetryReminders: decision.capabilities.includes('finance.reminders.retry'),
    canConfigureReminders: decision.capabilities.includes('finance.reminders.configure'),
    canViewReminderActivity: decision.capabilities.includes('finance.reminders.viewActivity'),
    canViewContracts: decision.capabilities.includes('finance.contracts.view'),
    canCreateContracts: decision.capabilities.includes('finance.contracts.create'),
    canUpdateContracts: decision.capabilities.includes('finance.contracts.update'),
    canSubmitContracts: decision.capabilities.includes('finance.contracts.submit'),
    canApproveContracts: decision.capabilities.includes('finance.contracts.approve'),
    canRejectContracts: decision.capabilities.includes('finance.contracts.reject'),
    canActivateContracts: decision.capabilities.includes('finance.contracts.activate'),
    canTerminateContracts: decision.capabilities.includes('finance.contracts.terminate'),
    canArchiveContracts: decision.capabilities.includes('finance.contracts.archive'),
    canDownloadContracts: decision.capabilities.includes('finance.contracts.download'),
    canViewReports: decision.capabilities.includes('finance.reports.view'),
    canExportReports: decision.capabilities.includes('finance.reports.export'),
    canViewSensitiveReports: decision.capabilities.includes('finance.reports.viewSensitive'),
  };
}

const loadFinanceContextMetaCached = cache(
  async (resolvedWorkspaceId: string, userId: string) => {
    const [accessRecord, workspaceSettings] = await Promise.all([
      prisma.financeModuleAccess.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: resolvedWorkspaceId,
            userId,
          },
        },
        select: {
          financeRole: true,
          isActive: true,
        },
      }),
      prisma.workspaceSettings.findUnique({
        where: { id: resolvedWorkspaceId },
        select: { workspaceName: true },
      }),
    ]);
    return { accessRecord, workspaceSettings };
  }
);

export async function requireFinanceContext(
  requiredCapability?: FinanceCapability,
  workspaceId?: string
): Promise<{
  user: AuthUser;
  context: FinanceAccessContextDTO;
}> {
  const user = await requireAuth();
  const resolvedWorkspaceId =
    user.workspaceId || DEFAULT_FINANCE_WORKSPACE_ID;

  if (workspaceId && workspaceId !== resolvedWorkspaceId) {
    throw new AuthError(
      'Forbidden: cross-workspace Finance access denied.',
      403
    );
  }

  const { accessRecord, workspaceSettings } =
    await loadFinanceContextMetaCached(resolvedWorkspaceId, user.id);

  const decision = resolveFinanceAuthorizationForUser(user, accessRecord);
  if (!decision.authorized) {
    throw new AuthError(decision.message, 403);
  }

  if (requiredCapability && !hasFinanceCapability(decision, requiredCapability)) {
    throw new AuthError(
      `Forbidden: your Finance role (${decision.effectiveRole}) lacks ${requiredCapability}.`,
      403
    );
  }

  return {
    user,
    context: buildFinanceAccessContext(
      user,
      decision,
      resolvedWorkspaceId,
      workspaceSettings?.workspaceName || 'ArthoVista Workspace'
    ),
  };
}

export const resolveOptionalFinanceContextForCurrentUser = cache(
  async (
    workspaceId = DEFAULT_FINANCE_WORKSPACE_ID
  ): Promise<{
    user: AuthUser | null;
    context: FinanceAccessContextDTO | null;
    deniedReason: string | null;
  }> => {
    try {
      const { user, context } = await requireFinanceContext(
        'finance.overview.view',
        workspaceId
      );
      return { user, context, deniedReason: null };
    } catch (err) {
      if (err instanceof AuthError && err.status === 401) {
        return { user: null, context: null, deniedReason: 'UNAUTHENTICATED' };
      }
      if (err instanceof AuthError && err.status === 403) {
        return { user: null, context: null, deniedReason: err.message };
      }
      throw err;
    }
  }
);
