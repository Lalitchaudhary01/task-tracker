import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export type FinanceDbClient = Prisma.TransactionClient | typeof prisma;

export async function findActiveFinanceWorkspaceUsers(
  workspaceId: string,
  db: FinanceDbClient = prisma
) {
  return db.user.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      department: { select: { name: true } },
    },
  });
}

export async function findEligibleFinanceAccessUsers(
  workspaceId: string,
  db: FinanceDbClient = prisma
) {
  return db.user.findMany({
    where: {
      workspaceId,
      deletedAt: null,
    },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      initials: true,
      avatarColor: true,
      roleTitle: true,
      status: true,
      role: { select: { name: true } },
      department: { select: { name: true } },
    },
  });
}

export async function updateRazorpayStatusForWorkspace(
  workspaceId: string,
  razorpayStatus: string,
  db: FinanceDbClient = prisma
): Promise<void> {
  await db.financeProfile.updateMany({
    where: { workspaceId },
    data: { razorpayStatus },
  });
}

export async function batchCreatePaymentInstallmentsInTx(
  tx: Prisma.TransactionClient,
  rows: Prisma.PaymentInstallmentCreateManyInput[]
): Promise<void> {
  if (rows.length === 0) return;
  await tx.paymentInstallment.createMany({ data: rows });
}
