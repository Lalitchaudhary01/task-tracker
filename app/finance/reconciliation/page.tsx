import React, { Suspense } from 'react';
import { TransactionsAndReconciliationClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import {
  listTransactionsQuerySchema,
  reconciliationQuerySchema,
} from '@/features/finance/schemas/reconciliation.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listUnifiedTransactionsForWorkspace } from '@/features/finance/services/gateway-transaction.service';
import { loadReconciliationData } from '@/features/finance/services/reconciliation.service';
import FinanceLoading from '../loading';

async function FinanceReconciliationContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const [initialTransactions, initialReconciliation] = await Promise.all([
    listUnifiedTransactionsForWorkspace(
      context,
      profile,
      listTransactionsQuerySchema.parse({ workspaceId: context.workspaceId })
    ),
    loadReconciliationData(
      context,
      profile,
      reconciliationQuerySchema.parse({ workspaceId: context.workspaceId })
    ),
  ]);

  return (
    <TransactionsAndReconciliationClient
      initialTransactions={initialTransactions}
      initialReconciliation={initialReconciliation}
      initialTab="RECONCILIATION"
    />
  );
}

export default function FinanceReconciliationPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceReconciliationContent />
    </Suspense>
  );
}
