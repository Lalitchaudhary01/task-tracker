import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import type { AuthUser } from '@/lib/rbac';
import { resolveFinanceAuthorizationForUser } from '@/features/finance/lib/authorization';
import {
  decimalToPaiseSafe,
  toIsoDateInTimezone,
} from './executive-calculations.service';
import type { Phase3DatasetInput } from './revenue-collections-calculations.service';

const checkUserFinancePortalAccessCached = cache(
  async (
    userId: string,
    workspaceId: string,
    isAdmin: boolean,
    roleName: string,
    status: string
  ): Promise<boolean> => {
    if (status !== 'ACTIVE') return false;
    if (isAdmin || roleName === 'ADMIN') return true;

    const accessRecord = await prisma.financeModuleAccess.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },
      select: {
        financeRole: true,
        isActive: true,
      },
    });

    const decision = resolveFinanceAuthorizationForUser(
      { id: userId, isAdmin, roleName, status },
      accessRecord
    );
    return decision.authorized;
  }
);

export async function checkUserFinancePortalAccess(
  user: Pick<AuthUser, 'id' | 'workspaceId' | 'isAdmin' | 'roleName' | 'status'>
): Promise<boolean> {
  return checkUserFinancePortalAccessCached(
    user.id,
    user.workspaceId,
    user.isAdmin,
    user.roleName,
    user.status
  );
}

/**
 * Loads normalized, workspace-isolated Finance records for Phase 3 analytics.
 * Strictly excludes gateway API secrets, raw PaymentWebhookEvent payloads, and tokens.
 */
export async function loadPhase3FinanceDataset(
  workspaceId: string,
  timezone: string
): Promise<Phase3DatasetInput> {
  const [schedules, installments, manualPayments, gatewayTxs, refunds] =
    await Promise.all([
      prisma.paymentSchedule.findMany({
        where: { workspaceId },
        select: {
          id: true,
          scheduleReference: true,
          clientId: true,
          client: { select: { name: true, code: true } },
          projectId: true,
          project: { select: { code: true, name: true, status: true } },
          serviceName: true,
          status: true,
          totalAmount: true,
          activatedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.paymentInstallment.findMany({
        where: { workspaceId },
        select: {
          id: true,
          installmentReference: true,
          paymentScheduleId: true,
          clientId: true,
          client: { select: { name: true, code: true } },
          paymentSchedule: {
            select: {
              scheduleReference: true,
              status: true,
              projectId: true,
              project: { select: { name: true } },
            },
          },
          amount: true,
          dueDate: true,
          status: true,
          activeDispute: true,
        },
      }),
      prisma.manualPaymentRecord.findMany({
        where: { workspaceId },
        select: {
          id: true,
          paymentInstallmentId: true,
          paymentScheduleId: true,
          clientId: true,
          paymentMethod: true,
          amount: true,
          paymentDate: true,
          verificationStatus: true,
          paymentSchedule: {
            select: { status: true, projectId: true },
          },
        },
      }),
      prisma.paymentTransaction.findMany({
        where: { workspaceId },
        select: {
          id: true,
          paymentInstallmentId: true,
          paymentScheduleId: true,
          clientId: true,
          paymentMethod: true,
          amount: true,
          gatewayStatus: true,
          capturedAt: true,
          createdAt: true,
          paymentSchedule: {
            select: { status: true, projectId: true },
          },
        },
      }),
      prisma.paymentRefund.findMany({
        where: { workspaceId },
        select: {
          id: true,
          refundReference: true,
          paymentInstallmentId: true,
          paymentScheduleId: true,
          clientId: true,
          client: { select: { name: true } },
          paymentSchedule: {
            select: { scheduleReference: true, status: true, projectId: true },
          },
          amount: true,
          status: true,
          reason: true,
          createdAt: true,
          processedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

  return {
    schedules: schedules.map((s) => ({
      id: s.id,
      scheduleReference: s.scheduleReference,
      clientId: s.clientId,
      clientName: s.client.name,
      clientCode: s.client.code,
      projectId: s.projectId,
      projectCode: s.project?.code ?? null,
      projectName: s.project?.name ?? null,
      projectStatus: s.project?.status ?? null,
      serviceName: s.serviceName,
      status: s.status,
      totalAmountPaise: decimalToPaiseSafe(s.totalAmount),
      bookedIsoDate: toIsoDateInTimezone(s.activatedAt ?? s.createdAt, timezone),
    })),
    installments: installments.map((i) => ({
      id: i.id,
      installmentReference: i.installmentReference,
      paymentScheduleId: i.paymentScheduleId,
      scheduleReference: i.paymentSchedule.scheduleReference,
      scheduleStatus: i.paymentSchedule.status,
      clientId: i.clientId,
      clientName: i.client.name,
      clientCode: i.client.code,
      projectId: i.paymentSchedule.projectId,
      projectName: i.paymentSchedule.project?.name ?? null,
      amountPaise: decimalToPaiseSafe(i.amount),
      dueDate: i.dueDate,
      status: i.status,
      activeDispute: i.activeDispute,
    })),
    manualPayments: manualPayments.map((mp) => ({
      id: mp.id,
      paymentInstallmentId: mp.paymentInstallmentId,
      paymentScheduleId: mp.paymentScheduleId,
      scheduleStatus: mp.paymentSchedule.status,
      clientId: mp.clientId,
      projectId: mp.paymentSchedule.projectId,
      paymentMethod: mp.paymentMethod,
      amountPaise: decimalToPaiseSafe(mp.amount),
      paymentDate: mp.paymentDate,
      verificationStatus: mp.verificationStatus,
    })),
    gatewayTransactions: gatewayTxs.map((tx) => ({
      id: tx.id,
      paymentInstallmentId: tx.paymentInstallmentId,
      paymentScheduleId: tx.paymentScheduleId,
      scheduleStatus: tx.paymentSchedule.status,
      clientId: tx.clientId,
      projectId: tx.paymentSchedule.projectId,
      paymentMethod: tx.paymentMethod,
      amountPaise: decimalToPaiseSafe(tx.amount),
      gatewayStatus: tx.gatewayStatus,
      occurredIsoDate: toIsoDateInTimezone(tx.capturedAt ?? tx.createdAt, timezone),
    })),
    refunds: refunds.map((ref) => ({
      id: ref.id,
      refundReference: ref.refundReference,
      paymentInstallmentId: ref.paymentInstallmentId,
      paymentScheduleId: ref.paymentScheduleId,
      scheduleReference: ref.paymentSchedule.scheduleReference,
      scheduleStatus: ref.paymentSchedule.status,
      clientId: ref.clientId,
      clientName: ref.client.name,
      projectId: ref.paymentSchedule.projectId,
      amountPaise: decimalToPaiseSafe(ref.amount),
      status: ref.status,
      reason: ref.reason,
      requestedIsoDate: toIsoDateInTimezone(ref.createdAt, timezone),
      processedIsoDate: ref.processedAt
        ? toIsoDateInTimezone(ref.processedAt, timezone)
        : null,
    })),
  };
}
