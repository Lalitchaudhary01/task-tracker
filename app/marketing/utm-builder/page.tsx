import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { UtmBuilderClient } from '@/features/marketing/components';
import { listMarketingCampaignsData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function UtmBuilderInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.leads.manage"
      redirectPath="/marketing/utm-builder"
      render={async (context) => {
        const list = await listMarketingCampaignsData(context, {
          page: 1,
          pageSize: 100,
        });
        return (
          <UtmBuilderClient context={list.context} campaigns={list.items} />
        );
      }}
    />
  );
}

export default function MarketingUtmBuilderPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <UtmBuilderInner />
    </Suspense>
  );
}
