import { redirect } from 'next/navigation';
import { requireAuth } from '@/lib/rbac';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';

export default async function DashboardMyFaceRegistrationRedirectRoute() {
  await requireAuth();
  const { context } = await resolveOptionalHrContextForCurrentUser();
  const canAccessAdminRoster = Boolean(
    context &&
      (context.isMainAdmin ||
        context.grantedPermissions.includes('hr.attendance.enroll') ||
        context.grantedPermissions.includes('hr.attendance.manage'))
  );

  if (canAccessAdminRoster) {
    redirect('/hr/face-registration');
  }

  redirect('/dashboard/my-attendance');
}
