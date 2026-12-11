import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import {
  BIOMETRIC_CONSENT_DISCLOSURE,
  BIOMETRIC_CONSENT_POLICY_VERSION,
  BIOMETRIC_LIMITS,
} from '../../config';
import {
  matchFaceDescriptors,
  normalizeDescriptor,
  type FaceMatchResult,
} from '../../utils/faceMatcher';
import {
  decryptBiometricDescriptors,
  encryptBiometricDescriptors,
} from '../../utils/biometricCrypto';
import {
  isBiometricSnapshotStorageConfigured,
  removeBiometricSnapshotPrivate,
  storeBiometricSnapshotPrivate,
} from '../../utils/biometricStorage';
import { buildPaginatedResponse, normalizePagination } from '../../utils/pagination';
import type {
  BiometricRosterResponseDTO,
  BiometricStatusDTO,
} from '../../types';

function serializeBiometricStatus(emp: {
  id: string;
  name: string;
  employeeCode: string | null;
  loginRole: string;
  role: { name: string } | null;
  department: { name: string } | null;
  biometricProfile: {
    descriptorCount: number;
    modelVersion: string;
    encryptionKeyVersion: string;
    enrolledAt: Date;
    isActive: boolean;
    referenceSnapshotUrl: string;
    snapshotStorageKey: string;
    snapshotStorageProvider: string;
    consentAccepted: boolean;
    consentAcceptedAt: Date | null;
    consentPolicyVersion: string;
    consentWithdrawnAt: Date | null;
    enrolledBy: { name: string } | null;
  } | null;
}): BiometricStatusDTO {
  const profile = emp.biometricProfile;
  const enrolled = Boolean(
    profile &&
      profile.isActive &&
      profile.descriptorCount > 0 &&
      profile.consentAccepted &&
      !profile.consentWithdrawnAt
  );

  return {
    userId: emp.id,
    employeeName: emp.name,
    employeeCode: emp.employeeCode,
    departmentName: emp.department?.name ?? null,
    roleName: emp.role?.name || emp.loginRole || 'Employee',
    enrolled,
    descriptorCount: enrolled ? profile!.descriptorCount : 0,
    modelVersion: profile?.modelVersion ?? 'vladmandic-face-api-128d',
    encryptionKeyVersion: profile?.encryptionKeyVersion ?? 'v1',
    enrolledAt: enrolled ? profile!.enrolledAt.toISOString() : null,
    enrolledByName: profile?.enrolledBy?.name ?? null,
    hasReferenceSnapshot: Boolean(
      enrolled && (profile?.snapshotStorageKey || profile?.referenceSnapshotUrl)
    ),
    snapshotStorageProvider:
      profile?.snapshotStorageProvider ||
      (profile?.snapshotStorageKey ? 'LOCAL_PRIVATE' : 'NONE'),
    snapshotStorageConfigured: isBiometricSnapshotStorageConfigured(),
    consentAccepted: Boolean(profile?.consentAccepted && !profile?.consentWithdrawnAt),
    consentAcceptedAt: profile?.consentAcceptedAt
      ? profile.consentAcceptedAt.toISOString()
      : null,
    consentPolicyVersion:
      profile?.consentPolicyVersion || BIOMETRIC_CONSENT_POLICY_VERSION,
    consentWithdrawnAt: profile?.consentWithdrawnAt
      ? profile.consentWithdrawnAt.toISOString()
      : null,
    consentDisclosure: BIOMETRIC_CONSENT_DISCLOSURE,
    securityNote: BIOMETRIC_LIMITS.securityNotice,
  };
}

const BIOMETRIC_STATUS_SELECT = {
  id: true,
  name: true,
  employeeCode: true,
  loginRole: true,
  role: { select: { name: true } },
  department: { select: { name: true } },
  biometricProfile: {
    select: {
      descriptorCount: true,
      modelVersion: true,
      encryptionKeyVersion: true,
      enrolledAt: true,
      isActive: true,
      referenceSnapshotUrl: true,
      snapshotStorageKey: true,
      snapshotStorageProvider: true,
      consentAccepted: true,
      consentAcceptedAt: true,
      consentPolicyVersion: true,
      consentWithdrawnAt: true,
      enrolledBy: { select: { name: true } },
    },
  },
} as const;

