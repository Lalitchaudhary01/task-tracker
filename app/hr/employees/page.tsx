import React, { Suspense } from 'react';
import { HrEmployeesClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrEmployeesContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  return <HrEmployeesClient context={context} />;
}

export default function HrEmployeesPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrEmployeesContent />
    </Suspense>
  );
}
