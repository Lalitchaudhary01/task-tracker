import React, { Suspense } from 'react';
import { HrTeamsClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrTeamsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  return <HrTeamsClient context={context} />;
}

export default function HrTeamsPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrTeamsContent />
    </Suspense>
  );
}
