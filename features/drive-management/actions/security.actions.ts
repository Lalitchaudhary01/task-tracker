'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAdmin } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { recordDriveActivityLog } from '../lib/audit';
import { resolveWorkspaceGoogleConnectionDetails } from '../lib/integration';
import { resolveSecurityFindingSchema } from '../schemas';
import type {
  GoogleConnectionDetailsDTO,
  PermissionDriftFindingDTO,
} from '../types';

const WORKSPACE_ID = 'default';

export async function getDriveSecurityAuditDataAction(): Promise<
  ActionResult<{
    connection: GoogleConnectionDetailsDTO;
    findings: PermissionDriftFindingDTO[];
    openCount: number;
    highCriticalCount: number;
    resolvedCount: number;
  }>
> {
  try {
    await requireAdmin();
    const [connection, findingRows] = await Promise.all([
      resolveWorkspaceGoogleConnectionDetails(WORKSPACE_ID),
      prisma.driveSecurityFinding.findMany({
        where: { workspaceId: WORKSPACE_ID },
        orderBy: [{ status: 'asc' }, { detectedAt: 'desc' }],
        take: 120,
      }),
    ]);

    const findings: PermissionDriftFindingDTO[] = findingRows.map((f) => ({
      id: f.id,
      findingType: f.findingType,
      severity: f.severity as PermissionDriftFindingDTO['severity'],
      resourceType: f.resourceType,
      resourceId: f.resourceId,
      resourceLabel: f.resourceLabel,
      description: f.description,
      recommendedAction: f.recommendedAction,
      status: f.status as PermissionDriftFindingDTO['status'],
      detectedAt: f.detectedAt.toISOString(),
      resolvedAt: f.resolvedAt ? f.resolvedAt.toISOString() : null,
    }));

    const openCount = findings.filter((f) => f.status === 'OPEN').length;
    const highCriticalCount = findings.filter(
      (f) => f.status === 'OPEN' && (f.severity === 'HIGH' || f.severity === 'CRITICAL')
    ).length;
    const resolvedCount = findings.filter((f) => f.status === 'RESOLVED').length;

    return {
      ok: true,
      data: {
        connection,
        findings,
        openCount,
        highCriticalCount,
        resolvedCount,
      },
    };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}

export async function resolveDriveSecurityFindingAction(
  rawInput: unknown
): Promise<ActionResult<{ findingId: string; status: string }>> {
  try {
    const admin = await requireAdmin();
    const parsed = resolveSecurityFindingSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid finding remediation request.' };
    }

    const finding = await prisma.driveSecurityFinding.findUnique({
      where: { id: parsed.data.findingId },
    });
    if (!finding || finding.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Security finding not found.' };
    }

    const nextStatus =
      parsed.data.action === 'RESOLVE'
        ? 'RESOLVED'
        : parsed.data.action === 'DISMISS'
          ? 'DISMISSED'
          : 'OPEN';

    await prisma.driveSecurityFinding.update({
      where: { id: finding.id },
      data: {
        status: nextStatus,
        resolvedAt: nextStatus === 'OPEN' ? null : new Date(),
        resolvedById: nextStatus === 'OPEN' ? null : admin.id,
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: admin.id,
      action: 'SECURITY_REMEDIATED',
      targetLabel: `${finding.findingType} -> ${nextStatus}: ${finding.resourceLabel}`,
      metadata: { findingId: finding.id, action: parsed.data.action },
    });

    return { ok: true, data: { findingId: finding.id, status: nextStatus } };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}
