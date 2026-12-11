import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { FaceEnrollmentPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../../../loading';

async function FaceEnrollmentContent({
  params,
}: {
  params: Promise<{ employeeId: string }>;
}) {
  const [{ context }, { employeeId }] = await Promise.all([
    resolveOptionalHrContextForCurrentUser(),
    params,
  ]);
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.attendance.enroll') ||
    context.grantedPermissions.includes('hr.attendance.manage');
  if (!allowed) {
    return (
      <AccessDenied
        title="Biometric Enrollment Restricted"
        description="You need hr.attendance.enroll or hr.attendance.manage permission to manage employee biometrics."
        backHref="/hr"
        backLabel="Back to HR Overview"
      />
    );
  }

  return <FaceEnrollmentPage context={context} employeeId={employeeId} />;
}

export default function HrFaceEnrollRoute({
  params,
}: {
  params: Promise<{ employeeId: string }>;
}) {
  return (
    <Suspense fallback={<HrLoading />}>
      <FaceEnrollmentContent params={params} />
    </Suspense>
  );
}
