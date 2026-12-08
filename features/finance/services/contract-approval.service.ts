import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  ContractWorkflowActionInput,
  ResolveContractMismatchInput,
} from '../schemas/contract.schema';
import type { ContractStatus, FinanceAccessContextDTO } from '../types';

export function assertContractWorkflowTransition(params: {
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'ACTIVATE' | 'TERMINATE' | 'ARCHIVE';
  currentStatus: ContractStatus;
  createdById: string;
  actorUserId: string;
  reason: string;
  capabilities: {
    canSubmit: boolean;
    canApprove: boolean;
    canReject: boolean;
    canActivate: boolean;
    canTerminate: boolean;
    canArchive: boolean;
  };
}): {
  nextStatus: ContractStatus;
  historyActionType: string;
} {
  const {
    action,
    currentStatus,
    createdById,
    actorUserId,
    reason,
    capabilities,
  } = params;

  switch (action) {
    case 'SUBMIT': {
      if (!capabilities.canSubmit) {
        throw new AuthError(
          'Forbidden: You do not have permission to submit contracts for review.',
          403
        );
      }
      if (currentStatus !== 'DRAFT') {
        throw new AuthError(
          `Only DRAFT contracts can be submitted for review (current: ${currentStatus}).`,
          400
        );
      }
      return {
        nextStatus: 'PENDING_REVIEW',
        historyActionType: 'SUBMITTED_FOR_REVIEW',
      };
    }

    case 'APPROVE': {
      if (!capabilities.canApprove) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can approve contracts.',
          403
        );
      }
      if (currentStatus !== 'PENDING_REVIEW') {
        throw new AuthError(
          `Only contracts in PENDING_REVIEW can be approved (current: ${currentStatus}).`,
          400
        );
      }
      if (createdById === actorUserId) {
        throw new AuthError(
          'Separation of duties enforced: A contract creator cannot approve their own contract.',
          403
        );
      }
      return {
        nextStatus: 'APPROVED',
        historyActionType: 'APPROVED',
      };
    }

    case 'REJECT': {
      if (!capabilities.canReject) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can reject contracts.',
          403
        );
      }
      if (currentStatus !== 'PENDING_REVIEW') {
        throw new AuthError(
          `Only contracts in PENDING_REVIEW can be rejected (current: ${currentStatus}).`,
          400
        );
      }
      if (createdById === actorUserId) {
        throw new AuthError(
          'Separation of duties enforced: A contract creator cannot reject their own pending review.',
          403
        );
      }
      if (reason.trim().length < 5) {
        throw new AuthError(
          'A rejection reason of at least 5 characters is mandatory.',
          400
        );
      }
      return {
        nextStatus: 'DRAFT',
        historyActionType: 'REJECTED',
      };
    }

    case 'ACTIVATE': {
      if (!capabilities.canActivate) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can activate approved contracts.',
          403
        );
      }
      if (currentStatus !== 'APPROVED') {
        throw new AuthError(
          `Only APPROVED contracts can be activated (current: ${currentStatus}).`,
          400
        );
      }
      return {
        nextStatus: 'ACTIVE',
        historyActionType: 'ACTIVATED',
      };
    }

    case 'TERMINATE': {
      if (!capabilities.canTerminate) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can terminate contracts.',
          403
        );
      }
      if (
        currentStatus !== 'ACTIVE' &&
        currentStatus !== 'APPROVED' &&
        currentStatus !== 'PENDING_REVIEW'
      ) {
        throw new AuthError(
          `Cannot terminate contract in ${currentStatus} state.`,
          400
        );
      }
      if (reason.trim().length < 5) {
        throw new AuthError(
          'A termination reason of at least 5 characters is mandatory.',
          400
        );
      }
      return {
        nextStatus: 'TERMINATED',
        historyActionType: 'TERMINATED',
      };
    }

    case 'ARCHIVE': {
      if (!capabilities.canArchive) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can archive contracts.',
          403
        );
      }
      if (currentStatus === 'ACTIVE' || currentStatus === 'ARCHIVED') {
        throw new AuthError(
          `Cannot archive a contract that is currently ${currentStatus}. Terminate active contracts before archiving.`,
          400
        );
      }
      return {
        nextStatus: 'ARCHIVED',
        historyActionType: 'ARCHIVED',
      };
    }
  }
}

