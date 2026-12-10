import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { BudgetRoiClient } from '@/features/marketing/components';
import { getMarketingBudgetAndRoiData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function BudgetRoiInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.budget.view"
      redirectPath="/marketing/budget"
      render={async (context) => {
        const data = await getMarketingBudgetAndRoiData(context);
        return <BudgetRoiClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingBudgetPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <BudgetRoiInner />
    </Suspense>
  );
}
