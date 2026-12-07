import React, { Suspense } from 'react';
import { HrDepartmentsClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrDepartmentsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  return <HrDepartmentsClient context={context} />;
}

export default function HrDepartmentsPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrDepartmentsContent />
    </Suspense>
  );
}
