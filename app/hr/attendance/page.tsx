import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HrAttendanceDashboardPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrAttendanceContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.attendance.view') ||
    context.grantedPermissions.includes('hr.attendance.manage');
  if (!allowed) {
    return (
      <AccessDenied
        title="Attendance Module Restricted"
        description="You need hr.attendance.view or hr.attendance.manage permission to access Attendance Management."
        backHref="/hr"
        backLabel="Back to HR Overview"
      />
    );
  }

  return <HrAttendanceDashboardPage context={context} />;
}

export default function HrAttendanceRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrAttendanceContent />
    </Suspense>
  );
}
