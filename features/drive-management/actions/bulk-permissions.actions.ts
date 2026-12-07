'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireDrivePortalPermission } from '../lib/authorization';
import { recordDriveActivityLogsBatch } from '../lib/audit';
import {
  bulkPermissionManageSchema,
  bulkRevokeSchema,
} from '../schemas';
import {
  buildBulkPreviewSummary,
  computeNextCapabilitiesForMode,
} from '../services/bulk-permissions.service';
import {
  getWorkspaceSecurityPolicy,
  validatePermissionAgainstSecurityPolicy,
} from '../services/security-center.service';
import {
  findDriveBulkUsersByIds,
  resolveDriveWorkspaceId,
} from '../repositories/drive.repository';
import type {
  BulkOperationExecutionResultDTO,
  BulkOperationPairResultDTO,
  BulkPermissionPreviewDTO,
  DrivePermissionCapabilities,
} from '../types';

const WORKSPACE_ID = 'default';

async function loadBulkTargets(
  userIds: string[],
  folderIds: string[],
  workspaceId: string
) {
  const uniqueUserIds = Array.from(new Set(userIds));
  const uniqueFolderIds = Array.from(new Set(folderIds));
  const now = new Date();

  const [users, folders, existingGrants] = await Promise.all([
    findDriveBulkUsersByIds(workspaceId, uniqueUserIds),
    prisma.driveFolder.findMany({
      where: {
        id: { in: uniqueFolderIds },
        workspaceId,
        isArchived: false,
      },
      select: { id: true, clientId: true, path: true, isSensitive: true },
    }),
    prisma.driveFolderPermission.findMany({
      where: {
        workspaceId,
        userId: { in: uniqueUserIds },
        folderId: { in: uniqueFolderIds },
      },
    }),
  ]);

  const nonAdminUsers = users.filter((u) => !u.role.isAdmin);
  const activeGrantMap = new Map<
    string,
    { capabilities: DrivePermissionCapabilities; expiresAt: Date | null }
  >();

  for (const grant of existingGrants) {
    const isActive = !grant.revokedAt && (!grant.expiresAt || grant.expiresAt > now);
    if (!isActive) continue;
    activeGrantMap.set(`${grant.userId}::${grant.folderId}`, {
      capabilities: {
        canView: grant.canView,
        canUpload: grant.canUpload,
        canEdit: grant.canEdit,
        canDownload: grant.canDownload,
        canDelete: grant.canDelete,
        canShare: grant.canShare,
      },
      expiresAt: grant.expiresAt,
    });
  }

  return {
    now,
    nonAdminUsers,
    folders,
    activeGrantMap,
  };
}

export async function previewBulkPermissionsAction(
  rawInput: unknown
): Promise<ActionResult<BulkPermissionPreviewDTO>> {
  try {
    const admin = await requireDrivePortalPermission('drive.access.manage');
    const parsed = bulkPermissionManageSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid bulk permission payload.',
      };
    }

    const workspaceId = resolveDriveWorkspaceId(admin.workspaceId);
    const { mode, userIds, folderIds, capabilities, expiresAt } = parsed.data;
    const { nonAdminUsers, folders, activeGrantMap } = await loadBulkTargets(
      userIds,
      folderIds,
      workspaceId
    );

    if (nonAdminUsers.length === 0 || folders.length === 0) {
      return { ok: false, error: 'Select at least one non-admin employee and active folder.' };
    }

    const preview = buildBulkPreviewSummary({
      mode,
      users: nonAdminUsers.map((u) => ({ id: u.id, name: u.name })),
      folders,
      activeGrantMap,
      requestedCapabilities: capabilities,
      requestedExpiresAt: expiresAt ?? null,
    });

    return { ok: true, data: preview };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}

