'use client';

import { RouteErrorState } from '@/components/common/RouteErrorState';

export default function AnalyticsError({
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
      title="Unable to load Business Analytics & MIS Portal"
    />
  );
}
