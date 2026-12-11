import { NextResponse } from 'next/server';
import {
  integrationJsonError,
  verifyHrmsIntegrationRequest,
} from '@/features/hr/hrms/services/integration/crm-auth';
import { resolveHrmsActorForCrm } from '@/features/hr/hrms/services/integration/crm-sync.service';
import {
  getTodayAttendanceForUser,
  listMyAttendanceCalendarMonth,
  listMyAttendanceRecords,
} from '@/features/hr/hrms/services/attendance/attendance.service';
import { getOrInitHrmsPolicy } from '@/features/hr/hrms/services/attendance/policy.service';
import { getEmployeeBiometricStatus } from '@/features/hr/hrms/services/biometric/biometric.service';
import { listHolidays } from '@/features/hr/hrms/services/holidays-events.service';
import { formatDateKeyInTimezone } from '@/features/hr/hrms/utils/dateTime';

export async function GET(request: Request) {
  try {
    const { searchParams } = await verifyHrmsIntegrationRequest(request);
    const email = searchParams.get('email') ?? '';
    const name = searchParams.get('name') ?? '';
    const crmRole = searchParams.get('crmRole') ?? undefined;
    const fromDateKey = searchParams.get('fromDateKey') ?? undefined;
    const toDateKey = searchParams.get('toDateKey') ?? undefined;
    const monthKey = searchParams.get('monthKey') ?? undefined;
    const pageRaw = Number(searchParams.get('page') ?? '1');
    const pageSizeRaw = Number(searchParams.get('pageSize') ?? '10');

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email,
      autoSyncProfile: name ? { name, crmRole } : undefined,
    });

    const policy = await getOrInitHrmsPolicy(workspaceId);
    const todayDateKey = formatDateKeyInTimezone(new Date(), policy.timezone);
    const activeMonthKey = monthKey || todayDateKey.slice(0, 7);
    const activeYear = Number(activeMonthKey.slice(0, 4)) || Number(todayDateKey.slice(0, 4));

    const [today, history, calendarRecords, biometricStatus, holidays] = await Promise.all([
      getTodayAttendanceForUser(workspaceId, actor.id),
      listMyAttendanceRecords({
        workspaceId,
        userId: actor.id,
        fromDateKey,
        toDateKey,
        page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
        pageSize: Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? pageSizeRaw : 10,
      }),
      listMyAttendanceCalendarMonth({
        workspaceId,
        userId: actor.id,
        monthKey: activeMonthKey,
      }),
      getEmployeeBiometricStatus(workspaceId, actor.id),
      listHolidays(workspaceId, activeYear),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        employee: {
          id: actor.id,
          name: actor.name,
          email: actor.email,
          employeeCode: actor.employeeCode,
          departmentName: actor.departmentName,
          roleTitle: actor.roleTitle,
        },
        today,
        history,
        calendarRecords,
        holidays,
        policy,
        biometricStatus,
        todayDateKey,
      },
    });
  } catch (err) {
    return integrationJsonError(err, 'Failed to load CRM attendance workspace.');
  }
}
