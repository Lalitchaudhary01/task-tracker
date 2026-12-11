import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HrLeaveManagementPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrLeavesContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.leaves.view') ||
    context.grantedPermissions.includes('hr.leaves.approve');
  if (!allowed) {
    return (
      <AccessDenied
        title="Leave Management Restricted"
        description="You need hr.leaves.view or hr.leaves.approve permission to view workspace leave requests."
        backHref="/hr"
        backLabel="Back to HR Overview"
      />
    );
  }

  return <HrLeaveManagementPage context={context} />;
}

export default function HrLeavesRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrLeavesContent />
    </Suspense>
  );
}
