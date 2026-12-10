import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { CampaignsClient } from '@/features/marketing/components';
import { listMarketingCampaignsData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function CampaignsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.campaigns.view"
      redirectPath="/marketing/campaigns"
      render={async (context) => {
        const data = await listMarketingCampaignsData(context, {
          page: 1,
          pageSize: 20,
        });
        return <CampaignsClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingCampaignsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <CampaignsInner />
    </Suspense>
  );
}
