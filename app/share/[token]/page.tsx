import React, { Suspense } from 'react';
import { ExternalShareViewer } from '@/modules/passwords/components/ExternalShareViewer';

async function ShareLinkLoader({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ExternalShareViewer token={token} />;
}

export default function ShareLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB] text-xs text-slate-500">
          Loading encrypted share...
        </div>
      }
    >
      <ShareLinkLoader params={params} />
    </Suspense>
  );
}
