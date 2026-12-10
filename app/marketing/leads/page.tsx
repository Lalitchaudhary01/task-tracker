import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { LeadsAttributionClient } from '@/features/marketing/components';
import { getMarketingLeadsAndAttributionData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function LeadsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.leads.view"
      redirectPath="/marketing/leads"
      render={async (context) => {
        const data = await getMarketingLeadsAndAttributionData(context, {
          attributionModel: 'LAST_TOUCH',
          campaignId: 'ALL',
          stage: 'ALL',
          search: '',
          unattributedOnly: false,
          page: 1,
          pageSize: 25,
        });
        return <LeadsAttributionClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingLeadsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <LeadsInner />
    </Suspense>
  );
}
