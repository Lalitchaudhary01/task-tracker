import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { MilestoneReleaseActionInput } from '../schemas/milestone.schema';
import type {
  FinanceAccessContextDTO,
  FinanceProfileDTO,
  MilestoneClearanceRule,
  MilestoneReleaseCheckDTO,
  MilestoneReleaseState,
  MilestoneStatus,
} from '../types';
import {
  getTodayIsoDateInTimezone,
  parseDecimalToPaise,
  parsePercentToBps,
} from './payment-calculation.service';
import {
  buildMappedInstallmentDTO,
  evaluateMilestoneClearance,
} from './milestone-payment.service';

export function assertMilestoneReleaseTransition(params: {
  action: 'RELEASE' | 'OVERRIDE' | 'HOLD' | 'REVOKE' | 'COMPLETE' | 'CANCEL';
  currentStatus: MilestoneStatus;
  currentReleaseState: MilestoneReleaseState;
  projectStatus: string;
  clearance: MilestoneReleaseCheckDTO;
  reason: string;
  capabilities: {
    canRelease: boolean;
    canOverride: boolean;
    canUpdate: boolean;
    canCancel: boolean;
  };
}): {
  nextStatus: MilestoneStatus;
  nextReleaseState: MilestoneReleaseState;
  historyActionType: string;
} {
  const {
    action,
    currentStatus,
    currentReleaseState,
    projectStatus,
    clearance,
    reason,
    capabilities,
  } = params;

  switch (action) {
    case 'RELEASE': {
      if (!capabilities.canRelease) {
        throw new AuthError(
          'Forbidden: You do not have permission to release milestones.',
          403
        );
      }
      if (
        currentReleaseState === 'RELEASED' ||
        currentReleaseState === 'OVERRIDDEN'
      ) {
        throw new AuthError(
          'Milestone work release has already been approved.',
          409
        );
      }
      if (projectStatus !== 'Active') {
        throw new AuthError(
          `Cannot release work while project status is "${projectStatus}".`,
          400
        );
      }
      if (currentStatus === 'CANCELLED' || currentStatus === 'COMPLETED') {
        throw new AuthError(
          `Cannot release a ${currentStatus.toLowerCase()} milestone.`,
          400
        );
      }
      if (!clearance.eligibleForRelease) {
        throw new AuthError(
          `Work release BLOCKED: ${clearance.blockingReasons[0] || 'Payment conditions are not satisfied.'}`,
          400
        );
      }
      return {
        nextStatus: 'PAYMENT_CLEARED',
        nextReleaseState: 'RELEASED',
        historyActionType: 'RELEASE',
      };
    }

    case 'OVERRIDE': {
      if (!capabilities.canOverride) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins or Main Admins can override financial release blocks.',
          403
        );
      }
      if (currentStatus === 'CANCELLED' || currentStatus === 'COMPLETED') {
        throw new AuthError(
          `Cannot override a ${currentStatus.toLowerCase()} milestone.`,
          400
        );
      }
      if (projectStatus !== 'Active') {
        throw new AuthError(
          `Cannot override release while project status is "${projectStatus}".`,
          400
        );
      }
      if (currentReleaseState === 'RELEASED' || currentReleaseState === 'OVERRIDDEN') {
        throw new AuthError(
          'Milestone is already released or overridden.',
          409
        );
      }
      if (reason.trim().length < 5) {
        throw new AuthError(
          'An override reason of at least 5 characters is mandatory.',
          400
        );
      }
      return {
        nextStatus: 'PAYMENT_CLEARED',
        nextReleaseState: 'OVERRIDDEN',
        historyActionType: 'OVERRIDE',
      };
    }

    case 'HOLD': {
      if (!capabilities.canRelease && !capabilities.canUpdate) {
        throw new AuthError(
          'Forbidden: You do not have permission to place milestones on hold.',
          403
        );
      }
      if (currentStatus === 'CANCELLED' || currentStatus === 'COMPLETED') {
        throw new AuthError(
          `Cannot put a ${currentStatus.toLowerCase()} milestone on hold.`,
          400
        );
      }
      return {
        nextStatus: 'ON_HOLD',
        nextReleaseState: 'BLOCKED',
        historyActionType: 'HOLD',
      };
    }

    case 'REVOKE': {
      if (!capabilities.canRelease && !capabilities.canOverride) {
        throw new AuthError(
          'Forbidden: Only authorized Finance Admins can revoke an active work release.',
          403
        );
      }
      if (
        currentReleaseState !== 'RELEASED' &&
        currentReleaseState !== 'OVERRIDDEN'
      ) {
        throw new AuthError(
          'Only an active RELEASED or OVERRIDDEN state can be revoked.',
          400
        );
      }
      if (reason.trim().length < 5) {
        throw new AuthError(
          'A revocation reason of at least 5 characters is required.',
          400
        );
      }
      return {
        nextStatus: clearance.cleared ? 'READY_FOR_RELEASE' : 'PAYMENT_PENDING',
        nextReleaseState: clearance.cleared ? 'READY' : 'BLOCKED',
        historyActionType: 'REVOKE',
      };
    }

    case 'COMPLETE': {
      if (!capabilities.canUpdate && !capabilities.canRelease) {
        throw new AuthError(
          'Forbidden: You do not have permission to mark milestones completed.',
          403
        );
      }
      if (
        currentReleaseState !== 'RELEASED' &&
        currentReleaseState !== 'OVERRIDDEN'
      ) {
        throw new AuthError(
          'Milestone must be released or explicitly overridden before marking COMPLETED.',
          400
        );
      }
      return {
        nextStatus: 'COMPLETED',
        nextReleaseState: currentReleaseState,
        historyActionType: 'COMPLETE',
      };
    }

    case 'CANCEL': {
      if (!capabilities.canCancel) {
        throw new AuthError(
          'Forbidden: Only Finance Admins or Main Admins can cancel milestones.',
          403
        );
      }
      if (currentStatus === 'COMPLETED' || currentStatus === 'CANCELLED') {
        throw new AuthError(
          `Milestone is already ${currentStatus.toLowerCase()}.`,
          400
        );
      }
      return {
        nextStatus: 'CANCELLED',
        nextReleaseState: 'BLOCKED',
        historyActionType: 'CANCEL',
      };
    }
  }
}

