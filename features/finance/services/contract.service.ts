import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { getDriveStorageStatus } from '@/features/drive-management/lib/storage';
import type {
  CreateContractInput,
  ListContractsQueryInput,
  UpdateContractInput,
} from '../schemas/contract.schema';
import type {
  GenerateContractPdfInput,
  SaveContractTemplateInput,
} from '../schemas/contract-template.schema';
import type {
  ContractHistoryActionType,
  ContractStatus,
  ContractType,
  ContractsListResponseDTO,
  FinanceAccessContextDTO,
  FinanceContractDetailDTO,
  FinanceContractSummaryDTO,
  FinanceContractTemplateDTO,
  FinanceProfileDTO,
  MilestoneReleaseState,
  MilestoneStatus,
  PaymentScheduleStatus,
} from '../types';
import {
  formatCurrencyPaise,
  paiseToDecimalString,
  parseDecimalToPaise,
} from './payment-calculation.service';
import {
  buildContractPdfBytes,
  persistContractPdfToPrivateDrive,
  STARTER_CONTRACT_TEMPLATE_TEXT,
  substituteContractPlaceholders,
} from './contract-document.service';

export function evaluateContractScheduleConsistency(params: {
  contractValuePaise: number;
  contractCurrency: string;
  scheduleTotalPaise: number | null;
  scheduleCurrency: string | null;
  contractCurrencyFormat: 'en-IN' | 'en-US';
}): {
  hasScheduleMismatch: boolean;
  mismatchDetail: string | null;
} {
  if (params.scheduleTotalPaise === null || !params.scheduleCurrency) {
    return { hasScheduleMismatch: false, mismatchDetail: null };
  }

  if (params.contractCurrency !== params.scheduleCurrency) {
    return {
      hasScheduleMismatch: true,
      mismatchDetail: `Currency mismatch: Contract is ${params.contractCurrency} while linked payment schedule is ${params.scheduleCurrency}.`,
    };
  }

  const diffPaise = params.contractValuePaise - params.scheduleTotalPaise;
  if (diffPaise !== 0) {
    const absDisplay = formatCurrencyPaise(
      Math.abs(diffPaise),
      params.contractCurrency,
      params.contractCurrencyFormat
    );
    return {
      hasScheduleMismatch: true,
      mismatchDetail:
        diffPaise > 0
          ? `Contract value exceeds scheduled deal total by ${absDisplay}. Review payment schedule before activation.`
          : `Scheduled deal total exceeds contract value by ${absDisplay}. Review before activation.`,
    };
  }

  return { hasScheduleMismatch: false, mismatchDetail: null };
}

