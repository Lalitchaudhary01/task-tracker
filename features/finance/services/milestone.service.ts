import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, canAccessProject, type AuthUser } from '@/lib/rbac';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { resolveFinanceAuthorizationForUser } from '../lib/authorization';
import type {
  CreateMilestoneInput,
  ListMilestonesQueryInput,
  UpdateMilestoneInput,
} from '../schemas/milestone.schema';
import type {
  FinanceAccessContextDTO,
  FinanceProfileDTO,
  MilestoneClearanceRule,
  MilestoneReleaseState,
  MilestonesListResponseDTO,
  MilestoneStatus,
  ProjectMilestoneDetailDTO,
  ProjectMilestoneSummaryDTO,
  ProjectSideMilestoneItemDTO,
  ProjectSideMilestonesResponseDTO,
} from '../types';
import {
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  paiseToDecimalString,
  parseDecimalToPaise,
  parsePercentToBps,
} from './payment-calculation.service';
import type { PrismaTxClient } from './installment.service';
import {
  buildMappedInstallmentDTO,
  evaluateMilestoneClearance,
} from './milestone-payment.service';
import { getOrInitializeFinanceProfile } from './finance-profile.service';

async function generateNextMilestoneRefTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `MS-${year}-`;
  const latest = await tx.projectMilestone.findFirst({
    where: { workspaceId, milestoneReference: { startsWith: prefix } },
    orderBy: { milestoneReference: 'desc' },
    select: { milestoneReference: true },
  });
  let nextNum = 1;
  if (latest?.milestoneReference) {
    const parsed = Number.parseInt(
      latest.milestoneReference.slice(prefix.length),
      10
    );
    if (Number.isFinite(parsed) && parsed >= 1) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

function serializeMilestoneRow(
  row: {
    id: string;
    workspaceId: string;
    milestoneReference: string;
    name: string;
    description: string;
    projectId: string;
    paymentScheduleId: string | null;
    clientId: string | null;
    sequenceNumber: number;
    plannedStartDate: string | null;
    plannedCompletionDate: string | null;
    expectedAmount: Prisma.Decimal;
    clearanceRule: string;
    requiredMinPercent: Prisma.Decimal | null;
    requiredMinAmount: Prisma.Decimal | null;
    currency: string;
    status: string;
    releaseState: string;
    workCompleted: boolean;
    completionNotes: string;
    evidenceSummary: string;
    releasedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    project: { code: string; name: string; status: string };
    paymentSchedule?: { scheduleReference: string } | null;
    client?: { name: string } | null;
    releasedBy?: { name: string } | null;
    createdBy: { name: string };
    installmentMappings: Array<{
      id: string;
      paymentInstallment: {
        id: string;
        installmentReference: string;
        name: string;
        paymentScheduleId: string;
        dueDate: string;
        amount: Prisma.Decimal;
        paymentSchedule: {
          scheduleReference: string;
          status: string;
          currency: string;
        };
        manualPayments: Array<{
          amount: Prisma.Decimal;
          verificationStatus: string;
        }>;
        transactions: Array<{
          amount: Prisma.Decimal;
          gatewayStatus: string;
        }>;
        refunds: Array<{
          amount: Prisma.Decimal;
          status: string;
        }>;
      };
    }>;
  },
  profile: FinanceProfileDTO,
  todayDate: string
): {
  summary: ProjectMilestoneSummaryDTO;
  mappedInstallments: ReturnType<typeof buildMappedInstallmentDTO>['dto'][];
} {
  const mappedPairs = row.installmentMappings.map((m) =>
    buildMappedInstallmentDTO(
      m.id,
      m.paymentInstallment,
      profile.currencyFormat,
      todayDate
    )
  );

  const clearance = evaluateMilestoneClearance({
    projectStatus: row.project.status,
    milestoneStatus: row.status as MilestoneStatus,
    releaseState: row.releaseState as MilestoneReleaseState,
    clearanceRule: row.clearanceRule as MilestoneClearanceRule,
    requiredMinPercentBps: row.requiredMinPercent
      ? parsePercentToBps(row.requiredMinPercent.toString())
      : null,
    requiredMinAmountPaise: row.requiredMinAmount
      ? parseDecimalToPaise(row.requiredMinAmount.toString())
      : null,
    currency: row.currency,
    locale: profile.currencyFormat,
    mappedInstallments: mappedPairs.map((p) => p.calcInput),
  });

  const expectedPaise = parseDecimalToPaise(row.expectedAmount.toString());

  return {
    summary: {
      id: row.id,
      workspaceId: row.workspaceId,
      milestoneReference: row.milestoneReference,
      name: row.name,
      description: row.description,
      projectId: row.projectId,
      projectCode: row.project.code,
      projectName: row.project.name,
      projectStatus: row.project.status,
      paymentScheduleId: row.paymentScheduleId,
      scheduleReference: row.paymentSchedule?.scheduleReference ?? null,
      clientId: row.clientId,
      clientName: row.client?.name ?? null,
      sequenceNumber: row.sequenceNumber,
      plannedStartDate: row.plannedStartDate,
      plannedCompletionDate: row.plannedCompletionDate,
      expectedAmount: paiseToDecimalString(expectedPaise),
      expectedAmountDisplay: formatCurrencyPaise(
        expectedPaise,
        row.currency,
        profile.currencyFormat
      ),
      clearanceRule: row.clearanceRule as MilestoneClearanceRule,
      requiredMinPercent: row.requiredMinPercent?.toString() ?? null,
      requiredMinAmount: row.requiredMinAmount?.toString() ?? null,
      currency: row.currency,
      status: row.status as MilestoneStatus,
      releaseState: row.releaseState as MilestoneReleaseState,
      workCompleted: row.workCompleted,
      completionNotes: row.completionNotes,
      evidenceSummary: row.evidenceSummary,
      mappedInstallmentsCount: mappedPairs.length,
      clearance,
      releasedByName: row.releasedBy?.name ?? null,
      releasedAt: row.releasedAt ? row.releasedAt.toISOString() : null,
      createdByName: row.createdBy.name,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
    mappedInstallments: mappedPairs.map((p) => p.dto),
  };
}

export async function listMilestonesForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListMilestonesQueryInput
): Promise<MilestonesListResponseDTO> {
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const [
    allStatuses,
    rows,
    projects,
    schedules,
    installmentRows,
  ] = await Promise.all([
    prisma.projectMilestone.groupBy({
      by: ['status', 'releaseState'],
      where: { workspaceId: context.workspaceId },
      _count: { _all: true },
    }),
    prisma.projectMilestone.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.projectId !== 'ALL' ? { projectId: query.projectId } : {}),
        ...(query.status !== 'ALL' ? { status: query.status } : {}),
        ...(query.releaseState !== 'ALL'
          ? { releaseState: query.releaseState }
          : {}),
      },
      include: {
        project: { select: { code: true, name: true, status: true } },
        paymentSchedule: { select: { scheduleReference: true } },
        client: { select: { name: true } },
        releasedBy: { select: { name: true } },
        createdBy: { select: { name: true } },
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
      orderBy: [{ createdAt: 'desc' }, { sequenceNumber: 'asc' }],
    }),
    prisma.project.findMany({
      where: { department: { workspaceId: context.workspaceId } },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, status: true },
    }),
    prisma.paymentSchedule.findMany({
      where: {
        workspaceId: context.workspaceId,
        status: { not: 'CANCELLED' },
      },
      include: { client: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentInstallment.findMany({
      where: {
        workspaceId: context.workspaceId,
        paymentSchedule: { status: { not: 'CANCELLED' } },
      },
      include: {
        paymentSchedule: {
          select: {
            id: true,
            scheduleReference: true,
            status: true,
            projectId: true,
            currency: true,
          },
        },
        client: { select: { name: true } },
        manualPayments: {
          where: { verificationStatus: 'VERIFIED' },
          select: { amount: true },
        },
        transactions: {
          where: { gatewayStatus: 'CAPTURED' },
          select: { amount: true },
        },
        refunds: {
          where: { status: 'PROCESSED' },
          select: { amount: true },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { sequenceNumber: 'asc' }],
    }),
  ]);

  let items = rows.map(
    (r) => serializeMilestoneRow(r, profile, todayDate).summary
  );

  const q = query.search.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.milestoneReference.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.projectName.toLowerCase().includes(q) ||
        i.projectCode.toLowerCase().includes(q) ||
        (i.clientName ?? '').toLowerCase().includes(q) ||
        (i.scheduleReference ?? '').toLowerCase().includes(q)
    );
  }

  const totalCount = items.length;
  const start = (query.page - 1) * query.pageSize;

  return {
    context,
    profile,
    items: items.slice(start, start + query.pageSize),
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    projects,
    schedules: schedules.map((s) => ({
      id: s.id,
      scheduleReference: s.scheduleReference,
      clientId: s.clientId,
      clientName: s.client.name,
      projectId: s.projectId,
      status: s.status,
      currency: s.currency,
    })),
    availableInstallments: installmentRows.map((inst) => {
      const scheduledPaise = parseDecimalToPaise(inst.amount.toString());
      const paidPaise = Math.max(
        0,
        inst.manualPayments.reduce(
          (s, p) => s + parseDecimalToPaise(p.amount.toString()),
          0
        ) +
          inst.transactions.reduce(
            (s, t) => s + parseDecimalToPaise(t.amount.toString()),
            0
          ) -
          inst.refunds.reduce(
            (s, r) => s + parseDecimalToPaise(r.amount.toString()),
            0
          )
      );
      const remainingPaise = Math.max(0, scheduledPaise - paidPaise);
      const curr = inst.paymentSchedule.currency || 'INR';

      return {
        id: inst.id,
        installmentReference: inst.installmentReference,
        name: inst.name,
        paymentScheduleId: inst.paymentScheduleId,
        scheduleReference: inst.paymentSchedule.scheduleReference,
        scheduleStatus: inst.paymentSchedule.status,
        projectId: inst.paymentSchedule.projectId,
        clientName: inst.client.name,
        amountDisplay: formatCurrencyPaise(
          scheduledPaise,
          curr,
          profile.currencyFormat
        ),
        remainingDisplay: formatCurrencyPaise(
          remainingPaise,
          curr,
          profile.currencyFormat
        ),
        dueDate: inst.dueDate,
      };
    }),
    summary: allStatuses.reduce(
      (acc, g) => {
        const count = g._count._all;
        acc.totalCount += count;
        if (g.releaseState === 'READY' || g.status === 'READY_FOR_RELEASE') {
          acc.readyForReleaseCount += count;
        }
        if (g.status === 'PAYMENT_PENDING' || g.releaseState === 'BLOCKED') {
          acc.paymentPendingCount += count;
        }
        if (g.releaseState === 'RELEASED' || g.releaseState === 'OVERRIDDEN') {
          acc.releasedCount += count;
        }
        if (g.status === 'ON_HOLD') {
          acc.onHoldCount += count;
        }
        return acc;
      },
      {
        totalCount: 0,
        readyForReleaseCount: 0,
        paymentPendingCount: 0,
        releasedCount: 0,
        onHoldCount: 0,
      }
    ),
  };
}

