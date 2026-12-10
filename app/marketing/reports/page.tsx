import { Suspense } from 'react';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { MarketingReportsClient } from '@/features/marketing/components';
import { getMarketingReportData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../_components/MarketingSectionGate';

async function ReportsInner() {
  return (
    <MarketingSectionGate
      requiredPermission="marketing.reports.view"
      redirectPath="/marketing/reports"
      render={async (context) => {
        const data = await getMarketingReportData(context, {
          reportType: 'CAMPAIGN_PERFORMANCE',
          platform: 'ALL',
        });
        return <MarketingReportsClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingReportsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <ReportsInner />
    </Suspense>
  );
}