/** Pure policy guard ensuring enrollment never bypasses explicit employee consent. */
export function assertBiometricConsentAccepted(profile: {
  consentAccepted?: boolean;
  consentWithdrawnAt?: Date | null;
} | null): void {
  if (!profile || !profile.consentAccepted || profile.consentWithdrawnAt) {
    throw new AuthError(
      'Biometric consent is required before enrollment. The employee must review and accept the biometric privacy notice first.',
      403
    );
  }
}

/**
 * Queries isolated biometric status metadata ONLY — never returns raw or encrypted face descriptors or snapshot binaries.
 */
export async function getEmployeeBiometricStatus(
  workspaceId: string,
  userId: string
): Promise<BiometricStatusDTO> {
  const employee = await prisma.user.findFirst({
    where: { id: userId, workspaceId, deletedAt: null },
    select: BIOMETRIC_STATUS_SELECT,
  });

  if (!employee) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }

  return serializeBiometricStatus(employee);
}

export async function listWorkspaceBiometricStatuses(params: {
  workspaceId: string;
  departmentId?: string;
  search?: string;
  enrollmentStatus?: 'ALL' | 'COMPLETED' | 'PENDING';
  page?: number;
  pageSize?: number;
}): Promise<BiometricRosterResponseDTO> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: params.page,
    pageSize: params.pageSize,
  });

  const enrolledCondition = {
    biometricProfile: {
      is: {
        isActive: true,
        descriptorCount: { gt: 0 },
        consentAccepted: true,
        consentWithdrawnAt: null,
      },
    },
  };

  const baseWhere = {
    workspaceId: params.workspaceId,
    deletedAt: null,
    status: 'ACTIVE' as const,
    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(params.search?.trim()
      ? {
          OR: [
            { name: { contains: params.search.trim(), mode: 'insensitive' as const } },
            { employeeCode: { contains: params.search.trim(), mode: 'insensitive' as const } },
            { email: { contains: params.search.trim(), mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const where =
    params.enrollmentStatus === 'COMPLETED'
      ? { ...baseWhere, ...enrolledCondition }
      : params.enrollmentStatus === 'PENDING'
        ? { ...baseWhere, NOT: enrolledCondition }
        : baseWhere;

  const workspaceBaseWhere = {
    workspaceId: params.workspaceId,
    deletedAt: null,
    status: 'ACTIVE' as const,
  };

  const [total, employees, totalWorkspaceCount, completedWorkspaceCount] =
    await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: BIOMETRIC_STATUS_SELECT,
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      prisma.user.count({ where: workspaceBaseWhere }),
      prisma.user.count({ where: { ...workspaceBaseWhere, ...enrolledCondition } }),
    ]);

  return {
    ...buildPaginatedResponse({
      items: employees.map(serializeBiometricStatus),
      total,
      page,
      pageSize,
    }),
    summary: {
      totalCount: totalWorkspaceCount,
      completedCount: completedWorkspaceCount,
      pendingCount: Math.max(0, totalWorkspaceCount - completedWorkspaceCount),
    },
  };
}

export async function acceptEmployeeBiometricConsent(params: {
  actor: AuthUser;
  workspaceId: string;
  policyVersion?: string;
}): Promise<BiometricStatusDTO> {
  const version = params.policyVersion?.trim() || BIOMETRIC_CONSENT_POLICY_VERSION;
  const now = new Date();

  await prisma.employeeBiometric.upsert({
    where: { userId: params.actor.id },
    update: {
      workspaceId: params.workspaceId,
      consentAccepted: true,
      consentAcceptedAt: now,
      consentPolicyVersion: version,
      consentWithdrawnAt: null,
    },
    create: {
      workspaceId: params.workspaceId,
      userId: params.actor.id,
      consentAccepted: true,
      consentAcceptedAt: now,
      consentPolicyVersion: version,
      isActive: false,
    },
  });

  await recordAuditLog({
    actor: params.actor,
    action: 'BIOMETRIC_CONSENT_ACCEPTED',
    targetType: 'EMPLOYEE_BIOMETRIC',
    targetId: params.actor.id,
    targetLabel: params.actor.name,
    metadata: { policyVersion: version },
  });

  return getEmployeeBiometricStatus(params.workspaceId, params.actor.id);
}

export async function withdrawEmployeeBiometricConsent(params: {
  actor: AuthUser;
  workspaceId: string;
  targetUserId: string;
}): Promise<BiometricStatusDTO> {
  const targetUser = await prisma.user.findFirst({
    where: { id: params.targetUserId, workspaceId: params.workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      biometricProfile: { select: { snapshotStorageKey: true } },
    },
  });
  if (!targetUser) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }

  const now = new Date();
  const previousSnapshotKey = targetUser.biometricProfile?.snapshotStorageKey ?? '';

  await prisma.employeeBiometric.upsert({
    where: { userId: targetUser.id },
    update: {
      descriptorsJson: '[]',
      descriptorsEncrypted: '',
      descriptorCount: 0,
      referenceSnapshotUrl: '',
      snapshotStorageKey: '',
      snapshotStorageProvider: '',
      snapshotChecksum: '',
      snapshotMimeType: '',
      snapshotSizeBytes: 0,
      consentAccepted: false,
      consentWithdrawnAt: now,
      isActive: false,
    },
    create: {
      workspaceId: params.workspaceId,
      userId: targetUser.id,
      consentAccepted: false,
      consentWithdrawnAt: now,
      isActive: false,
    },
  });

  if (previousSnapshotKey) {
    await removeBiometricSnapshotPrivate(previousSnapshotKey);
  }

  await recordAuditLog({
    actor: params.actor,
    action: 'BIOMETRIC_CONSENT_WITHDRAWN',
    targetType: 'EMPLOYEE_BIOMETRIC',
    targetId: targetUser.id,
    targetLabel: targetUser.name,
  });

  return getEmployeeBiometricStatus(params.workspaceId, targetUser.id);
}

async function prepareBiometricEnrollmentPayload(params: {
  workspaceId: string;
  userId: string;
  descriptors: number[][];
  referenceSnapshotDataUrl?: string;
}) {
  const normalizedList: number[][] = [];
  for (const raw of params.descriptors.slice(0, BIOMETRIC_LIMITS.maxStoredDescriptors)) {
    const norm = normalizeDescriptor(raw);
    if (!norm) {
      throw new AuthError(
        'All face descriptors must contain 128 finite numeric features.',
        400
      );
    }
    normalizedList.push(norm);
  }

  if (normalizedList.length === 0) {
    throw new AuthError('At least one valid face descriptor sample is required.', 400);
  }

  const encryptedEnvelope = encryptBiometricDescriptors(normalizedList);

  let snapshotMeta: {
    storageKey: string;
    storageProvider: string;
    checksumSha256: string;
    mimeType: string;
    sizeBytes: number;
  } | null = null;

  if (params.referenceSnapshotDataUrl) {
    snapshotMeta = await storeBiometricSnapshotPrivate({
      workspaceId: params.workspaceId,
      userId: params.userId,
      dataUrl: params.referenceSnapshotDataUrl,
    });
  }

  return { normalizedList, encryptedEnvelope, snapshotMeta };
}

/**
 * Strictly one-time self-registration for an employee who does not yet have an active biometric profile.
 * Once enrolled, employees cannot overwrite their own template; HR/Admin reset is required.
 */
export async function registerMyFirstFaceBiometrics(params: {
  actor: AuthUser;
  workspaceId: string;
  descriptors: number[][];
  acceptConsent: true;
  referenceSnapshotDataUrl?: string;
}): Promise<BiometricStatusDTO> {
  if (!params.acceptConsent) {
    throw new AuthError(
      'Biometric consent must be accepted before registering your face.',
      400
    );
  }

  const targetUser = await prisma.user.findFirst({
    where: { id: params.actor.id, workspaceId: params.workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      biometricProfile: {
        select: {
          isActive: true,
          descriptorCount: true,
          consentAccepted: true,
          consentWithdrawnAt: true,
          snapshotStorageKey: true,
        },
      },
    },
  });
  if (!targetUser) {
    throw new AuthError('Employee not found in workspace.', 404);
  }

  const existing = targetUser.biometricProfile;
  const alreadyEnrolled = Boolean(
    existing &&
      existing.isActive &&
      existing.descriptorCount > 0 &&
      existing.consentAccepted &&
      !existing.consentWithdrawnAt
  );
  if (alreadyEnrolled) {
    throw new AuthError(
      'Your face biometric profile is already registered. Only HR/Admin can reset or re-enroll your face.',
      409
    );
  }

  const { normalizedList, encryptedEnvelope, snapshotMeta } =
    await prepareBiometricEnrollmentPayload({
      workspaceId: params.workspaceId,
      userId: targetUser.id,
      descriptors: params.descriptors,
      referenceSnapshotDataUrl: params.referenceSnapshotDataUrl,
    });

  const oldSnapshotKey = existing?.snapshotStorageKey ?? '';
  const now = new Date();

  try {
    await prisma.employeeBiometric.upsert({
      where: { userId: targetUser.id },
      update: {
        workspaceId: params.workspaceId,
        enrolledById: targetUser.id,
        descriptorsJson: '[]',
        descriptorsEncrypted: encryptedEnvelope,
        encryptionKeyVersion: 'v1',
        descriptorCount: normalizedList.length,
        referenceSnapshotUrl: '',
        ...(snapshotMeta
          ? {
              snapshotStorageKey: snapshotMeta.storageKey,
              snapshotStorageProvider: snapshotMeta.storageProvider,
              snapshotChecksum: snapshotMeta.checksumSha256,
              snapshotMimeType: snapshotMeta.mimeType,
              snapshotSizeBytes: snapshotMeta.sizeBytes,
            }
          : {}),
        consentAccepted: true,
        consentAcceptedAt: now,
        consentPolicyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
        consentWithdrawnAt: null,
        isActive: true,
        enrolledAt: now,
      },
      create: {
        workspaceId: params.workspaceId,
        userId: targetUser.id,
        enrolledById: targetUser.id,
        descriptorsJson: '[]',
        descriptorsEncrypted: encryptedEnvelope,
        encryptionKeyVersion: 'v1',
        descriptorCount: normalizedList.length,
        referenceSnapshotUrl: '',
        ...(snapshotMeta
          ? {
              snapshotStorageKey: snapshotMeta.storageKey,
              snapshotStorageProvider: snapshotMeta.storageProvider,
              snapshotChecksum: snapshotMeta.checksumSha256,
              snapshotMimeType: snapshotMeta.mimeType,
              snapshotSizeBytes: snapshotMeta.sizeBytes,
            }
          : {}),
        consentAccepted: true,
        consentAcceptedAt: now,
        consentPolicyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
        consentWithdrawnAt: null,
        isActive: true,
        enrolledAt: now,
      },
    });
  } catch (err) {
    if (snapshotMeta) {
      await removeBiometricSnapshotPrivate(snapshotMeta.storageKey);
    }
    throw err;
  }

  if (snapshotMeta && oldSnapshotKey && oldSnapshotKey !== snapshotMeta.storageKey) {
    await removeBiometricSnapshotPrivate(oldSnapshotKey);
  }

  await recordAuditLog({
    actor: params.actor,
    action: 'BIOMETRIC_FACE_SELF_ENROLLED',
    targetType: 'EMPLOYEE_BIOMETRIC',
    targetId: targetUser.id,
    targetLabel: targetUser.name,
    metadata: {
      sampleCount: normalizedList.length,
      policyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
      encrypted: true,
      hasPrivateSnapshot: Boolean(snapshotMeta),
    },
  });

  return getEmployeeBiometricStatus(params.workspaceId, targetUser.id);
}

export async function enrollEmployeeBiometrics(params: {
  actor: AuthUser;
  workspaceId: string;
  targetUserId: string;
  descriptors: number[][];
  referenceSnapshotDataUrl?: string;
}): Promise<BiometricStatusDTO> {
  const targetUser = await prisma.user.findFirst({
    where: { id: params.targetUserId, workspaceId: params.workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      biometricProfile: {
        select: {
          consentAccepted: true,
          consentWithdrawnAt: true,
          snapshotStorageKey: true,
        },
      },
    },
  });
  if (!targetUser) {
    throw new AuthError('Target employee not found in workspace.', 404);
  }

  const hadPriorConsent = Boolean(
    targetUser.biometricProfile?.consentAccepted &&
      !targetUser.biometricProfile?.consentWithdrawnAt
  );

  const { normalizedList, encryptedEnvelope, snapshotMeta } =
    await prepareBiometricEnrollmentPayload({
      workspaceId: params.workspaceId,
      userId: targetUser.id,
      descriptors: params.descriptors,
      referenceSnapshotDataUrl: params.referenceSnapshotDataUrl,
    });

  const oldSnapshotKey = targetUser.biometricProfile?.snapshotStorageKey ?? '';
  const now = new Date();
  const consentFields = hadPriorConsent
    ? { consentWithdrawnAt: null }
    : {
        consentAccepted: true,
        consentAcceptedAt: now,
        consentPolicyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
        consentWithdrawnAt: null,
      };

  const sharedPayload = {
    workspaceId: params.workspaceId,
    enrolledById: params.actor.id,
    descriptorsJson: '[]', // Never store plaintext descriptors on new/updated enrollments
    descriptorsEncrypted: encryptedEnvelope,
    encryptionKeyVersion: 'v1',
    descriptorCount: normalizedList.length,
    referenceSnapshotUrl: '', // Deprecated inline base64 column always cleared
    ...(snapshotMeta
      ? {
          snapshotStorageKey: snapshotMeta.storageKey,
          snapshotStorageProvider: snapshotMeta.storageProvider,
          snapshotChecksum: snapshotMeta.checksumSha256,
          snapshotMimeType: snapshotMeta.mimeType,
          snapshotSizeBytes: snapshotMeta.sizeBytes,
        }
      : {}),
    ...consentFields,
    isActive: true,
    enrolledAt: now,
  };

  try {
    await prisma.employeeBiometric.upsert({
      where: { userId: targetUser.id },
      update: sharedPayload,
      create: {
        userId: targetUser.id,
        ...sharedPayload,
      },
    });
  } catch (err) {
    if (snapshotMeta) {
      await removeBiometricSnapshotPrivate(snapshotMeta.storageKey);
    }
    throw err;
  }

  if (snapshotMeta && oldSnapshotKey && oldSnapshotKey !== snapshotMeta.storageKey) {
    await removeBiometricSnapshotPrivate(oldSnapshotKey);
  }

  await recordAuditLog({
    actor: params.actor,
    action: 'BIOMETRIC_FACE_ENROLLED',
    targetType: 'EMPLOYEE_BIOMETRIC',
    targetId: targetUser.id,
    targetLabel: targetUser.name,
    metadata: {
      sampleCount: normalizedList.length,
      encrypted: true,
      hasPrivateSnapshot: Boolean(snapshotMeta),
      adminDirectEnrollment: !hadPriorConsent,
    },
  });

  return getEmployeeBiometricStatus(params.workspaceId, targetUser.id);
}

export async function resetEmployeeBiometrics(params: {
  actor: AuthUser;
  workspaceId: string;
  targetUserId: string;
}): Promise<BiometricStatusDTO> {
  const targetUser = await prisma.user.findFirst({
    where: { id: params.targetUserId, workspaceId: params.workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      biometricProfile: { select: { snapshotStorageKey: true } },
    },
  });
  if (!targetUser) {
    throw new AuthError('Employee not found in workspace.', 404);
  }

  const oldSnapshotKey = targetUser.biometricProfile?.snapshotStorageKey ?? '';

  await prisma.employeeBiometric.updateMany({
    where: { userId: targetUser.id, workspaceId: params.workspaceId },
    data: {
      descriptorsJson: '[]',
      descriptorsEncrypted: '',
      descriptorCount: 0,
      referenceSnapshotUrl: '',
      snapshotStorageKey: '',
      snapshotStorageProvider: '',
      snapshotChecksum: '',
      snapshotMimeType: '',
      snapshotSizeBytes: 0,
      isActive: false,
    },
  });

  if (oldSnapshotKey) {
    await removeBiometricSnapshotPrivate(oldSnapshotKey);
  }

  await recordAuditLog({
    actor: params.actor,
    action: 'BIOMETRIC_FACE_RESET',
    targetType: 'EMPLOYEE_BIOMETRIC',
    targetId: targetUser.id,
    targetLabel: targetUser.name,
  });

  return getEmployeeBiometricStatus(params.workspaceId, targetUser.id);
}

/**
 * Retention purge invoked cleanly during employee offboarding completion.
 * Preserves unrelated AttendanceRecord and LeaveRequest history.
 */
export async function purgeEmployeeBiometricsInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    workspaceId: string;
    employeeId: string;
  }
): Promise<{ purgedCount: number; snapshotStorageKeys: string[] }> {
  const existing = await tx.employeeBiometric.findMany({
    where: {
      workspaceId: params.workspaceId,
      userId: params.employeeId,
    },
    select: { id: true, snapshotStorageKey: true },
  });

  if (existing.length === 0) {
    return { purgedCount: 0, snapshotStorageKeys: [] };
  }

  const keys = existing
    .map((e) => e.snapshotStorageKey)
    .filter((k): k is string => Boolean(k));

  const res = await tx.employeeBiometric.updateMany({
    where: {
      workspaceId: params.workspaceId,
      userId: params.employeeId,
    },
    data: {
      descriptorsJson: '[]',
      descriptorsEncrypted: '',
      descriptorCount: 0,
      referenceSnapshotUrl: '',
      snapshotStorageKey: '',
      snapshotStorageProvider: '',
      snapshotChecksum: '',
      snapshotMimeType: '',
      snapshotSizeBytes: 0,
      consentAccepted: false,
      consentWithdrawnAt: new Date(),
      isActive: false,
    },
  });

  return { purgedCount: res.count, snapshotStorageKeys: keys };
}

/**
 * Internal server-only verification helper.
 * Never returns stored descriptors to any caller.
 */
export async function verifyUserFaceDescriptorServerSide(params: {
  workspaceId: string;
  userId: string;
  candidateDescriptor: number[];
  threshold: number;
}): Promise<{ enrolled: boolean; result: FaceMatchResult | null }> {
  const record = await prisma.employeeBiometric.findFirst({
    where: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      isActive: true,
      consentAccepted: true,
      consentWithdrawnAt: null,
    },
    select: {
      descriptorsJson: true,
      descriptorsEncrypted: true,
      descriptorCount: true,
    },
  });

  if (!record || record.descriptorCount === 0) {
    return { enrolled: false, result: null };
  }

  const stored = decryptBiometricDescriptors({
    descriptorsEncrypted: record.descriptorsEncrypted,
    legacyPlaintextJson: record.descriptorsJson,
  });
  if (stored.length === 0) {
    return { enrolled: false, result: null };
  }

  const result = matchFaceDescriptors(
    params.candidateDescriptor,
    stored,
    params.threshold
  );
  return { enrolled: true, result };
}
