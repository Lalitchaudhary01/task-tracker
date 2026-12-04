import React, { Suspense } from 'react';
import { FinanceOverviewClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { loadFinanceOverviewData } from '@/features/finance/services/finance-dashboard.service';
import FinanceLoading from '../loading';

async function FinanceOverviewContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const data = await loadFinanceOverviewData(context);
  return <FinanceOverviewClient initialData={data} />;
}

export default function FinanceOverviewPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceOverviewContent />
    </Suspense>
  );
}