async function generateNextContractRefTx(workspaceId: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `CON-${year}-`;
  const latest = await prisma.financeContract.findFirst({
    where: { workspaceId, contractReference: { startsWith: prefix } },
    orderBy: { contractReference: 'desc' },
    select: { contractReference: true },
  });
  let nextNum = 1;
  if (latest?.contractReference) {
    const parsed = Number.parseInt(
      latest.contractReference.slice(prefix.length),
      10
    );
    if (Number.isFinite(parsed) && parsed >= 1) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

function serializeContractSummary(
  row: {
    id: string;
    workspaceId: string;
    contractReference: string;
    title: string;
    contractType: string;
    clientId: string;
    client: { name: string; code: string };
    projectId: string | null;
    project: { code: string; name: string } | null;
    paymentScheduleId: string | null;
    paymentSchedule: {
      scheduleReference: string;
      status: string;
      totalAmount: Prisma.Decimal;
      currency: string;
    } | null;
    templateId: string | null;
    template: { name: string } | null;
    contractValue: Prisma.Decimal;
    currency: string;
    effectiveDate: string | null;
    expiryDate: string | null;
    description: string;
    status: string;
    currentVersionNumber: number;
    driveDocumentId: string | null;
    mismatchResolved: boolean;
    mismatchResolutionNotes: string;
    createdById: string;
    createdBy: { name: string };
    approvedBy: { name: string } | null;
    approvedAt: Date | null;
    rejectionReason: string;
    terminationReason: string;
    createdAt: Date;
    updatedAt: Date;
  },
  profile: FinanceProfileDTO,
  viewerUserId: string,
  canApproveCapability: boolean
): FinanceContractSummaryDTO {
  const contractValuePaise = parseDecimalToPaise(row.contractValue.toString());
  const scheduledDealValuePaise = row.paymentSchedule
    ? parseDecimalToPaise(row.paymentSchedule.totalAmount.toString())
    : null;

  const consistency = evaluateContractScheduleConsistency({
    contractValuePaise,
    contractCurrency: row.currency,
    scheduleTotalPaise: scheduledDealValuePaise,
    scheduleCurrency: row.paymentSchedule?.currency ?? null,
    contractCurrencyFormat: profile.currencyFormat,
  });

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    contractReference: row.contractReference,
    title: row.title,
    contractType: row.contractType as ContractType,
    clientId: row.clientId,
    clientName: row.client.name,
    clientCode: row.client.code,
    projectId: row.projectId,
    projectCode: row.project?.code ?? null,
    projectName: row.project?.name ?? null,
    paymentScheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule?.scheduleReference ?? null,
    scheduleStatus:
      (row.paymentSchedule?.status as PaymentScheduleStatus | undefined) ?? null,
    scheduledDealValueDisplay:
      scheduledDealValuePaise !== null && row.paymentSchedule
        ? formatCurrencyPaise(
            scheduledDealValuePaise,
            row.paymentSchedule.currency,
            profile.currencyFormat
          )
        : null,
    scheduledDealValuePaise,
    hasScheduleMismatch: consistency.hasScheduleMismatch,
    mismatchDetail: consistency.mismatchDetail,
    mismatchResolved: row.mismatchResolved,
    mismatchResolutionNotes: row.mismatchResolutionNotes,
    templateId: row.templateId,
    templateName: row.template?.name ?? null,
    contractValue: paiseToDecimalString(contractValuePaise),
    contractValuePaise,
    contractValueDisplay: formatCurrencyPaise(
      contractValuePaise,
      row.currency,
      profile.currencyFormat
    ),
    currency: row.currency,
    effectiveDate: row.effectiveDate,
    expiryDate: row.expiryDate,
    description: row.description,
    status: row.status as ContractStatus,
    currentVersionNumber: row.currentVersionNumber,
    driveDocumentId: row.driveDocumentId,
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    canCurrentUserApprove:
      canApproveCapability &&
      row.status === 'PENDING_REVIEW' &&
      row.createdById !== viewerUserId,
    approvedByName: row.approvedBy?.name ?? null,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    rejectionReason: row.rejectionReason,
    terminationReason: row.terminationReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listContractsForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListContractsQueryInput
): Promise<ContractsListResponseDTO> {
  if (!context.capabilities.includes('finance.contracts.view')) {
    throw new AuthError(
      'Forbidden: You do not have permission to view contracts.',
      403
    );
  }

  const [contractRows, templateRows, clientRows, projectRows, scheduleRows] =
    await Promise.all([
      prisma.financeContract.findMany({
        where: {
          workspaceId: context.workspaceId,
          ...(query.status !== 'ALL' ? { status: query.status } : {}),
          ...(query.clientId !== 'ALL' ? { clientId: query.clientId } : {}),
        },
        include: {
          client: { select: { name: true, code: true } },
          project: { select: { code: true, name: true } },
          paymentSchedule: {
            select: {
              scheduleReference: true,
              status: true,
              totalAmount: true,
              currency: true,
            },
          },
          template: { select: { name: true } },
          createdBy: { select: { name: true } },
          approvedBy: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.financeContractTemplate.findMany({
        where: { workspaceId: context.workspaceId, isActive: true },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.driveClient.findMany({
        where: { workspaceId: context.workspaceId, status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          code: true,
          contactPerson: true,
          industry: true,
          status: true,
        },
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
    ]);

  const canApprove = context.capabilities.includes('finance.contracts.approve');
  let items = contractRows.map((row) =>
    serializeContractSummary(row, profile, context.userId, canApprove)
  );

  const allSerialized = items;
  const q = query.search.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (c) =>
        c.contractReference.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q) ||
        (c.projectName ?? '').toLowerCase().includes(q) ||
        (c.scheduleReference ?? '').toLowerCase().includes(q)
    );
  }

  const totalCount = items.length;
  const start = (query.page - 1) * query.pageSize;

  const activeValuePaise = allSerialized
    .filter((c) => c.status === 'ACTIVE')
    .reduce((s, c) => s + c.contractValuePaise, 0);

  return {
    context,
    profile,
    storageStatus: getDriveStorageStatus(),
    items: items.slice(start, start + query.pageSize),
    templates: templateRows.map((t) => ({
      id: t.id,
      workspaceId: t.workspaceId,
      name: t.name,
      contractType: t.contractType as ContractType,
      description: t.description,
      bodyTemplate: t.bodyTemplate,
      isActive: t.isActive,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    clients: clientRows,
    projects: projectRows,
    schedules: scheduleRows.map((s) => {
      const paise = parseDecimalToPaise(s.totalAmount.toString());
      return {
        id: s.id,
        scheduleReference: s.scheduleReference,
        clientId: s.clientId,
        clientName: s.client.name,
        projectId: s.projectId,
        totalAmountPaise: paise,
        totalAmountDisplay: formatCurrencyPaise(
          paise,
          s.currency,
          profile.currencyFormat
        ),
        currency: s.currency,
        status: s.status,
      };
    }),
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      draftCount: allSerialized.filter((c) => c.status === 'DRAFT').length,
      pendingReviewCount: allSerialized.filter(
        (c) => c.status === 'PENDING_REVIEW'
      ).length,
      activeCount: allSerialized.filter((c) => c.status === 'ACTIVE').length,
      activeValueDisplay: formatCurrencyPaise(
        activeValuePaise,
        profile.defaultCurrency || 'INR',
        profile.currencyFormat
      ),
      mismatchCount: allSerialized.filter(
        (c) => c.hasScheduleMismatch && !c.mismatchResolved
      ).length,
    },
  };
}

export async function getContractDetail(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  contractId: string
): Promise<FinanceContractDetailDTO> {
  if (!context.capabilities.includes('finance.contracts.view')) {
    throw new AuthError(
      'Forbidden: You do not have permission to view contracts.',
      403
    );
  }

  const row = await prisma.financeContract.findFirst({
    where: { id: contractId, workspaceId: context.workspaceId },
    include: {
      client: { select: { name: true, code: true } },
      project: { select: { code: true, name: true } },
      paymentSchedule: {
        select: {
          scheduleReference: true,
          status: true,
          totalAmount: true,
          currency: true,
          milestones: {
            orderBy: { sequenceNumber: 'asc' },
            select: {
              id: true,
              milestoneReference: true,
              name: true,
              status: true,
              releaseState: true,
            },
          },
        },
      },
      template: { select: { name: true } },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      versions: {
        orderBy: { versionNumber: 'desc' },
        include: {
          createdBy: { select: { name: true } },
          approvedBy: { select: { name: true } },
        },
      },
      history: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!row) {
    throw new AuthError('Contract not found in this workspace.', 404);
  }

  const base = serializeContractSummary(
    row,
    profile,
    context.userId,
    context.capabilities.includes('finance.contracts.approve')
  );

  let linkedMilestones =
    row.paymentSchedule?.milestones.map((m) => ({
      id: m.id,
      milestoneReference: m.milestoneReference,
      name: m.name,
      status: m.status as MilestoneStatus,
      releaseState: m.releaseState as MilestoneReleaseState,
    })) ?? [];

  if (linkedMilestones.length === 0 && row.projectId) {
    const projMilestones = await prisma.projectMilestone.findMany({
      where: { workspaceId: context.workspaceId, projectId: row.projectId },
      orderBy: { sequenceNumber: 'asc' },
      select: {
        id: true,
        milestoneReference: true,
        name: true,
        status: true,
        releaseState: true,
      },
    });
    linkedMilestones = projMilestones.map((m) => ({
      id: m.id,
      milestoneReference: m.milestoneReference,
      name: m.name,
      status: m.status as MilestoneStatus,
      releaseState: m.releaseState as MilestoneReleaseState,
    }));
  }

  return {
    ...base,
    termsText: row.termsText,
    versions: row.versions.map((v) => {
      const paise = parseDecimalToPaise(v.contractValueSnapshot.toString());
      return {
        id: v.id,
        versionNumber: v.versionNumber,
        titleSnapshot: v.titleSnapshot,
        contractValue: paiseToDecimalString(paise),
        contractValueDisplay: formatCurrencyPaise(
          paise,
          v.currency,
          profile.currencyFormat
        ),
        currency: v.currency,
        termsSnapshot: v.termsSnapshot,
        isApprovedSnapshot: v.isApprovedSnapshot,
        storageProvider: v.storageProvider,
        checksumSha256: v.checksumSha256,
        sizeBytes: v.sizeBytes,
        driveDocumentId: v.driveDocumentId,
        changeSummary: v.changeSummary,
        createdByName: v.createdBy.name,
        approvedByName: v.approvedBy?.name ?? null,
        createdAt: v.createdAt.toISOString(),
      };
    }),
    history: row.history.map((h) => ({
      id: h.id,
      actionType: h.actionType as ContractHistoryActionType,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      reason: h.reason,
      actorName: h.actorName,
      actorEmail: h.actorEmail,
      createdAt: h.createdAt.toISOString(),
    })),
    linkedMilestones,
  };
}

export async function createContractDraft(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CreateContractInput
): Promise<FinanceContractSummaryDTO> {
  if (!context.capabilities.includes('finance.contracts.create')) {
    throw new AuthError(
      'Forbidden: You do not have permission to create contracts.',
      403
    );
  }

  const client = await prisma.driveClient.findFirst({
    where: { id: input.clientId, workspaceId: context.workspaceId },
    select: { id: true, name: true },
  });
  if (!client) {
    throw new AuthError('Selected client was not found in this workspace.', 404);
  }

  let projectName = '';
  if (input.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: input.projectId },
      select: { id: true, name: true },
    });
    if (!project) {
      throw new AuthError('Selected project does not exist.', 404);
    }
    projectName = project.name;
  }

  let scheduleReference = '';
  if (input.paymentScheduleId) {
    const sched = await prisma.paymentSchedule.findFirst({
      where: {
        id: input.paymentScheduleId,
        workspaceId: context.workspaceId,
        clientId: client.id,
      },
      select: { id: true, scheduleReference: true },
    });
    if (!sched) {
      throw new AuthError(
        'Selected payment schedule was not found or belongs to another client.',
        400
      );
    }
    scheduleReference = sched.scheduleReference;
  }

  let templateBody = STARTER_CONTRACT_TEMPLATE_TEXT;
  let verifiedTemplateId: string | null = null;
  if (input.templateId) {
    const tpl = await prisma.financeContractTemplate.findFirst({
      where: { id: input.templateId, workspaceId: context.workspaceId },
    });
    if (!tpl) {
      throw new AuthError('Selected contract template not found.', 404);
    }
    verifiedTemplateId = tpl.id;
    templateBody = tpl.bodyTemplate;
  }

  const contractReference = await generateNextContractRefTx(context.workspaceId);
  const valuePaise = parseDecimalToPaise(input.contractValue);
  const valueStr = paiseToDecimalString(valuePaise);
  const valueDisplay = formatCurrencyPaise(
    valuePaise,
    input.currency,
    profile.currencyFormat
  );

  const resolvedTermsText = input.termsText.trim()
    ? input.termsText.trim()
    : substituteContractPlaceholders(templateBody, {
        clientName: client.name,
        companyName: profile.legalBusinessName || 'ArthoVista Workspace',
        projectName,
        contractReference,
        contractValue: valueDisplay,
        effectiveDate: input.effectiveDate ?? '',
        expiryDate: input.expiryDate ?? '',
        scheduleReference,
        paymentTerms: profile.defaultPaymentTerms || 'Net 15 Days',
      });

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.financeContract.create({
      data: {
        workspaceId: context.workspaceId,
        contractReference,
        title: input.title,
        contractType: input.contractType,
        clientId: client.id,
        projectId: input.projectId || null,
        paymentScheduleId: input.paymentScheduleId || null,
        templateId: verifiedTemplateId,
        contractValue: new Prisma.Decimal(valueStr),
        currency: input.currency,
        effectiveDate: input.effectiveDate || null,
        expiryDate: input.expiryDate || null,
        description: input.description,
        termsText: resolvedTermsText,
        status: 'DRAFT',
        currentVersionNumber: 1,
        createdById: actor.id,
      },
      include: {
        client: { select: { name: true, code: true } },
        project: { select: { code: true, name: true } },
        paymentSchedule: {
          select: {
            scheduleReference: true,
            status: true,
            totalAmount: true,
            currency: true,
          },
        },
        template: { select: { name: true } },
        createdBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
      },
    });

    await tx.financeContractVersion.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: row.id,
        versionNumber: 1,
        titleSnapshot: row.title,
        contractValueSnapshot: row.contractValue,
        currency: row.currency,
        termsSnapshot: resolvedTermsText,
        isApprovedSnapshot: false,
        changeSummary: 'Initial draft created',
        createdById: actor.id,
      },
    });

    await tx.financeContractHistory.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: row.id,
        actionType: 'CREATED',
        previousStatus: 'NONE',
        newStatus: 'DRAFT',
        reason: 'Draft contract initialized',
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });

    return row;
  });

  await recordAuditLog({
    actor,
    action: 'FINANCE_CONTRACT_CREATED',
    targetType: 'FINANCE_CONTRACT',
    targetId: created.id,
    targetLabel: `${created.contractReference} — ${created.title}`,
    metadata: {
      workspaceId: context.workspaceId,
      clientId: created.clientId,
      contractValue: valueStr,
      currency: created.currency,
    },
  });

  return serializeContractSummary(
    created,
    profile,
    actor.id,
    context.capabilities.includes('finance.contracts.approve')
  );
}

