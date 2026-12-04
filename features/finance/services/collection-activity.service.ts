import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  AddCollectionFollowUpNoteInput,
  ListCollectionActivityQueryInput,
} from '../schemas/collection.schema';
import type {
  CollectionActivityResponseDTO,
  CollectionActivityType,
  FinanceAccessContextDTO,
  FinanceCollectionActivityDTO,
  FinanceProfileDTO,
} from '../types';
import type { PrismaTxClient } from './installment.service';

export async function recordCollectionActivityTx(
  tx: PrismaTxClient,
  input: {
    workspaceId: string;
    clientId: string;
    paymentScheduleId?: string | null;
    paymentInstallmentId?: string | null;
    reminderJobId?: string | null;
    activityType: CollectionActivityType;
    channel?: string | null;
    summary: string;
    notes?: string;
    metadata?: Record<string, unknown>;
    assignedEmployeeId?: string | null;
    actorId?: string | null;
    actorName: string;
  }
) {
  return tx.financeCollectionActivity.create({
    data: {
      workspaceId: input.workspaceId,
      clientId: input.clientId,
      paymentScheduleId: input.paymentScheduleId ?? null,
      paymentInstallmentId: input.paymentInstallmentId ?? null,
      reminderJobId: input.reminderJobId ?? null,
      activityType: input.activityType,
      channel: input.channel ?? null,
      summary: input.summary.slice(0, 300),
      notes: (input.notes ?? '').slice(0, 1500),
      metadataJson: JSON.stringify(input.metadata ?? {}),
      assignedEmployeeId: input.assignedEmployeeId ?? null,
      actorId: input.actorId ?? null,
      actorName: input.actorName.slice(0, 120),
    },
  });
}

export async function listCollectionActivities(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListCollectionActivityQueryInput
): Promise<CollectionActivityResponseDTO> {
  if (!context.capabilities.includes('finance.reminders.viewActivity')) {
    throw new AuthError(
      'Forbidden: You do not have permission to view collection activity history.',
      403
    );
  }

  const [activityRows, clientRows, employeeRows] = await Promise.all([
    prisma.financeCollectionActivity.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.clientId !== 'ALL' ? { clientId: query.clientId } : {}),
        ...(query.installmentId !== 'ALL'
          ? { paymentInstallmentId: query.installmentId }
          : {}),
        ...(query.activityType !== 'ALL'
          ? { activityType: query.activityType }
          : {}),
      },
      include: {
        client: { select: { id: true, name: true } },
        paymentSchedule: { select: { id: true, scheduleReference: true } },
        paymentInstallment: { select: { id: true, installmentReference: true } },
        assignedEmployee: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 400,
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
    prisma.user.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        department: { select: { name: true } },
      },
    }),
  ]);

  let items: FinanceCollectionActivityDTO[] = activityRows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    clientId: row.clientId,
    clientName: row.client.name,
    scheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule?.scheduleReference ?? null,
    installmentId: row.paymentInstallmentId,
    installmentReference: row.paymentInstallment?.installmentReference ?? null,
    reminderJobId: row.reminderJobId,
    activityType: row.activityType as CollectionActivityType,
    channel: row.channel,
    summary: row.summary,
    notes: row.notes,
    assignedEmployeeId: row.assignedEmployeeId,
    assignedEmployeeName: row.assignedEmployee?.name ?? null,
    actorName: row.actorName,
    createdAt: row.createdAt.toISOString(),
  }));

  const q = query.search.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (item) =>
        item.clientName.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        (item.scheduleReference ?? '').toLowerCase().includes(q) ||
        (item.installmentReference ?? '').toLowerCase().includes(q) ||
        item.actorName.toLowerCase().includes(q)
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
    clients: clientRows,
    employees: employeeRows.map((emp) => ({
      id: emp.id,
      name: emp.name,
      email: emp.email,
      departmentName: emp.department.name,
    })),
  };
}

export async function addCollectionFollowUpNote(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  input: AddCollectionFollowUpNoteInput
): Promise<FinanceCollectionActivityDTO> {
  if (!context.capabilities.includes('finance.collections.addNote')) {
    throw new AuthError(
      'Forbidden: You do not have permission to add collection follow-up notes.',
      403
    );
  }

  const client = await prisma.driveClient.findFirst({
    where: { id: input.clientId, workspaceId: context.workspaceId },
    select: { id: true, name: true },
  });
  if (!client) {
    throw new AuthError('Client not found in this workspace.', 404);
  }

  let verifiedScheduleId: string | null = null;
  let scheduleReference: string | null = null;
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
        'Referenced payment schedule does not belong to this client/workspace.',
        400
      );
    }
    verifiedScheduleId = sched.id;
    scheduleReference = sched.scheduleReference;
  }

  let verifiedInstId: string | null = null;
  let installmentReference: string | null = null;
  if (input.paymentInstallmentId) {
    const inst = await prisma.paymentInstallment.findFirst({
      where: {
        id: input.paymentInstallmentId,
        workspaceId: context.workspaceId,
        clientId: client.id,
      },
      select: {
        id: true,
        installmentReference: true,
        paymentScheduleId: true,
        paymentSchedule: { select: { scheduleReference: true } },
      },
    });
    if (!inst) {
      throw new AuthError(
        'Referenced installment does not belong to this client/workspace.',
        400
      );
    }
    verifiedInstId = inst.id;
    installmentReference = inst.installmentReference;
    if (!verifiedScheduleId) {
      verifiedScheduleId = inst.paymentScheduleId;
      scheduleReference = inst.paymentSchedule.scheduleReference;
    }
  }

  const summary =
    input.activityType === 'CLIENT_RESPONSE'
      ? `Client response recorded${installmentReference ? ` for ${installmentReference}` : ''}`
      : `Manual follow-up logged${installmentReference ? ` for ${installmentReference}` : ''}`;

  const created = await prisma.$transaction((tx) =>
    recordCollectionActivityTx(tx, {
      workspaceId: context.workspaceId,
      clientId: client.id,
      paymentScheduleId: verifiedScheduleId,
      paymentInstallmentId: verifiedInstId,
      activityType: input.activityType,
      summary,
      notes: input.notes,
      actorId: actor.id,
      actorName: actor.name,
    })
  );

  await recordAuditLog({
    actor,
    action: `FINANCE_${input.activityType}`,
    targetType: 'FINANCE_COLLECTION',
    targetId: created.id,
    targetLabel: `${client.name}${installmentReference ? ` • ${installmentReference}` : ''}`,
    metadata: {
      workspaceId: context.workspaceId,
      clientId: client.id,
      installmentId: verifiedInstId,
      activityType: input.activityType,
    },
  });

  return {
    id: created.id,
    workspaceId: created.workspaceId,
    clientId: created.clientId,
    clientName: client.name,
    scheduleId: created.paymentScheduleId,
    scheduleReference,
    installmentId: created.paymentInstallmentId,
    installmentReference,
    reminderJobId: null,
    activityType: created.activityType as CollectionActivityType,
    channel: null,
    summary: created.summary,
    notes: created.notes,
    assignedEmployeeId: null,
    assignedEmployeeName: null,
    actorName: actor.name,
    createdAt: created.createdAt.toISOString(),
  };
}
