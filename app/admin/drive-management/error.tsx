'use client';

import { RouteErrorState } from '@/components/common/RouteErrorState';

export default function DriveManagementError({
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
      title="Drive Management failed to render"
    />
  );
}
