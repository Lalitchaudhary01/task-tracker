import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { MarketingOverviewClient } from '@/features/marketing/components';
import { getMarketingOverviewData } from '@/features/marketing/services';
import { MarketingSectionGate } from './_components/MarketingSectionGate';

async function OverviewInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.portal.view"
      redirectPath="/marketing"
      render={async (context) => {
        const data = await getMarketingOverviewData(context, {
          platform: 'ALL',
        });
        return <MarketingOverviewClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingOverviewPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <OverviewInner />
    </Suspense>
  );
}
