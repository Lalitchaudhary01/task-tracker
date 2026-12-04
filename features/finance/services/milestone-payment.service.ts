import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { MapMilestoneInstallmentsInput } from '../schemas/milestone.schema';
import type {
  FinanceAccessContextDTO,
  FinanceCurrencyFormat,
  FinanceProfileDTO,
  MilestoneClearanceRule,
  MilestoneMappedInstallmentDTO,
  MilestoneReleaseCheckDTO,
  MilestoneReleaseState,
  MilestoneStatus,
  PaymentInstallmentStatus,
  PaymentScheduleStatus,
} from '../types';
import {
  deriveInstallmentCalculation,
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  paiseToDecimalString,
  parseDecimalToPaise,
  parsePercentToBps,
} from './payment-calculation.service';
import type { PrismaTxClient } from './installment.service';

export interface MilestoneClearanceInstallmentInput {
  installmentId: string;
  installmentReference: string;
  name: string;
  scheduleId: string;
  scheduleReference: string;
  scheduleStatus: PaymentScheduleStatus;
  dueDate: string;
  scheduledPaise: number;
  manualVerifiedPaise: number;
  gatewayCapturedPaise: number;
  refundedPaise: number;
  currency: string;
}

export function evaluateMilestoneClearance(params: {
  projectStatus: string;
  milestoneStatus: MilestoneStatus;
  releaseState: MilestoneReleaseState;
  clearanceRule: MilestoneClearanceRule;
  requiredMinPercentBps: number | null;
  requiredMinAmountPaise: number | null;
  currency: string;
  locale: FinanceCurrencyFormat;
  mappedInstallments: MilestoneClearanceInstallmentInput[];
}): MilestoneReleaseCheckDTO {
  const {
    projectStatus,
    milestoneStatus,
    releaseState,
    clearanceRule,
    requiredMinPercentBps,
    requiredMinAmountPaise,
    currency,
    locale,
    mappedInstallments,
  } = params;

  const uniqueMap = new Map<string, MilestoneClearanceInstallmentInput>();
  for (const inst of mappedInstallments) {
    uniqueMap.set(inst.installmentId, inst);
  }
  const uniqueInsts = Array.from(uniqueMap.values());

  let mappedScheduledPaise = 0;
  let mappedNetPaidPaise = 0;
  let hasCancelledInstallment = false;
  let allFullPaid = uniqueInsts.length > 0;

  for (const inst of uniqueInsts) {
    if (inst.scheduleStatus === 'CANCELLED') {
      hasCancelledInstallment = true;
      allFullPaid = false;
      continue;
    }
    const netPaid = Math.max(
      0,
      inst.manualVerifiedPaise + inst.gatewayCapturedPaise - inst.refundedPaise
    );
    mappedScheduledPaise += inst.scheduledPaise;
    mappedNetPaidPaise += netPaid;
    if (netPaid < inst.scheduledPaise) {
      allFullPaid = false;
    }
  }

  const mappedRemainingPaise = Math.max(
    0,
    mappedScheduledPaise - mappedNetPaidPaise
  );

  const clearancePercent =
    clearanceRule === 'NO_PAYMENT_REQUIRED'
      ? 100
      : mappedScheduledPaise > 0
        ? Math.min(
            100,
            Math.round((mappedNetPaidPaise * 100) / mappedScheduledPaise)
          )
        : 0;

  let paymentSatisfied = false;
  let paymentDetail = '';

  switch (clearanceRule) {
    case 'NO_PAYMENT_REQUIRED':
      paymentSatisfied = true;
      paymentDetail = 'Zero-payment gate configured.';
      break;
    case 'MIN_PERCENTAGE': {
      const targetBps = requiredMinPercentBps ?? 10000;
      const meetsPct =
        mappedScheduledPaise > 0 &&
        !hasCancelledInstallment &&
        mappedNetPaidPaise * 10000 >= mappedScheduledPaise * targetBps;
      paymentSatisfied = meetsPct;
      paymentDetail =
        mappedScheduledPaise === 0
          ? 'At least one active installment must be mapped.'
          : `Cleared ${clearancePercent}% of required ${(targetBps / 100).toFixed(2)}%.`;
      break;
    }
    case 'MIN_AMOUNT': {
      const targetPaise = requiredMinAmountPaise ?? 0;
      paymentSatisfied =
        !hasCancelledInstallment &&
        targetPaise > 0 &&
        mappedNetPaidPaise >= targetPaise;
      paymentDetail = `Net cleared ${formatCurrencyPaise(mappedNetPaidPaise, currency, locale)} of required ${formatCurrencyPaise(targetPaise, currency, locale)}.`;
      break;
    }
    case 'FULL_MAPPED_INSTALLMENTS':
    default:
      paymentSatisfied =
        uniqueInsts.length > 0 && !hasCancelledInstallment && allFullPaid;
      paymentDetail =
        uniqueInsts.length === 0
          ? 'No installments mapped to milestone yet.'
          : hasCancelledInstallment
            ? 'One or more mapped installments belong to a CANCELLED schedule.'
            : allFullPaid
              ? `All ${uniqueInsts.length} mapped installment(s) 100% cleared.`
              : `Remaining ${formatCurrencyPaise(mappedRemainingPaise, currency, locale)} across mapped installments.`;
      break;
  }

  const projectIsActive = projectStatus === 'Active';
  const milestoneNotClosed =
    milestoneStatus !== 'CANCELLED' && milestoneStatus !== 'COMPLETED';
  const noHoldConflict = milestoneStatus !== 'ON_HOLD';
  const noCancelledMapped = !hasCancelledInstallment;

  const blockingReasons: string[] = [];
  if (!projectIsActive) {
    blockingReasons.push(
      `Project is currently "${projectStatus}" (must be Active).`
    );
  }
  if (!milestoneNotClosed) {
    blockingReasons.push(
      `Milestone is ${milestoneStatus.toLowerCase()} and cannot be released.`
    );
  }
  if (!noHoldConflict) {
    blockingReasons.push('Milestone is ON HOLD and requires admin review.');
  }
  if (!noCancelledMapped) {
    blockingReasons.push(
      'Contains a cancelled schedule/installment mapping; update mapping before release.'
    );
  }
  if (!paymentSatisfied) {
    blockingReasons.push(paymentDetail);
  }

  const eligibleForRelease =
    projectIsActive &&
    milestoneNotClosed &&
    noHoldConflict &&
    noCancelledMapped &&
    paymentSatisfied &&
    releaseState !== 'RELEASED' &&
    releaseState !== 'OVERRIDDEN';

  return {
    eligibleForRelease,
    cleared: paymentSatisfied && noCancelledMapped,
    mappedScheduledPaise,
    mappedScheduledDisplay: formatCurrencyPaise(
      mappedScheduledPaise,
      currency,
      locale
    ),
    mappedNetPaidPaise,
    mappedNetPaidDisplay: formatCurrencyPaise(
      mappedNetPaidPaise,
      currency,
      locale
    ),
    mappedRemainingPaise,
    mappedRemainingDisplay: formatCurrencyPaise(
      mappedRemainingPaise,
      currency,
      locale
    ),
    clearancePercent,
    blockingReasons,
    conditionsChecklist: [
      {
        key: 'project_active',
        label: 'Associated project is Active',
        passed: projectIsActive,
        detail: `Current project status: ${projectStatus}`,
      },
      {
        key: 'milestone_open',
        label: 'Milestone is not cancelled, completed, or on hold',
        passed: milestoneNotClosed && noHoldConflict,
        detail: `Current milestone status: ${milestoneStatus.replace(/_/g, ' ')}`,
      },
      {
        key: 'no_cancelled_mapping',
        label: 'No cancelled mapped installments',
        passed: noCancelledMapped,
        detail: noCancelledMapped
          ? 'All mapped installments are valid.'
          : 'Mapped schedule/installment was cancelled.',
      },
      {
        key: 'payment_cleared',
        label: 'Configured payment clearance rule satisfied',
        passed: paymentSatisfied,
        detail: paymentDetail,
      },
    ],
  };
}

