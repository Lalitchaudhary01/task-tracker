import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { PlatformIntegrationClient } from '@/features/marketing/components';
import { getPlatformIntegrationData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function MetaAdsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.integrations.manage"
      redirectPath="/marketing/meta-ads"
      render={async (context) => {
        const data = await getPlatformIntegrationData(context, 'META_ADS');
        return (
          <PlatformIntegrationClient initialData={data} platform="META_ADS" />
        );
      }}
    />
  );
}

export default function MetaAdsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <MetaAdsInner />
    </Suspense>
  );
}