export async function executeMilestoneReleaseAction(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: MilestoneReleaseActionInput
) {
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const outcome = await prisma.$transaction(async (tx) => {
    const milestone = await tx.projectMilestone.findFirst({
      where: {
        id: input.milestoneId,
        workspaceId: context.workspaceId,
      },
      include: {
        project: { select: { id: true, name: true, status: true, ownerId: true } },
        installmentMappings: {
          include: {
            paymentInstallment: {
              include: {
                paymentSchedule: {
                  select: {
                    scheduleReference: true,
                    status: true,
                    currency: true,
                  },
                },
                manualPayments: {
                  select: { amount: true, verificationStatus: true },
                },
                transactions: {
                  select: { amount: true, gatewayStatus: true },
                },
                refunds: {
                  select: { amount: true, status: true },
                },
              },
            },
          },
        },
      },
    });

    if (!milestone) {
      throw new AuthError('Milestone not found in this workspace.', 404);
    }

    const mappedInputs = milestone.installmentMappings.map(
      (m) =>
        buildMappedInstallmentDTO(
          m.id,
          m.paymentInstallment,
          profile.currencyFormat,
          todayDate
        ).calcInput
    );

    const clearance = evaluateMilestoneClearance({
      projectStatus: milestone.project.status,
      milestoneStatus: milestone.status as MilestoneStatus,
      releaseState: milestone.releaseState as MilestoneReleaseState,
      clearanceRule: milestone.clearanceRule as MilestoneClearanceRule,
      requiredMinPercentBps: milestone.requiredMinPercent
        ? parsePercentToBps(milestone.requiredMinPercent.toString())
        : null,
      requiredMinAmountPaise: milestone.requiredMinAmount
        ? parseDecimalToPaise(milestone.requiredMinAmount.toString())
        : null,
      currency: milestone.currency,
      locale: profile.currencyFormat,
      mappedInstallments: mappedInputs,
    });

    const transition = assertMilestoneReleaseTransition({
      action: input.action,
      currentStatus: milestone.status as MilestoneStatus,
      currentReleaseState: milestone.releaseState as MilestoneReleaseState,
      projectStatus: milestone.project.status,
      clearance,
      reason: input.reason ?? '',
      capabilities: {
        canRelease: context.canReleaseMilestones,
        canOverride: context.canOverrideMilestones,
        canUpdate: context.canUpdateMilestones,
        canCancel: context.canCancelMilestones,
      },
    });

    // Concurrency protection: conditional update fails if state changed concurrently
    const now = new Date();
    const updatedCount = await tx.projectMilestone.updateMany({
      where: {
        id: milestone.id,
        status: milestone.status,
        releaseState: milestone.releaseState,
      },
      data: {
        status: transition.nextStatus,
        releaseState: transition.nextReleaseState,
        updatedById: actor.id,
        ...(input.action === 'RELEASE' || input.action === 'OVERRIDE'
          ? { releasedById: actor.id, releasedAt: now }
          : {}),
      },
    });

    if (updatedCount.count === 0) {
      throw new AuthError(
        'Concurrent state change detected for this milestone. Refresh and retry.',
        409
      );
    }

    const snapshot = {
      mappedInstallments: mappedInputs.map((i) => ({
        installmentId: i.installmentId,
        ref: i.installmentReference,
        scheduledPaise: i.scheduledPaise,
      })),
      mappedScheduledPaise: clearance.mappedScheduledPaise,
      mappedNetPaidPaise: clearance.mappedNetPaidPaise,
      clearancePercent: clearance.clearancePercent,
      cleared: clearance.cleared,
      blockingReasons: clearance.blockingReasons,
    };

    await tx.milestoneReleaseHistory.create({
      data: {
        workspaceId: context.workspaceId,
        milestoneId: milestone.id,
        projectId: milestone.projectId,
        actionType: transition.historyActionType,
        previousReleaseState: milestone.releaseState,
        newReleaseState: transition.nextReleaseState,
        previousMilestoneStatus: milestone.status,
        newMilestoneStatus: transition.nextStatus,
        reason:
          input.reason?.trim() ||
          `Milestone ${input.action.toLowerCase()} confirmed by ${actor.name}.`,
        paymentSnapshotJson: JSON.stringify(snapshot),
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });

    return {
      milestoneId: milestone.id,
      milestoneReference: milestone.milestoneReference,
      projectName: milestone.project.name,
      projectOwnerId: milestone.project.ownerId,
      createdById: milestone.createdById,
      transition,
    };
  });

  await recordAuditLog({
    actor,
    action: `finance.milestone.${input.action.toLowerCase()}`,
    targetType: 'PROJECT_MILESTONE',
    targetId: outcome.milestoneId,
    targetLabel: `${outcome.milestoneReference} (${outcome.transition.nextReleaseState} / ${outcome.transition.nextStatus})`,
    metadata: {
      workspaceId: context.workspaceId,
      action: input.action,
      reason: input.reason || '',
    },
  });

  if (input.action === 'RELEASE' || input.action === 'OVERRIDE') {
    await NotificationDispatcherService.dispatch({
      workspaceId: context.workspaceId,
      recipientIds: [outcome.projectOwnerId, outcome.createdById].filter(
        (id): id is string => Boolean(id)
      ),
      actorId: actor.id,
      category: 'FINANCE',
      eventType: 'FINANCE_MILESTONE_RELEASED',
      severity: 'SUCCESS',
      title: `Milestone released: ${outcome.milestoneReference}`,
      message: `${actor.name} released milestone ${outcome.milestoneReference} for project "${outcome.projectName}".`,
      link: '/finance/milestones',
      targetId: outcome.milestoneId,
      targetType: 'project_milestone',
      idempotencyKey: `finance-milestone-released:${outcome.milestoneId}:${input.action}`,
    });
  }

  return {
    milestoneId: outcome.milestoneId,
    milestoneReference: outcome.milestoneReference,
    projectName: outcome.projectName,
    transition: outcome.transition,
  };
}
