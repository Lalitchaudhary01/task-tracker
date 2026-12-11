import { NextResponse } from 'next/server';
import { checkInSchema } from '@/features/hr/hrms/schemas';
import { checkInEmployee } from '@/features/hr/hrms/services/attendance/attendance.service';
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
      latitude?: number | null;
      longitude?: number | null;
      descriptor?: number[] | null;
      livenessTelemetry?: unknown;
      notes?: string;
    }>(request);

    const parsed = checkInSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid check-in payload.',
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

    const record = await checkInEmployee({
      actor,
      workspaceId,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      descriptor: parsed.data.descriptor,
      livenessTelemetry: parsed.data.livenessTelemetry,
      notes: parsed.data.notes,
    });

    return NextResponse.json({ ok: true, data: record });
  } catch (err) {
    return integrationJsonError(err, 'Check-in failed.');
  }
}