export async function updateContractDraft(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: UpdateContractInput
): Promise<FinanceContractSummaryDTO> {
  if (!context.capabilities.includes('finance.contracts.update')) {
    throw new AuthError(
      'Forbidden: You do not have permission to edit contracts.',
      403
    );
  }

  const existing = await prisma.financeContract.findFirst({
    where: { id: input.contractId, workspaceId: context.workspaceId },
    include: { client: { select: { name: true } } },
  });
  if (!existing) {
    throw new AuthError('Contract not found in this workspace.', 404);
  }
  if (
    existing.status === 'TERMINATED' ||
    existing.status === 'ARCHIVED' ||
    existing.status === 'EXPIRED'
  ) {
    throw new AuthError(
      `Cannot edit a contract in ${existing.status} state.`,
      400
    );
  }

  if (input.paymentScheduleId) {
    const sched = await prisma.paymentSchedule.findFirst({
      where: {
        id: input.paymentScheduleId,
        workspaceId: context.workspaceId,
        clientId: existing.clientId,
      },
      select: { id: true },
    });
    if (!sched) {
      throw new AuthError(
        'Selected payment schedule does not belong to this client/workspace.',
        400
      );
    }
  }

  const valuePaise = parseDecimalToPaise(input.contractValue);
  const valueStr = paiseToDecimalString(valuePaise);
  const nextVersion = existing.currentVersionNumber + 1;
  // Significant edits on an APPROVED/ACTIVE contract reset mismatch resolution if terms change; never alter verified payments!
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.financeContract.update({
      where: { id: existing.id },
      data: {
        title: input.title,
        contractType: input.contractType,
        projectId: input.projectId || null,
        paymentScheduleId: input.paymentScheduleId || null,
        contractValue: new Prisma.Decimal(valueStr),
        currency: input.currency,
        effectiveDate: input.effectiveDate || null,
        expiryDate: input.expiryDate || null,
        description: input.description,
        termsText: input.termsText.trim() || existing.termsText,
        currentVersionNumber: nextVersion,
        mismatchResolved: false,
      },
      include: {
        client: { select: { name: true, code: true } },
        project: { select: { code: true, name: true } },
        paymentSchedule: {
          select: {
            scheduleReference: true,
            status: true,
            totalAmount: true,
            currency: true,
          },
        },
        template: { select: { name: true } },
        createdBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
      },
    });

    await tx.financeContractVersion.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: row.id,
        versionNumber: nextVersion,
        titleSnapshot: row.title,
        contractValueSnapshot: row.contractValue,
        currency: row.currency,
        termsSnapshot: row.termsText,
        isApprovedSnapshot: row.status === 'APPROVED' || row.status === 'ACTIVE',
        changeSummary: input.changeSummary,
        createdById: actor.id,
      },
    });

    await tx.financeContractHistory.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: row.id,
        actionType:
          input.paymentScheduleId !== existing.paymentScheduleId
            ? 'SCHEDULE_LINKED'
            : 'UPDATED',
        previousStatus: existing.status,
        newStatus: row.status,
        reason: input.changeSummary,
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });

    return row;
  });

  await recordAuditLog({
    actor,
    action: 'FINANCE_CONTRACT_UPDATED',
    targetType: 'FINANCE_CONTRACT',
    targetId: updated.id,
    targetLabel: `${updated.contractReference} (v${nextVersion})`,
    metadata: {
      workspaceId: context.workspaceId,
      versionNumber: nextVersion,
      changeSummary: input.changeSummary,
    },
  });

  return serializeContractSummary(
    updated,
    profile,
    actor.id,
    context.capabilities.includes('finance.contracts.approve')
  );
}

