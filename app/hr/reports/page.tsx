import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HrReportsPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrReportsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.reports.view') ||
    context.grantedPermissions.includes('hr.reports.export');
  if (!allowed) {
    return (
      <AccessDenied
        title="HRMS Reports Restricted"
        description="You need hr.reports.view or hr.reports.export permission to inspect HR analytical reports."
        backHref="/hr"
        backLabel="Back to HR Overview"
      />
    );
  }

  return <HrReportsPage context={context} />;
}

export default function HrReportsRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrReportsContent />
    </Suspense>
  );
}
