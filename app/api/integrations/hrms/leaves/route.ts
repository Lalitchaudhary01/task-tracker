import { NextResponse } from 'next/server';
import { applyLeaveSchema } from '@/features/hr/hrms/schemas';
import { getOrInitHrmsPolicy } from '@/features/hr/hrms/services/attendance/policy.service';
import { listHolidays } from '@/features/hr/hrms/services/holidays-events.service';
import {
  applyForLeave,
  cancelLeaveRequest,
  getOrInitLeaveBalance,
  listMyLeaveRequests,
} from '@/features/hr/hrms/services/leave/leave.service';
import { getCurrentYearInTimezone } from '@/features/hr/hrms/utils/dateTime';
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
    const pageRaw = Number(searchParams.get('page') ?? '1');
    const pageSizeRaw = Number(searchParams.get('pageSize') ?? '10');

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email,
      autoSyncProfile: name ? { name, crmRole } : undefined,
    });

    const policy = await getOrInitHrmsPolicy(workspaceId);
    const year = getCurrentYearInTimezone(policy.timezone);

    const [balance, requests, holidays] = await Promise.all([
      getOrInitLeaveBalance(workspaceId, actor.id, year),
      listMyLeaveRequests(workspaceId, actor.id, {
        page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
        pageSize: Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? pageSizeRaw : 10,
      }),
      listHolidays(workspaceId, year),
    ]);

    return NextResponse.json({
      ok: true,
      data: { balance, requests, holidays, year },
    });
  } catch (err) {
    return integrationJsonError(err, 'Failed to load leave workspace.');
  }
}

export async function POST(request: Request) {
  try {
    const { json } = await verifyHrmsIntegrationRequest<{
      action?: 'apply' | 'cancel';
      email?: string;
      name?: string;
      crmRole?: string;
      leaveId?: string;
      leaveType?: unknown;
      fromDateKey?: unknown;
      toDateKey?: unknown;
      isHalfDay?: unknown;
      reason?: unknown;
    }>(request);

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email: json.email ?? '',
      autoSyncProfile: json.name
        ? { name: json.name, crmRole: json.crmRole }
        : undefined,
    });

    if (json.action === 'cancel') {
      const leaveId = typeof json.leaveId === 'string' ? json.leaveId.trim() : '';
      if (!leaveId) {
        return NextResponse.json(
          { ok: false, error: 'leaveId is required for cancellation.' },
          { status: 400 }
        );
      }
      const updated = await cancelLeaveRequest({
        actor,
        workspaceId,
        leaveId,
        allowHrOverride: false,
      });
      return NextResponse.json({ ok: true, data: updated });
    }

    const parsed = applyLeaveSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid leave request input.',
        },
        { status: 400 }
      );
    }

    const created = await applyForLeave({
      actor,
      workspaceId,
      leaveType: parsed.data.leaveType,
      fromDateKey: parsed.data.fromDateKey,
      toDateKey: parsed.data.toDateKey,
      isHalfDay: parsed.data.isHalfDay,
      reason: parsed.data.reason,
    });

    return NextResponse.json({ ok: true, data: created });
  } catch (err) {
    return integrationJsonError(err, 'Failed to process leave action.');
  }
}
