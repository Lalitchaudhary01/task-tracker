import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { PlatformIntegrationClient } from '@/features/marketing/components';
import { getPlatformIntegrationData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function GoogleAdsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.integrations.manage"
      redirectPath="/marketing/google-ads"
      render={async (context) => {
        const data = await getPlatformIntegrationData(context, 'GOOGLE_ADS');
        return (
          <PlatformIntegrationClient initialData={data} platform="GOOGLE_ADS" />
        );
      }}
    />
  );
}

export default function GoogleAdsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <GoogleAdsInner />
    </Suspense>
  );
}
