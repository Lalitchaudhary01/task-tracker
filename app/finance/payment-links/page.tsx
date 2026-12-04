import React, { Suspense } from 'react';
import { PaymentLinksClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listPaymentLinksQuerySchema } from '@/features/finance/schemas/payment-link.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listPaymentLinksForWorkspace } from '@/features/finance/services/payment-link.service';
import FinanceLoading from '../loading';

async function FinancePaymentLinksContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listPaymentLinksForWorkspace(
    context,
    profile,
    listPaymentLinksQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <PaymentLinksClient initialData={initialData} />;
}

export default function FinancePaymentLinksPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinancePaymentLinksContent />
    </Suspense>
  );
}
