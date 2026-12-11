import { NextResponse } from 'next/server';
import { getOrInitHrmsPolicy } from '@/features/hr/hrms/services/attendance/policy.service';
import {
  listCompanyEvents,
  listHolidays,
} from '@/features/hr/hrms/services/holidays-events.service';
import {
  formatDateKeyInTimezone,
  getCurrentYearInTimezone,
} from '@/features/hr/hrms/utils/dateTime';
import {
  integrationJsonError,
  verifyHrmsIntegrationRequest,
} from '@/features/hr/hrms/services/integration/crm-auth';
import { resolveHrmsActorForCrm } from '@/features/hr/hrms/services/integration/crm-sync.service';

export async function GET(request: Request) {
  try {
    const { searchParams } = await verifyHrmsIntegrationRequest(request);
    const email = searchParams.get('email') ?? '';
    const name = searchParams.get('name') ?? '';
    const crmRole = searchParams.get('crmRole') ?? undefined;
    const yearParam = Number(searchParams.get('year') ?? '');

    const { workspaceId } = await resolveHrmsActorForCrm({
      email,
      autoSyncProfile: name ? { name, crmRole } : undefined,
    });

    const policy = await getOrInitHrmsPolicy(workspaceId);
    const year =
      Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2100
        ? yearParam
        : getCurrentYearInTimezone(policy.timezone);
    const todayDateKey = formatDateKeyInTimezone(new Date(), policy.timezone);

    const [holidays, events] = await Promise.all([
      listHolidays(workspaceId, year),
      listCompanyEvents(workspaceId),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        year,
        todayDateKey,
        holidays,
        events,
      },
    });
  } catch (err) {
    return integrationJsonError(err, 'Failed to load holidays and events.');
  }
}
