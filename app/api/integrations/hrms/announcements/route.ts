import { NextResponse } from 'next/server';
import {
  listAnnouncements,
  markAnnouncementRead,
} from '@/features/hr/hrms/services/announcements.service';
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

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email,
      autoSyncProfile: name ? { name, crmRole } : undefined,
    });

    const items = await listAnnouncements({
      workspaceId,
      viewerUserId: actor.id,
      viewerRole: actor.roleName,
      viewerDepartmentId: actor.departmentId,
      includeArchived: false,
      filterForViewer: true,
    });

    return NextResponse.json({ ok: true, data: items });
  } catch (err) {
    return integrationJsonError(err, 'Failed to load announcements.');
  }
}

export async function POST(request: Request) {
  try {
    const { json } = await verifyHrmsIntegrationRequest<{
      email?: string;
      name?: string;
      crmRole?: string;
      announcementId?: string;
    }>(request);

    const announcementId =
      typeof json.announcementId === 'string' ? json.announcementId.trim() : '';
    if (!announcementId) {
      return NextResponse.json(
        { ok: false, error: 'announcementId is required.' },
        { status: 400 }
      );
    }

    const { actor, workspaceId } = await resolveHrmsActorForCrm({
      email: json.email ?? '',
      autoSyncProfile: json.name
        ? { name: json.name, crmRole: json.crmRole }
        : undefined,
    });

    await markAnnouncementRead({
      workspaceId,
      announcementId,
      userId: actor.id,
    });

    return NextResponse.json({ ok: true, data: { read: true } });
  } catch (err) {
    return integrationJsonError(err, 'Failed to mark announcement as read.');
  }
}
