import React, { Suspense } from 'react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HrAnnouncementsPage } from '@/features/hr/hrms';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrAnnouncementsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const allowed =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.announcements.manage');
  if (!allowed) {
    return (
      <AccessDenied
        title="Announcement Administration Restricted"
        description="You need hr.announcements.manage permission to administer HR announcements. Employees can view active announcements in My Announcements."
        backHref="/dashboard/my-announcements"
        backLabel="View My Announcements"
      />
    );
  }

  return <HrAnnouncementsPage context={context} />;
}

export default function HrAnnouncementsRoute() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrAnnouncementsContent />
    </Suspense>
  );
}
