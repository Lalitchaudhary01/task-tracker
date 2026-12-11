import React, { Suspense } from 'react';
import { HrEventsPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrEventsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;
  return <HrEventsPage context={context} />;
}

export default function HrEventsRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrEventsContent />
    </Suspense>
  );
}