export async function getMilestoneDetail(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  milestoneId: string
): Promise<ProjectMilestoneDetailDTO> {
  const row = await prisma.projectMilestone.findFirst({
    where: {
      id: milestoneId,
      workspaceId: context.workspaceId,
    },
    include: {
      project: { select: { code: true, name: true, status: true } },
      paymentSchedule: { select: { scheduleReference: true } },
      client: { select: { name: true } },
      releasedBy: { select: { name: true } },
      createdBy: { select: { name: true } },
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
      releaseHistory: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!row) {
    throw new AuthError('Milestone not found in this workspace.', 404);
  }

  const todayDate = getTodayIsoDateInTimezone(profile.timezone);
  const serialized = serializeMilestoneRow(row, profile, todayDate);

  return {
    ...serialized.summary,
    mappedInstallments: serialized.mappedInstallments,
    releaseHistory: context.canViewMilestoneHistory
      ? row.releaseHistory.map((h) => ({
          id: h.id,
          actionType: h.actionType,
          previousReleaseState: h.previousReleaseState,
          newReleaseState: h.newReleaseState,
          previousMilestoneStatus: h.previousMilestoneStatus,
          newMilestoneStatus: h.newMilestoneStatus,
          reason: h.reason,
          paymentSnapshotJson: h.paymentSnapshotJson,
          actorName: h.actorName,
          actorEmail: h.actorEmail,
          createdAt: h.createdAt.toISOString(),
        }))
      : [],
  };
}

export async function createProjectMilestone(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CreateMilestoneInput
): Promise<ProjectMilestoneDetailDTO> {
  if (!context.capabilities.includes('finance.milestones.create')) {
    throw new AuthError(
      'Forbidden: You do not have permission to create milestones.',
      403
    );
  }

  const expectedPaise = parseDecimalToPaise(input.expectedAmount);
  const reqMinPctBps = input.requiredMinPercent
    ? parsePercentToBps(input.requiredMinPercent)
    : null;
  const reqMinAmtPaise = input.requiredMinAmount
    ? parseDecimalToPaise(input.requiredMinAmount)
    : null;

  const uniqueInstIds = Array.from(new Set(input.mappedInstallmentIds));
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const createdId = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, name: true, status: true },
    });
    if (!project) {
      throw new AuthError('Selected project does not exist.', 404);
    }

    const dupSeq = await tx.projectMilestone.findUnique({
      where: {
        projectId_sequenceNumber: {
          projectId: project.id,
          sequenceNumber: input.sequenceNumber,
        },
      },
      select: { id: true },
    });
    if (dupSeq) {
      throw new AuthError(
        `Sequence number #${input.sequenceNumber} is already used for project "${project.name}".`,
        409
      );
    }

    let scheduleClientId: string | null = null;
    let verifiedScheduleId: string | null = null;
    let currency: string = input.currency || profile.defaultCurrency || 'INR';

    if (input.paymentScheduleId) {
      const schedule = await tx.paymentSchedule.findFirst({
        where: {
          id: input.paymentScheduleId,
          workspaceId: context.workspaceId,
        },
        select: { id: true, clientId: true, currency: true, status: true },
      });
      if (!schedule) {
        throw new AuthError(
          'Linked payment schedule not found in this workspace.',
          404
        );
      }
      verifiedScheduleId = schedule.id;
      scheduleClientId = schedule.clientId;
      currency = schedule.currency || currency;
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
        'One or more mapped installments belong to another workspace or do not exist.',
        404
      );
    }

    if (verifiedScheduleId) {
      const mismatched = installments.find(
        (i) => i.paymentScheduleId !== verifiedScheduleId
      );
      if (mismatched) {
        throw new AuthError(
          `Installment ${mismatched.installmentReference} does not belong to the linked schedule.`,
          400
        );
      }
    }

    if (!scheduleClientId && installments[0]) {
      scheduleClientId = installments[0].clientId;
    }

    const mappedInputs = installments.map(
      (i) =>
        buildMappedInstallmentDTO(
          'pending',
          i,
          profile.currencyFormat,
          todayDate
        ).calcInput
    );

    const clearance = evaluateMilestoneClearance({
      projectStatus: project.status,
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: input.clearanceRule,
      requiredMinPercentBps: reqMinPctBps,
      requiredMinAmountPaise: reqMinAmtPaise,
      currency,
      locale: profile.currencyFormat,
      mappedInstallments: mappedInputs,
    });

    const effectiveExpectedPaise =
      expectedPaise > 0 ? expectedPaise : clearance.mappedScheduledPaise;

    const initialReleaseState: MilestoneReleaseState =
      clearance.cleared && project.status === 'Active' ? 'READY' : 'BLOCKED';
    const initialStatus: MilestoneStatus =
      initialReleaseState === 'READY'
        ? 'READY_FOR_RELEASE'
        : input.clearanceRule === 'NO_PAYMENT_REQUIRED'
          ? 'NOT_STARTED'
          : 'PAYMENT_PENDING';

    const milestoneReference = await generateNextMilestoneRefTx(
      tx,
      context.workspaceId
    );

    const created = await tx.projectMilestone.create({
      data: {
        workspaceId: context.workspaceId,
        milestoneReference,
        name: input.name.trim(),
        description: input.description ?? '',
        projectId: project.id,
        paymentScheduleId: verifiedScheduleId,
        clientId: scheduleClientId,
        sequenceNumber: input.sequenceNumber,
        plannedStartDate: input.plannedStartDate ?? null,
        plannedCompletionDate: input.plannedCompletionDate ?? null,
        expectedAmount: new Prisma.Decimal(
          paiseToDecimalString(effectiveExpectedPaise)
        ),
        expectedPercentage: input.expectedPercentage
          ? new Prisma.Decimal(input.expectedPercentage)
          : null,
        clearanceRule: input.clearanceRule,
        requiredMinPercent: input.requiredMinPercent
          ? new Prisma.Decimal(input.requiredMinPercent)
          : null,
        requiredMinAmount: reqMinAmtPaise
          ? new Prisma.Decimal(paiseToDecimalString(reqMinAmtPaise))
          : null,
        currency,
        status: initialStatus,
        releaseState: initialReleaseState,
        completionNotes: input.completionNotes ?? '',
        evidenceSummary: input.evidenceSummary ?? '',
        createdById: actor.id,
      },
    });

    if (uniqueInstIds.length > 0) {
      await tx.milestoneInstallmentMap.createMany({
        data: uniqueInstIds.map((instId) => ({
          workspaceId: context.workspaceId,
          milestoneId: created.id,
          paymentInstallmentId: instId,
          createdById: actor.id,
        })),
      });
    }

    await tx.milestoneReleaseHistory.create({
      data: {
        workspaceId: context.workspaceId,
        milestoneId: created.id,
        projectId: project.id,
        actionType: initialReleaseState === 'READY' ? 'READY' : 'CREATED',
        previousReleaseState: 'BLOCKED',
        newReleaseState: initialReleaseState,
        previousMilestoneStatus: 'NOT_STARTED',
        newMilestoneStatus: initialStatus,
        reason: 'Milestone created and evaluated against payment conditions.',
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

    return created.id;
  });

  await recordAuditLog({
    actor,
    action: 'finance.milestone.created',
    targetType: 'PROJECT_MILESTONE',
    targetId: createdId,
    targetLabel: `${input.name} (#${input.sequenceNumber})`,
    metadata: {
      workspaceId: context.workspaceId,
      projectId: input.projectId,
      clearanceRule: input.clearanceRule,
      mappedInstallmentsCount: uniqueInstIds.length,
    },
  });

  return getMilestoneDetail(context, profile, createdId);
}