export function buildMappedInstallmentDTO(
  mapId: string,
  row: {
    id: string;
    installmentReference: string;
    name: string;
    paymentScheduleId: string;
    dueDate: string;
    amount: { toString(): string };
    paymentSchedule: { scheduleReference: string; status: string; currency: string };
    manualPayments: Array<{ amount: { toString(): string }; verificationStatus: string }>;
    transactions: Array<{ amount: { toString(): string }; gatewayStatus: string }>;
    refunds: Array<{ amount: { toString(): string }; status: string }>;
  },
  locale: FinanceCurrencyFormat,
  todayDate: string
): {
  dto: MilestoneMappedInstallmentDTO;
  calcInput: MilestoneClearanceInstallmentInput;
} {
  const scheduledPaise = parseDecimalToPaise(row.amount.toString());
  const manualVerifiedPaise = row.manualPayments
    .filter((p) => p.verificationStatus === 'VERIFIED')
    .reduce((s, p) => s + parseDecimalToPaise(p.amount.toString()), 0);
  const gatewayCapturedPaise = row.transactions
    .filter((t) => t.gatewayStatus === 'CAPTURED')
    .reduce((s, t) => s + parseDecimalToPaise(t.amount.toString()), 0);
  const refundedPaise = row.refunds
    .filter((r) => r.status === 'PROCESSED')
    .reduce((s, r) => s + parseDecimalToPaise(r.amount.toString()), 0);

  const netPaidPaise = Math.max(
    0,
    manualVerifiedPaise + gatewayCapturedPaise - refundedPaise
  );
  const scheduleStatus = row.paymentSchedule.status as PaymentScheduleStatus;
  const currency = row.paymentSchedule.currency || 'INR';

  const calc = deriveInstallmentCalculation({
    scheduledPaise,
    verifiedPaidPaise: netPaidPaise,
    pendingPaise: 0,
    scheduleStatus,
    dueDate: row.dueDate,
    todayDate,
  });

  return {
    dto: {
      mapId,
      installmentId: row.id,
      installmentReference: row.installmentReference,
      name: row.name,
      scheduleId: row.paymentScheduleId,
      scheduleReference: row.paymentSchedule.scheduleReference,
      scheduleStatus,
      dueDate: row.dueDate,
      status: calc.effectiveStatus as PaymentInstallmentStatus,
      scheduledPaise,
      scheduledDisplay: formatCurrencyPaise(scheduledPaise, currency, locale),
      netPaidPaise,
      netPaidDisplay: formatCurrencyPaise(netPaidPaise, currency, locale),
      manualVerifiedPaise,
      gatewayCapturedPaise,
      refundedPaise,
      remainingPaise: calc.remainingPaise,
      remainingDisplay: formatCurrencyPaise(
        calc.remainingPaise,
        currency,
        locale
      ),
      currency,
    },
    calcInput: {
      installmentId: row.id,
      installmentReference: row.installmentReference,
      name: row.name,
      scheduleId: row.paymentScheduleId,
      scheduleReference: row.paymentSchedule.scheduleReference,
      scheduleStatus,
      dueDate: row.dueDate,
      scheduledPaise,
      manualVerifiedPaise,
      gatewayCapturedPaise,
      refundedPaise,
      currency,
    },
  };
}

