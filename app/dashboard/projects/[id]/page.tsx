import React, { Suspense } from 'react';
import { ProjectDetailClient } from '@/components/projects/ProjectDetailClient';

async function ProjectDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectDetailClient projectId={id} />;
}

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1400px] rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
          Loading project workspace...
        </div>
      }
    >
      <ProjectDetailLoader params={params} />
    </Suspense>
  );
}
