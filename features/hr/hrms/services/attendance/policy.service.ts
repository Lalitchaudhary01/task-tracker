import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import type { AuthUser } from '@/lib/rbac';
import { HRMS_DEFAULT_POLICY } from '../../config';
import type { HrmsPolicySettingsDTO } from '../../types';

function serializePolicy(row: {
  id: string;
  workspaceId: string;
  officeName: string;
  officeLatitude: number;
  officeLongitude: number;
  geofenceRadiusMeters: number;
  enforceGeofence: boolean;
  requireFaceVerification: boolean;
  shiftStartTime: string;
  shiftEndTime: string;
  lateGraceMinutes: number;
  requiredDailyHours: number;
  halfDayHoursThreshold: number;
  workingDaysCsv: string;
  defaultClQuota: number;
  defaultSlQuota: number;
  defaultElQuota: number;
  defaultCompOffQuota: number;
  faceMatchThreshold: number;
  timezone: string;
  updatedAt: Date;
}): HrmsPolicySettingsDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    officeName: row.officeName,
    officeLatitude: row.officeLatitude,
    officeLongitude: row.officeLongitude,
    geofenceRadiusMeters: row.geofenceRadiusMeters,
    enforceGeofence: row.enforceGeofence,
    requireFaceVerification: row.requireFaceVerification,
    shiftStartTime: row.shiftStartTime,
    shiftEndTime: row.shiftEndTime,
    lateGraceMinutes: row.lateGraceMinutes,
    requiredDailyHours: row.requiredDailyHours,
    halfDayHoursThreshold: row.halfDayHoursThreshold,
    workingDaysCsv: row.workingDaysCsv,
    defaultClQuota: row.defaultClQuota,
    defaultSlQuota: row.defaultSlQuota,
    defaultElQuota: row.defaultElQuota,
    defaultCompOffQuota: row.defaultCompOffQuota,
    faceMatchThreshold: row.faceMatchThreshold,
    timezone: row.timezone,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getOrInitHrmsPolicy(
  workspaceId: string
): Promise<HrmsPolicySettingsDTO> {
  const row = await prisma.hrmsPolicySettings.upsert({
    where: { workspaceId },
    update: {},
    create: {
      workspaceId,
      officeName: HRMS_DEFAULT_POLICY.officeName,
      officeLatitude: HRMS_DEFAULT_POLICY.officeLatitude,
      officeLongitude: HRMS_DEFAULT_POLICY.officeLongitude,
      geofenceRadiusMeters: HRMS_DEFAULT_POLICY.geofenceRadiusMeters,
      enforceGeofence: HRMS_DEFAULT_POLICY.enforceGeofence,
      requireFaceVerification: HRMS_DEFAULT_POLICY.requireFaceVerification,
      shiftStartTime: HRMS_DEFAULT_POLICY.shiftStartTime,
      shiftEndTime: HRMS_DEFAULT_POLICY.shiftEndTime,
      lateGraceMinutes: HRMS_DEFAULT_POLICY.lateGraceMinutes,
      requiredDailyHours: HRMS_DEFAULT_POLICY.requiredDailyHours,
      halfDayHoursThreshold: HRMS_DEFAULT_POLICY.halfDayHoursThreshold,
      workingDaysCsv: HRMS_DEFAULT_POLICY.workingDaysCsv,
      defaultClQuota: HRMS_DEFAULT_POLICY.defaultClQuota,
      defaultSlQuota: HRMS_DEFAULT_POLICY.defaultSlQuota,
      defaultElQuota: HRMS_DEFAULT_POLICY.defaultElQuota,
      defaultCompOffQuota: HRMS_DEFAULT_POLICY.defaultCompOffQuota,
      faceMatchThreshold: HRMS_DEFAULT_POLICY.faceMatchThreshold,
      timezone: HRMS_DEFAULT_POLICY.timezone,
    },
  });
  return serializePolicy(row);
}

export async function updateHrmsPolicy(
  actor: AuthUser,
  workspaceId: string,
  input: Omit<HrmsPolicySettingsDTO, 'id' | 'workspaceId' | 'timezone' | 'updatedAt'>
): Promise<HrmsPolicySettingsDTO> {
  const updated = await prisma.hrmsPolicySettings.upsert({
    where: { workspaceId },
    update: {
      officeName: input.officeName,
      officeLatitude: input.officeLatitude,
      officeLongitude: input.officeLongitude,
      geofenceRadiusMeters: input.geofenceRadiusMeters,
      enforceGeofence: input.enforceGeofence,
      requireFaceVerification: input.requireFaceVerification,
      shiftStartTime: input.shiftStartTime,
      shiftEndTime: input.shiftEndTime,
      lateGraceMinutes: input.lateGraceMinutes,
      requiredDailyHours: input.requiredDailyHours,
      halfDayHoursThreshold: input.halfDayHoursThreshold,
      workingDaysCsv: input.workingDaysCsv.toUpperCase(),
      defaultClQuota: input.defaultClQuota,
      defaultSlQuota: input.defaultSlQuota,
      defaultElQuota: input.defaultElQuota,
      defaultCompOffQuota: input.defaultCompOffQuota,
      faceMatchThreshold: input.faceMatchThreshold,
      updatedById: actor.id,
    },
    create: {
      workspaceId,
      officeName: input.officeName,
      officeLatitude: input.officeLatitude,
      officeLongitude: input.officeLongitude,
      geofenceRadiusMeters: input.geofenceRadiusMeters,
      enforceGeofence: input.enforceGeofence,
      requireFaceVerification: input.requireFaceVerification,
      shiftStartTime: input.shiftStartTime,
      shiftEndTime: input.shiftEndTime,
      lateGraceMinutes: input.lateGraceMinutes,
      requiredDailyHours: input.requiredDailyHours,
      halfDayHoursThreshold: input.halfDayHoursThreshold,
      workingDaysCsv: input.workingDaysCsv.toUpperCase(),
      defaultClQuota: input.defaultClQuota,
      defaultSlQuota: input.defaultSlQuota,
      defaultElQuota: input.defaultElQuota,
      defaultCompOffQuota: input.defaultCompOffQuota,
      faceMatchThreshold: input.faceMatchThreshold,
      timezone: HRMS_DEFAULT_POLICY.timezone,
      updatedById: actor.id,
    },
  });

  await recordAuditLog({
    actor,
    action: 'HRMS_POLICY_UPDATED',
    targetType: 'HRMS_SETTINGS',
    targetId: workspaceId,
    targetLabel: `HRMS Policy (${input.officeName})`,
    metadata: {
      geofenceRadiusMeters: input.geofenceRadiusMeters,
      enforceGeofence: input.enforceGeofence,
      requireFaceVerification: input.requireFaceVerification,
      shiftStartTime: input.shiftStartTime,
      shiftEndTime: input.shiftEndTime,
    },
  });

  return serializePolicy(updated);
}
