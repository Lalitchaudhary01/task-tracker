import React, { Suspense } from 'react';
import { PaymentSchedulesClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listSchedulesQuerySchema } from '@/features/finance/schemas/payment-schedule.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listPaymentSchedulesForWorkspace } from '@/features/finance/services/payment-schedule.service';
import FinanceLoading from '../loading';

async function FinanceSchedulesContent({
  searchParams,
}: {
  searchParams: Promise<{ scheduleId?: string }>;
}) {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const [profile, resolvedSearchParams] = await Promise.all([
    getOrInitializeFinanceProfile(context.workspaceId),
    searchParams,
  ]);
  const initialData = await listPaymentSchedulesForWorkspace(
    context,
    profile,
    listSchedulesQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return (
    <PaymentSchedulesClient
      initialData={initialData}
      initialScheduleId={resolvedSearchParams?.scheduleId ?? null}
    />
  );
}

export default function FinanceSchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ scheduleId?: string }>;
}) {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceSchedulesContent searchParams={searchParams} />
    </Suspense>
  );
}