export async function updateProjectMilestone(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: UpdateMilestoneInput
): Promise<ProjectMilestoneDetailDTO> {
  if (!context.capabilities.includes('finance.milestones.update')) {
    throw new AuthError(
      'Forbidden: You do not have permission to update milestones.',
      403
    );
  }

  const expectedPaise = parseDecimalToPaise(input.expectedAmount);
  const reqMinAmtPaise = input.requiredMinAmount
    ? parseDecimalToPaise(input.requiredMinAmount)
    : null;
  const reqMinPctBps = input.requiredMinPercent
    ? parsePercentToBps(input.requiredMinPercent)
    : null;
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.projectMilestone.findFirst({
      where: {
        id: input.milestoneId,
        workspaceId: context.workspaceId,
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

    if (!existing) {
      throw new AuthError('Milestone not found in this workspace.', 404);
    }
    if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
      throw new AuthError(
        `Cannot edit a ${existing.status.toLowerCase()} milestone.`,
        400
      );
    }

    const mappedInputs = existing.installmentMappings.map(
      (m) =>
        buildMappedInstallmentDTO(
          m.id,
          m.paymentInstallment,
          profile.currencyFormat,
          todayDate
        ).calcInput
    );

    const clearance = evaluateMilestoneClearance({
      projectStatus: existing.project.status,
      milestoneStatus: existing.status as MilestoneStatus,
      releaseState: existing.releaseState as MilestoneReleaseState,
      clearanceRule: input.clearanceRule,
      requiredMinPercentBps: reqMinPctBps,
      requiredMinAmountPaise: reqMinAmtPaise,
      currency: existing.currency,
      locale: profile.currencyFormat,
      mappedInstallments: mappedInputs,
    });

    let nextReleaseState = existing.releaseState as MilestoneReleaseState;
    let nextStatus = existing.status as MilestoneStatus;

    if (
      nextReleaseState !== 'RELEASED' &&
      nextReleaseState !== 'OVERRIDDEN' &&
      existing.status !== 'ON_HOLD'
    ) {
      if (clearance.cleared && existing.project.status === 'Active') {
        nextReleaseState = 'READY';
        nextStatus = 'READY_FOR_RELEASE';
      } else {
        nextReleaseState = 'BLOCKED';
        nextStatus = 'PAYMENT_PENDING';
      }
    }

    await tx.projectMilestone.update({
      where: { id: existing.id },
      data: {
        name: input.name.trim(),
        description: input.description ?? '',
        plannedStartDate: input.plannedStartDate ?? null,
        plannedCompletionDate: input.plannedCompletionDate ?? null,
        clearanceRule: input.clearanceRule,
        expectedAmount: new Prisma.Decimal(paiseToDecimalString(expectedPaise)),
        requiredMinPercent: input.requiredMinPercent
          ? new Prisma.Decimal(input.requiredMinPercent)
          : null,
        requiredMinAmount: reqMinAmtPaise
          ? new Prisma.Decimal(paiseToDecimalString(reqMinAmtPaise))
          : null,
        workCompleted: input.workCompleted ?? existing.workCompleted,
        completionNotes: input.completionNotes ?? existing.completionNotes,
        evidenceSummary: input.evidenceSummary ?? existing.evidenceSummary,
        status: nextStatus,
        releaseState: nextReleaseState,
        updatedById: actor.id,
      },
    });

    if (
      nextReleaseState !== existing.releaseState ||
      nextStatus !== existing.status
    ) {
      await tx.milestoneReleaseHistory.create({
        data: {
          workspaceId: context.workspaceId,
          milestoneId: existing.id,
          projectId: existing.projectId,
          actionType: 'STATUS_CHANGED',
          previousReleaseState: existing.releaseState,
          newReleaseState: nextReleaseState,
          previousMilestoneStatus: existing.status,
          newMilestoneStatus: nextStatus,
          reason: 'Milestone configuration updated and re-evaluated.',
          paymentSnapshotJson: JSON.stringify({
            cleared: clearance.cleared,
            clearancePercent: clearance.clearancePercent,
          }),
          actorId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
        },
      });
    }
  });

  await recordAuditLog({
    actor,
    action: 'finance.milestone.updated',
    targetType: 'PROJECT_MILESTONE',
    targetId: input.milestoneId,
    targetLabel: input.name,
    metadata: {
      workspaceId: context.workspaceId,
      clearanceRule: input.clearanceRule,
    },
  });

  return getMilestoneDetail(context, profile, input.milestoneId);
}

