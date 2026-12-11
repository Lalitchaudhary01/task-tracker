import React, { Suspense } from 'react';
import { HrHolidaysPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrHolidaysContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;
  return <HrHolidaysPage context={context} />;
}

export default function HrHolidaysRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrHolidaysContent />
    </Suspense>
  );
}
