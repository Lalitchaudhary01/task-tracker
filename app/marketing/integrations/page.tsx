import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { IntegrationsHubClient } from '@/features/marketing/components';
import { getAllIntegrationsHubData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function IntegrationsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.integrations.manage"
      redirectPath="/marketing/integrations"
      render={async (context) => {
        const data = await getAllIntegrationsHubData(context);
        return (
          <IntegrationsHubClient
            context={data.context}
            readiness={data.readiness}
            accounts={data.accounts}
            syncLogs={data.syncLogs}
          />
        );
      }}
    />
  );
}

export default function MarketingIntegrationsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <IntegrationsInner />
    </Suspense>
  );
}