/**
 * Project-side read-only visibility loader.
 * Enforces project RBAC (`canAccessProject`), and strips Finance-only payment
 * clearance percentages/blocking reasons unless the actor holds Finance view access.
 */
export async function loadProjectSideMilestones(
  user: AuthUser,
  projectId: string,
  workspaceId = DEFAULT_FINANCE_WORKSPACE_ID
): Promise<ProjectSideMilestonesResponseDTO> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { members: { select: { userId: true } } },
  });

  if (!project) {
    throw new AuthError('Project not found.', 404);
  }

  const allowedProject = canAccessProject(user, {
    id: project.id,
    ownerId: project.ownerId,
    departmentId: project.departmentId,
    memberIds: project.members.map((m) => m.userId),
  });

  if (!allowedProject) {
    throw new AuthError(
      'Forbidden: You are not authorized to view this project.',
      403
    );
  }

  const [accessRow, profile, rows] = await Promise.all([
    prisma.financeModuleAccess.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: user.id } },
      select: { financeRole: true, isActive: true },
    }),
    getOrInitializeFinanceProfile(workspaceId),
    prisma.projectMilestone.findMany({
      where: { workspaceId, projectId },
      include: {
        project: { select: { code: true, name: true, status: true } },
        paymentSchedule: { select: { scheduleReference: true } },
        client: { select: { name: true } },
        releasedBy: { select: { name: true } },
        createdBy: { select: { name: true } },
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
      orderBy: { sequenceNumber: 'asc' },
    }),
  ]);

  const financeDecision = resolveFinanceAuthorizationForUser(user, accessRow);
  const hasFinanceAccess =
    financeDecision.authorized &&
    financeDecision.capabilities.includes('finance.milestones.view');

  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const items: ProjectSideMilestoneItemDTO[] = rows.map((row) => {
    const serialized = serializeMilestoneRow(row, profile, todayDate).summary;
    const base: ProjectSideMilestoneItemDTO = {
      id: serialized.id,
      milestoneReference: serialized.milestoneReference,
      sequenceNumber: serialized.sequenceNumber,
      name: serialized.name,
      status: serialized.status,
      releaseState: serialized.releaseState,
      workCompleted: serialized.workCompleted,
      plannedStartDate: serialized.plannedStartDate,
      plannedCompletionDate: serialized.plannedCompletionDate,
    };

    if (hasFinanceAccess) {
      base.financeSummary = {
        clearancePercent: serialized.clearance.clearancePercent,
        clearanceRule: serialized.clearanceRule,
        paymentCleared: serialized.clearance.cleared,
        blockingReasons: serialized.clearance.blockingReasons,
      };
    }

    return base;
  });

  return {
    hasFinanceAccess,
    items,
  };
}
