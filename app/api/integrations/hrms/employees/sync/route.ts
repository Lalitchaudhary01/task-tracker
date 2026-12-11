import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  integrationJsonError,
  verifyHrmsIntegrationRequest,
} from '@/features/hr/hrms/services/integration/crm-auth';
import {
  crmSyncEmployeeInputSchema,
  syncCrmEmployeesBatch,
  syncCrmEmployeeToTaskTracker,
} from '@/features/hr/hrms/services/integration/crm-sync.service';
import { listHrmsEmployeesLite } from '@/features/hr/hrms/services/shared.service';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';

const syncPayloadSchema = z.union([
  z.object({
    employees: z.array(crmSyncEmployeeInputSchema).min(1).max(200),
  }),
  crmSyncEmployeeInputSchema,
]);

export async function GET(request: Request) {
  try {
    await verifyHrmsIntegrationRequest(request);
    const employees = await listHrmsEmployeesLite(DEFAULT_HR_WORKSPACE_ID);
    return NextResponse.json({
      ok: true,
      data: {
        workspaceId: DEFAULT_HR_WORKSPACE_ID,
        employees,
      },
    });
  } catch (err) {
    return integrationJsonError(err, 'Failed to list HRMS employees.');
  }
}

export async function POST(request: Request) {
  try {
    const { json } = await verifyHrmsIntegrationRequest(request);
    const parsed = syncPayloadSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid CRM employee sync payload.',
        },
        { status: 400 }
      );
    }

    if ('employees' in parsed.data) {
      const result = await syncCrmEmployeesBatch(
        parsed.data.employees,
        DEFAULT_HR_WORKSPACE_ID
      );
      return NextResponse.json({ ok: true, data: result });
    }

    const synced = await syncCrmEmployeeToTaskTracker(
      parsed.data,
      DEFAULT_HR_WORKSPACE_ID
    );
    return NextResponse.json({
      ok: true,
      data: {
        synced: [synced],
        createdCount: synced.created ? 1 : 0,
        existingCount: synced.created ? 0 : 1,
      },
    });
  } catch (err) {
    return integrationJsonError(err, 'Failed to sync CRM employee to HRMS.');
  }
}
