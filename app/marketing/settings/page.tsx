import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { MarketingSettingsClient } from '@/features/marketing/components';
import { findMarketingActivityLogs, isMarketingTableMissingError } from '@/features/marketing/repositories/marketing.repository';
import { getAllIntegrationsHubData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function SettingsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.settings.manage"
      redirectPath="/marketing/settings"
      render={async (context) => {
        const hub = await getAllIntegrationsHubData(context);
        let activities = [] as Awaited<ReturnType<typeof findMarketingActivityLogs>>;
        try {
          activities = await findMarketingActivityLogs({
            workspaceId: context.workspaceId,
            limit: 25,
          });
        } catch (err) {
          if (!isMarketingTableMissingError(err)) throw err;
        }
        return (
          <MarketingSettingsClient
            context={hub.context}
            readiness={hub.readiness}
            activities={activities}
          />
        );
      }}
    />
  );
}

export default function MarketingSettingsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <SettingsInner />
    </Suspense>
  );
}