/**
 * Synchronizes all milestones referencing a schedule (by direct link or mapped
 * installments) inside an active Prisma transaction whenever payments, refunds,
 * or schedule cancellations change settlement balances.
 */
export async function syncMilestonesForScheduleTx(
  tx: PrismaTxClient,
  params: {
    scheduleId: string;
    timezone?: string;
    locale?: FinanceCurrencyFormat;
  }
): Promise<void> {
  const milestones = await tx.projectMilestone.findMany({
    where: {
      OR: [
        { paymentScheduleId: params.scheduleId },
        {
          installmentMappings: {
            some: {
              paymentInstallment: { paymentScheduleId: params.scheduleId },
            },
          },
        },
      ],
    },
    include: {
      project: { select: { status: true } },
      installmentMappings: {
        include: {
          paymentInstallment: {
            include: {
              paymentSchedule: {
                select: { scheduleReference: true, status: true, currency: true },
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

  if (milestones.length === 0) return;

  const todayDate = getTodayIsoDateInTimezone(params.timezone || 'Asia/Kolkata');
  const locale = params.locale ?? 'en-IN';

  for (const ms of milestones) {
    if (ms.status === 'CANCELLED' || ms.status === 'COMPLETED') {
      continue;
    }

    const mappedInputs = ms.installmentMappings.map(
      (m) =>
        buildMappedInstallmentDTO(
          m.id,
          m.paymentInstallment,
          locale,
          todayDate
        ).calcInput
    );

    const clearance = evaluateMilestoneClearance({
      projectStatus: ms.project.status,
      milestoneStatus: ms.status as MilestoneStatus,
      releaseState: ms.releaseState as MilestoneReleaseState,
      clearanceRule: ms.clearanceRule as MilestoneClearanceRule,
      requiredMinPercentBps: ms.requiredMinPercent
        ? parsePercentToBps(ms.requiredMinPercent.toString())
        : null,
      requiredMinAmountPaise: ms.requiredMinAmount
        ? parseDecimalToPaise(ms.requiredMinAmount.toString())
        : null,
      currency: ms.currency,
      locale,
      mappedInstallments: mappedInputs,
    });

    const snapshotJson = JSON.stringify({
      mappedScheduledPaise: clearance.mappedScheduledPaise,
      mappedNetPaidPaise: clearance.mappedNetPaidPaise,
      clearancePercent: clearance.clearancePercent,
      cleared: clearance.cleared,
      blockingReasons: clearance.blockingReasons,
    });

    const prevReleaseState = ms.releaseState as MilestoneReleaseState;
    const prevStatus = ms.status as MilestoneStatus;

    let nextReleaseState = prevReleaseState;
    let nextStatus = prevStatus;
    let historyAction: string | null = null;
    let reason = '';

    if (prevReleaseState === 'RELEASED') {
      // Policy for already-released work: if refund/cancellation invalidates clearance,
      // preserve prior RELEASE history row and place an explicit ON_HOLD financial review flag.
      if (!clearance.cleared) {
        nextReleaseState = 'BLOCKED';
        nextStatus = 'ON_HOLD';
        historyAction = 'REFUND_REVERSAL_HOLD';
        reason =
          'Previously released milestone placed ON_HOLD because a refund or cancellation reduced net cleared funds below threshold.';
      }
    } else if (prevReleaseState === 'OVERRIDDEN') {
      // Explicit administrative override remains honored on payment sync unless manually revoked.
      continue;
    } else if (clearance.cleared && ms.project.status === 'Active') {
      if (prevReleaseState !== 'READY' && prevStatus !== 'ON_HOLD') {
        nextReleaseState = 'READY';
        nextStatus = 'READY_FOR_RELEASE';
        historyAction = 'READY';
        reason =
          'Mapped financial clearance conditions met. Milestone ready for authorized release.';
      }
    } else {
      if (prevReleaseState === 'READY') {
        nextReleaseState = 'BLOCKED';
        nextStatus = 'PAYMENT_PENDING';
        historyAction = 'REFUND_REVERSAL_HOLD';
        reason =
          'Milestone clearance lost due to refund, schedule change, or cancellation.';
      } else if (
        prevStatus === 'PAYMENT_CLEARED' ||
        prevStatus === 'READY_FOR_RELEASE'
      ) {
        nextReleaseState = 'BLOCKED';
        nextStatus = 'PAYMENT_PENDING';
        historyAction = 'BLOCK';
        reason = clearance.blockingReasons[0] || 'Payment clearance pending.';
      }
    }

    if (nextReleaseState !== prevReleaseState || nextStatus !== prevStatus) {
      await tx.projectMilestone.update({
        where: { id: ms.id },
        data: {
          releaseState: nextReleaseState,
          status: nextStatus,
        },
      });

      if (historyAction) {
        await tx.milestoneReleaseHistory.create({
          data: {
            workspaceId: ms.workspaceId,
            milestoneId: ms.id,
            projectId: ms.projectId,
            actionType: historyAction,
            previousReleaseState: prevReleaseState,
            newReleaseState: nextReleaseState,
            previousMilestoneStatus: prevStatus,
            newMilestoneStatus: nextStatus,
            reason,
            paymentSnapshotJson: snapshotJson,
            actorName: 'Finance Ledger Sync',
            actorEmail: 'system@arthovista.internal',
          },
        });
      }
    }
  }
}

export async function mapInstallmentsToMilestone(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: MapMilestoneInstallmentsInput
): Promise<void> {
  if (!context.capabilities.includes('finance.milestones.mapPayments')) {
    throw new AuthError(
      'Forbidden: You do not have permission to map installments to milestones.',
      403
    );
  }

  const uniqueInstIds = Array.from(new Set(input.installmentIds));
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const auditInfo = await prisma.$transaction(async (tx) => {
    const milestone = await tx.projectMilestone.findFirst({
      where: {
        id: input.milestoneId,
        workspaceId: context.workspaceId,
      },
      include: {
        project: { select: { status: true } },
      },
    });

    if (!milestone) {
      throw new AuthError('Milestone not found in this workspace.', 404);
    }
    if (milestone.status === 'CANCELLED' || milestone.status === 'COMPLETED') {
      throw new AuthError(
        `Cannot remap installments on a ${milestone.status.toLowerCase()} milestone.`,
        400
      );
    }

    const installments =
      uniqueInstIds.length > 0
        ? await tx.paymentInstallment.findMany({
            where: {
              id: { in: uniqueInstIds },
              workspaceId: context.workspaceId,
            },
            include: {
              paymentSchedule: {
                select: {
                  id: true,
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
          })
        : [];

    if (installments.length !== uniqueInstIds.length) {
      throw new AuthError(
        'One or more selected installments do not belong to this workspace.',
        404
      );
    }

    // Enforce consistent schedule if milestone is explicitly bound to one schedule
    if (milestone.paymentScheduleId) {
      const mismatch = installments.find(
        (i) => i.paymentScheduleId !== milestone.paymentScheduleId
      );
      if (mismatch) {
        throw new AuthError(
          `Installment ${mismatch.installmentReference} belongs to a different schedule than the milestone.`,
          400
        );
      }
    }

    await tx.milestoneInstallmentMap.deleteMany({
      where: { milestoneId: milestone.id },
    });

    if (uniqueInstIds.length > 0) {
      await tx.milestoneInstallmentMap.createMany({
        data: uniqueInstIds.map((instId) => ({
          workspaceId: context.workspaceId,
          milestoneId: milestone.id,
          paymentInstallmentId: instId,
          createdById: actor.id,
        })),
      });
    }

    const mappedInputs = installments.map(
      (i) =>
        buildMappedInstallmentDTO(
          milestone.id,
          i,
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

    const nextExpectedAmount =
      milestone.expectedAmount.toString() === '0.00' &&
      clearance.mappedScheduledPaise > 0
        ? paiseToDecimalString(clearance.mappedScheduledPaise)
        : undefined;

    let nextReleaseState = milestone.releaseState as MilestoneReleaseState;
    let nextStatus = milestone.status as MilestoneStatus;

    if (
      nextReleaseState !== 'RELEASED' &&
      nextReleaseState !== 'OVERRIDDEN' &&
      milestone.status !== 'ON_HOLD'
    ) {
      if (clearance.cleared && milestone.project.status === 'Active') {
        nextReleaseState = 'READY';
        nextStatus = 'READY_FOR_RELEASE';
      } else {
        nextReleaseState = 'BLOCKED';
        if (uniqueInstIds.length > 0) {
          nextStatus = 'PAYMENT_PENDING';
        }
      }
    }

    await tx.projectMilestone.update({
      where: { id: milestone.id },
      data: {
        releaseState: nextReleaseState,
        status: nextStatus,
        updatedById: actor.id,
        ...(nextExpectedAmount ? { expectedAmount: nextExpectedAmount } : {}),
      },
    });

    await tx.milestoneReleaseHistory.create({
      data: {
        workspaceId: context.workspaceId,
        milestoneId: milestone.id,
        projectId: milestone.projectId,
        actionType: 'PAYMENT_SYNC',
        previousReleaseState: milestone.releaseState,
        newReleaseState: nextReleaseState,
        previousMilestoneStatus: milestone.status,
        newMilestoneStatus: nextStatus,
        reason: `Mapped ${uniqueInstIds.length} installment(s) to milestone.`,
        paymentSnapshotJson: JSON.stringify({
          installmentIds: uniqueInstIds,
          mappedScheduledPaise: clearance.mappedScheduledPaise,
          mappedNetPaidPaise: clearance.mappedNetPaidPaise,
          cleared: clearance.cleared,
        }),
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });

    return {
      milestoneRef: milestone.milestoneReference,
      count: uniqueInstIds.length,
    };
  });

  await recordAuditLog({
    actor,
    action: 'finance.milestone.payments_mapped',
    targetType: 'PROJECT_MILESTONE',
    targetId: input.milestoneId,
    targetLabel: `${auditInfo.milestoneRef} (${auditInfo.count} installments mapped)`,
    metadata: {
      workspaceId: context.workspaceId,
      installmentIds: uniqueInstIds,
    },
  });
}
