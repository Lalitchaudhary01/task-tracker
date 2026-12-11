import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { FaceEnrollmentPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrFaceRegistrationContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.attendance.enroll') ||
    context.grantedPermissions.includes('hr.attendance.manage');
  if (!allowed) {
    return (
      <AccessDenied
        title="Admin Face Registration Restricted"
        description="Only Admins or authorized HR personnel can view face registration status and enroll employees."
        backHref="/hr"
        backLabel="Back to HR Overview"
      />
    );
  }

  return <FaceEnrollmentPage context={context} />;
}

export default function HrFaceRegistrationRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrFaceRegistrationContent />
    </Suspense>
  );
}
