import { NextResponse } from 'next/server';
import { submitAttendanceCorrectionSchema } from '@/features/hr/hrms/schemas';
import { submitAttendanceCorrection } from '@/features/hr/hrms/services/attendance/attendance.service';
import {
  integrationJsonError,
  verifyHrmsIntegrationRequest,
} from '@/features/hr/hrms/services/integration/crm-auth';
import { resolveHrmsActorForCrm } from '@/features/hr/hrms/services/integration/crm-sync.service';

export async function POST(request: Request) {
  try {
    const { json } = await verifyHrmsIntegrationRequest<{
      email?: string;
      name?: string;
      crmRole?: string;
      attendanceId?: string;
      requestedCheckInTime?: string | null;
      requestedCheckOutTime?: string | null;
      reason?: string;
    }>(request);

    const parsed = submitAttendanceCorrectionSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid correction request.',
        },
        { status: 400 }
      );
    }

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email: json.email ?? '',
      autoSyncProfile: json.name
        ? { name: json.name, crmRole: json.crmRole }
        : undefined,
    });

    const data = await submitAttendanceCorrection({
      actor,
      workspaceId,
      attendanceId: parsed.data.attendanceId,
      requestedCheckInTime: parsed.data.requestedCheckInTime,
      requestedCheckOutTime: parsed.data.requestedCheckOutTime,
      reason: parsed.data.reason,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return integrationJsonError(err, 'Failed to submit attendance correction.');
  }
}