export async function executeContractWorkflowAction(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  input: ContractWorkflowActionInput
): Promise<{ previousStatus: ContractStatus; newStatus: ContractStatus }> {
  const existing = await prisma.financeContract.findFirst({
    where: {
      id: input.contractId,
      workspaceId: context.workspaceId,
    },
    include: {
      client: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Contract not found in this workspace.', 404);
  }

  const prevStatus = existing.status as ContractStatus;
  const { nextStatus, historyActionType } = assertContractWorkflowTransition({
    action: input.action,
    currentStatus: prevStatus,
    createdById: existing.createdById,
    actorUserId: actor.id,
    reason: input.reason,
    capabilities: {
      canSubmit: context.capabilities.includes('finance.contracts.submit'),
      canApprove: context.capabilities.includes('finance.contracts.approve'),
      canReject: context.capabilities.includes('finance.contracts.reject'),
      canActivate: context.capabilities.includes('finance.contracts.activate'),
      canTerminate: context.capabilities.includes('finance.contracts.terminate'),
      canArchive: context.capabilities.includes('finance.contracts.archive'),
    },
  });

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // Conditional atomic update guards against concurrent double-approve / race transitions
    const updateCount = await tx.financeContract.updateMany({
      where: {
        id: existing.id,
        workspaceId: context.workspaceId,
        status: prevStatus,
      },
      data: {
        status: nextStatus,
        ...(input.action === 'SUBMIT'
          ? { submittedById: actor.id, submittedAt: now, rejectionReason: '' }
          : {}),
        ...(input.action === 'APPROVE'
          ? { approvedById: actor.id, approvedAt: now, rejectionReason: '' }
          : {}),
        ...(input.action === 'REJECT'
          ? { rejectedById: actor.id, rejectedAt: now, rejectionReason: input.reason.trim() }
          : {}),
        ...(input.action === 'ACTIVATE' ? { activatedAt: now } : {}),
        ...(input.action === 'TERMINATE'
          ? { terminatedById: actor.id, terminatedAt: now, terminationReason: input.reason.trim() }
          : {}),
        ...(input.action === 'ARCHIVE' ? { archivedAt: now } : {}),
      },
    });

    if (updateCount.count === 0) {
      throw new AuthError(
        'Contract status changed concurrently by another user. Refresh and try again.',
        409
      );
    }

    if (input.action === 'APPROVE') {
      await tx.financeContractVersion.updateMany({
        where: {
          contractId: existing.id,
          versionNumber: existing.currentVersionNumber,
        },
        data: {
          isApprovedSnapshot: true,
          approvedById: actor.id,
        },
      });
    }

    await tx.financeContractHistory.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: existing.id,
        actionType: historyActionType,
        previousStatus: prevStatus,
        newStatus: nextStatus,
        reason: input.reason.trim(),
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });
  });

  await recordAuditLog({
    actor,
    action: `FINANCE_CONTRACT_${historyActionType}`,
    targetType: 'FINANCE_CONTRACT',
    targetId: existing.id,
    targetLabel: `${existing.contractReference} — ${existing.title} (${existing.client.name})`,
    metadata: {
      workspaceId: context.workspaceId,
      previousStatus: prevStatus,
      newStatus: nextStatus,
      reason: input.reason.trim() || undefined,
    },
  });

  if (input.action === 'SUBMIT') {
    await NotificationDispatcherService.dispatchToFinanceApprovers({
      workspaceId: context.workspaceId,
      actorId: actor.id,
      category: 'FINANCE',
      eventType: 'FINANCE_CONTRACT_SUBMITTED',
      severity: 'INFO',
      title: `Contract submitted for review: ${existing.contractReference}`,
      message: `${actor.name} submitted contract "${existing.title}" (${existing.contractReference}) for approval.`,
      link: '/finance/contracts',
      targetId: existing.id,
      targetType: 'finance_contract',
    });
  } else if (
    input.action === 'APPROVE' ||
    input.action === 'REJECT' ||
    input.action === 'ACTIVATE'
  ) {
    const eventTypeMap = {
      APPROVE: 'FINANCE_CONTRACT_APPROVED',
      REJECT: 'FINANCE_CONTRACT_REJECTED',
      ACTIVATE: 'FINANCE_CONTRACT_ACTIVATED',
    } as const;
    await NotificationDispatcherService.dispatch({
      workspaceId: context.workspaceId,
      recipientIds: [existing.submittedById, existing.createdById].filter(
        (id): id is string => Boolean(id)
      ),
      actorId: actor.id,
      category: 'FINANCE',
      eventType: eventTypeMap[input.action],
      severity: input.action === 'REJECT' ? 'WARNING' : 'SUCCESS',
      title: `Contract ${historyActionType.toLowerCase()}: ${existing.contractReference}`,
      message: `${actor.name} marked contract "${existing.title}" as ${nextStatus}.`,
      link: '/finance/contracts',
      targetId: existing.id,
      targetType: 'finance_contract',
    });
  }

  return { previousStatus: prevStatus, newStatus: nextStatus };
}

export async function resolveContractScheduleMismatch(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  input: ResolveContractMismatchInput
): Promise<void> {
  if (
    !context.capabilities.includes('finance.contracts.approve') &&
    !context.capabilities.includes('finance.contracts.update')
  ) {
    throw new AuthError(
      'Forbidden: You do not have permission to resolve contract-schedule mismatches.',
      403
    );
  }

  const existing = await prisma.financeContract.findFirst({
    where: {
      id: input.contractId,
      workspaceId: context.workspaceId,
    },
    include: {
      client: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Contract not found in this workspace.', 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.financeContract.update({
      where: { id: existing.id },
      data: {
        mismatchResolved: true,
        mismatchResolutionNotes: input.resolutionNotes.trim(),
      },
    });

    await tx.financeContractHistory.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: existing.id,
        actionType: 'MISMATCH_RESOLVED',
        previousStatus: existing.status,
        newStatus: existing.status,
        reason: input.resolutionNotes.trim(),
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });
  });

  await recordAuditLog({
    actor,
    action: 'FINANCE_CONTRACT_MISMATCH_RESOLVED',
    targetType: 'FINANCE_CONTRACT',
    targetId: existing.id,
    targetLabel: `${existing.contractReference} (${existing.client.name})`,
    metadata: {
      workspaceId: context.workspaceId,
      resolutionNotes: input.resolutionNotes.trim(),
    },
  });
}
