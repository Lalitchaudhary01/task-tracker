import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import { CampaignDetailClient } from '@/features/marketing/components';
import { getMarketingCampaignDetailData } from '@/features/marketing/services';
import { MarketingSectionGate } from '../../_components/MarketingSectionGate';

async function CampaignDetailInner({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <MarketingSectionGate
      requiredPermission="marketing.campaigns.view"
      redirectPath={`/marketing/campaigns/${id}`}
      render={async (context) => {
        const data = await getMarketingCampaignDetailData(context, id);
        if (!data) {
          return (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Campaign not found
              </p>
              <Link
                href="/marketing/campaigns"
                className="mt-3 inline-block text-xs font-medium text-[#635BDB] hover:underline"
              >
                Back to Campaigns
              </Link>
            </div>
          );
        }
        return <CampaignDetailClient initialData={data} />;
      }}
    />
  );
}

export default function MarketingCampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <CampaignDetailInner params={params} />
    </Suspense>
  );
}
