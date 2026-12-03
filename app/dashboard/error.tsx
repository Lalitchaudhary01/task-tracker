'use client';

import { RouteErrorState } from '@/components/common/RouteErrorState';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorState
      error={error}
      reset={reset}
      title="Workspace view failed to render"
    />
  );
}