export async function bulkUpdatePermissionsAction(
  rawInput: unknown
): Promise<ActionResult<BulkOperationExecutionResultDTO>> {
  try {
    const admin = await requireDrivePortalPermission('drive.access.manage');
    const parsed = bulkPermissionManageSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid bulk update request.',
      };
    }

    const { mode, userIds, folderIds, capabilities, inheritChildren, isOverride, expiresAt } =
      parsed.data;
    const expiryDate = expiresAt ? new Date(expiresAt) : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) {
      return { ok: false, error: 'Invalid expiration timestamp.' };
    }

    const workspaceId = resolveDriveWorkspaceId(admin.workspaceId);
    const { now, nonAdminUsers, folders, activeGrantMap } = await loadBulkTargets(
      userIds,
      folderIds,
      workspaceId
    );
    if (nonAdminUsers.length === 0 || folders.length === 0) {
      return { ok: false, error: 'Select at least one non-admin employee and active folder.' };
    }

    const securityPolicy = await getWorkspaceSecurityPolicy(workspaceId);
    if (mode !== 'REVOKE' && mode !== 'REMOVE') {
      const checkCaps = capabilities ?? {
        canView: true,
        canUpload: false,
        canEdit: false,
        canDownload: false,
        canDelete: false,
        canShare: false,
      };
      for (const f of folders) {
        const policyCheck = validatePermissionAgainstSecurityPolicy({
          policy: securityPolicy,
          folderIsSensitive: f.isSensitive,
          capabilities: checkCaps,
          expiresAt: expiryDate,
          now,
        });
        if (!policyCheck.allowed) {
          return {
            ok: false,
            error: `Blocked by Security Policy (${f.path}): ${policyCheck.violations[0]}`,
          };
        }
      }
    }

    const results: BulkOperationPairResultDTO[] = [];
    const pendingLogs: Array<{
      clientId: string;
      folderId: string;
      userId: string;
      userName: string;
      folderPath: string;
      action: 'BULK_PERMISSION_UPDATED' | 'BULK_PERMISSION_REVOKED';
    }> = [];

    let succeededCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const user of nonAdminUsers) {
        for (const folder of folders) {
          const key = `${user.id}::${folder.id}`;
          const existing = activeGrantMap.get(key) ?? null;

          const { next, skipReason } = computeNextCapabilitiesForMode({
            mode,
            current: existing?.capabilities ?? null,
            requested: capabilities,
          });

          if (skipReason) {
            skippedCount += 1;
            results.push({
              userId: user.id,
              userName: user.name,
              folderId: folder.id,
              folderPath: folder.path,
              status: 'SKIPPED',
              message: skipReason,
            });
            continue;
          }

          try {
            if (mode === 'REVOKE') {
              await tx.driveFolderPermission.update({
                where: { folderId_userId: { folderId: folder.id, userId: user.id } },
                data: { revokedAt: now },
              });
              succeededCount += 1;
              results.push({
                userId: user.id,
                userName: user.name,
                folderId: folder.id,
                folderPath: folder.path,
                status: 'REVOKED',
                message: 'Revoked active folder access',
              });
              pendingLogs.push({
                clientId: folder.clientId,
                folderId: folder.id,
                userId: user.id,
                userName: user.name,
                folderPath: folder.path,
                action: 'BULK_PERMISSION_REVOKED',
              });
              continue;
            }

            if (mode === 'SET_EXPIRY') {
              await tx.driveFolderPermission.update({
                where: { folderId_userId: { folderId: folder.id, userId: user.id } },
                data: { expiresAt: expiryDate, assignedById: admin.id },
              });
              succeededCount += 1;
              results.push({
                userId: user.id,
                userName: user.name,
                folderId: folder.id,
                folderPath: folder.path,
                status: 'UPDATED',
                message: expiryDate
                  ? `Updated expiry to ${expiryDate.toISOString().slice(0, 10)}`
                  : 'Cleared expiration limit',
              });
              pendingLogs.push({
                clientId: folder.clientId,
                folderId: folder.id,
                userId: user.id,
                userName: user.name,
                folderPath: folder.path,
                action: 'BULK_PERMISSION_UPDATED',
              });
              continue;
            }

            if (!next) {
              skippedCount += 1;
              results.push({
                userId: user.id,
                userName: user.name,
                folderId: folder.id,
                folderPath: folder.path,
                status: 'SKIPPED',
                message: 'No resulting capabilities',
              });
              continue;
            }

            // If REMOVE wiped every capability including canView, revoke the grant cleanly
            const anyLeft =
              next.canView ||
              next.canUpload ||
              next.canEdit ||
              next.canDownload ||
              next.canDelete ||
              next.canShare;

            if (!anyLeft) {
              await tx.driveFolderPermission.update({
                where: { folderId_userId: { folderId: folder.id, userId: user.id } },
                data: {
                  canView: false,
                  canUpload: false,
                  canEdit: false,
                  canDownload: false,
                  canDelete: false,
                  canShare: false,
                  revokedAt: now,
                },
              });
              succeededCount += 1;
              results.push({
                userId: user.id,
                userName: user.name,
                folderId: folder.id,
                folderPath: folder.path,
                status: 'REVOKED',
                message: 'All capabilities removed; grant revoked',
              });
              pendingLogs.push({
                clientId: folder.clientId,
                folderId: folder.id,
                userId: user.id,
                userName: user.name,
                folderPath: folder.path,
                action: 'BULK_PERMISSION_REVOKED',
              });
              continue;
            }

            await tx.driveFolderPermission.upsert({
              where: { folderId_userId: { folderId: folder.id, userId: user.id } },
              create: {
                workspaceId: WORKSPACE_ID,
                clientId: folder.clientId,
                folderId: folder.id,
                userId: user.id,
                assignedById: admin.id,
                canView: next.canView,
                canUpload: next.canUpload,
                canEdit: next.canEdit,
                canDownload: next.canDownload,
                canDelete: next.canDelete,
                canShare: next.canShare,
                inheritChildren,
                isOverride,
                expiresAt: mode === 'SET' ? expiryDate : null,
                revokedAt: null,
              },
              update: {
                assignedById: admin.id,
                canView: next.canView,
                canUpload: next.canUpload,
                canEdit: next.canEdit,
                canDownload: next.canDownload,
                canDelete: next.canDelete,
                canShare: next.canShare,
                ...(mode === 'SET'
                  ? { inheritChildren, isOverride, expiresAt: expiryDate }
                  : {}),
                revokedAt: null,
              },
            });

            succeededCount += 1;
            results.push({
              userId: user.id,
              userName: user.name,
              folderId: folder.id,
              folderPath: folder.path,
              status: 'UPDATED',
              message: `Applied ${mode.toLowerCase()} permission update`,
            });
            pendingLogs.push({
              clientId: folder.clientId,
              folderId: folder.id,
              userId: user.id,
              userName: user.name,
              folderPath: folder.path,
              action: 'BULK_PERMISSION_UPDATED',
            });
          } catch {
            failedCount += 1;
            results.push({
              userId: user.id,
              userName: user.name,
              folderId: folder.id,
              folderPath: folder.path,
              status: 'FAILED',
              message: 'Failed to update assignment record',
            });
          }
        }
      }
    });

    // Record all affected employee-folder pairs in a single sanitized batch
    await recordDriveActivityLogsBatch(
      pendingLogs.map((logItem) => ({
        workspaceId: WORKSPACE_ID,
        actorId: admin.id,
        action: logItem.action,
        clientId: logItem.clientId,
        folderId: logItem.folderId,
        targetLabel: `${logItem.folderPath} (${logItem.userName})`,
        metadata: {
          targetUserId: logItem.userId,
          targetUserName: logItem.userName,
          mode,
        },
      }))
    );

    return {
      ok: true,
      data: {
        mode,
        succeededCount,
        skippedCount,
        failedCount,
        results,
      },
    };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}

export async function bulkRevokePermissionsAction(
  rawInput: unknown
): Promise<ActionResult<BulkOperationExecutionResultDTO>> {
  const parsed = bulkRevokeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid bulk revoke payload.',
    };
  }
  return bulkUpdatePermissionsAction({
    mode: 'REVOKE',
    userIds: parsed.data.userIds,
    folderIds: parsed.data.folderIds,
  });
}