export async function saveContractTemplate(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  input: SaveContractTemplateInput
): Promise<FinanceContractTemplateDTO> {
  if (!context.capabilities.includes('finance.contracts.create')) {
    throw new AuthError(
      'Forbidden: You do not have permission to manage contract templates.',
      403
    );
  }

  let saved;
  if (input.templateId) {
    const existing = await prisma.financeContractTemplate.findFirst({
      where: { id: input.templateId, workspaceId: context.workspaceId },
    });
    if (!existing) {
      throw new AuthError('Contract template not found in this workspace.', 404);
    }
    saved = await prisma.financeContractTemplate.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        contractType: input.contractType,
        description: input.description,
        bodyTemplate: input.bodyTemplate,
        isActive: input.isActive,
      },
    });
  } else {
    saved = await prisma.financeContractTemplate.create({
      data: {
        workspaceId: context.workspaceId,
        name: input.name,
        contractType: input.contractType,
        description: input.description,
        bodyTemplate: input.bodyTemplate,
        isActive: input.isActive,
        createdById: actor.id,
      },
    });
  }

  await recordAuditLog({
    actor,
    action: input.templateId
      ? 'FINANCE_CONTRACT_TEMPLATE_UPDATED'
      : 'FINANCE_CONTRACT_TEMPLATE_CREATED',
    targetType: 'FINANCE_CONTRACT_TEMPLATE',
    targetId: saved.id,
    targetLabel: saved.name,
    metadata: { workspaceId: context.workspaceId, contractType: saved.contractType },
  });

  return {
    id: saved.id,
    workspaceId: saved.workspaceId,
    name: saved.name,
    contractType: saved.contractType as ContractType,
    description: saved.description,
    bodyTemplate: saved.bodyTemplate,
    isActive: saved.isActive,
    createdAt: saved.createdAt.toISOString(),
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function generateContractPdfVersion(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: GenerateContractPdfInput,
  env?: Record<string, string | undefined>
): Promise<{
  versionNumber: number;
  persistedToDrive: boolean;
  driveDocumentId: string | null;
  notice: string;
}> {
  if (
    !context.capabilities.includes('finance.contracts.update') &&
    !context.capabilities.includes('finance.contracts.create')
  ) {
    throw new AuthError(
      'Forbidden: You do not have permission to generate contract document versions.',
      403
    );
  }

  const contract = await prisma.financeContract.findFirst({
    where: { id: input.contractId, workspaceId: context.workspaceId },
    include: {
      client: { select: { id: true, name: true } },
      project: { select: { name: true } },
    },
  });
  if (!contract) {
    throw new AuthError('Contract not found in this workspace.', 404);
  }

  const nextVersion = contract.currentVersionNumber + 1;
  const valuePaise = parseDecimalToPaise(contract.contractValue.toString());

  const pdfBytes = buildContractPdfBytes({
    contractReference: contract.contractReference,
    title: contract.title,
    status: contract.status,
    clientName: contract.client.name,
    companyName: profile.legalBusinessName || 'ArthoVista Workspace',
    projectName: contract.project?.name ?? '',
    contractValuePaise: valuePaise,
    currency: contract.currency,
    effectiveDate: contract.effectiveDate,
    expiryDate: contract.expiryDate,
    versionNumber: nextVersion,
    termsText: contract.termsText,
  });

  const persisted = await persistContractPdfToPrivateDrive({
    workspaceId: context.workspaceId,
    clientId: contract.clientId,
    contractReference: contract.contractReference,
    title: contract.title,
    versionNumber: nextVersion,
    pdfBytes,
    existingDriveDocumentId: contract.driveDocumentId,
    actorId: actor.id,
    actorName: actor.name,
    env,
  });

  await prisma.$transaction(async (tx) => {
    await tx.financeContract.update({
      where: { id: contract.id },
      data: {
        currentVersionNumber: nextVersion,
        ...(persisted.driveDocumentId
          ? { driveDocumentId: persisted.driveDocumentId }
          : {}),
      },
    });

    await tx.financeContractVersion.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: contract.id,
        versionNumber: nextVersion,
        titleSnapshot: contract.title,
        contractValueSnapshot: contract.contractValue,
        currency: contract.currency,
        termsSnapshot: contract.termsText,
        isApprovedSnapshot:
          contract.status === 'APPROVED' || contract.status === 'ACTIVE',
        storageProvider: persisted.storageProvider,
        storageKey: persisted.storageKey,
        checksumSha256: persisted.checksumSha256,
        sizeBytes: persisted.sizeBytes,
        driveDocumentId: persisted.driveDocumentId,
        driveDocumentVersionId: persisted.driveDocumentVersionId,
        changeSummary: input.changeSummary,
        createdById: actor.id,
      },
    });

    await tx.financeContractHistory.create({
      data: {
        workspaceId: context.workspaceId,
        contractId: contract.id,
        actionType: 'PDF_GENERATED',
        previousStatus: contract.status,
        newStatus: contract.status,
        reason: `${input.changeSummary} (${persisted.persistedToDrive ? 'Stored in Private Drive' : 'Generated on-demand only'})`,
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
      },
    });
  });

  await recordAuditLog({
    actor,
    action: 'FINANCE_CONTRACT_PDF_GENERATED',
    targetType: 'FINANCE_CONTRACT',
    targetId: contract.id,
    targetLabel: `${contract.contractReference}-v${nextVersion}.pdf`,
    metadata: {
      workspaceId: context.workspaceId,
      versionNumber: nextVersion,
      persistedToDrive: persisted.persistedToDrive,
      storageProvider: persisted.storageProvider,
      checksumSha256: persisted.checksumSha256,
    },
  });

  return {
    versionNumber: nextVersion,
    persistedToDrive: persisted.persistedToDrive,
    driveDocumentId: persisted.driveDocumentId,
    notice: persisted.notice,
  };
}
