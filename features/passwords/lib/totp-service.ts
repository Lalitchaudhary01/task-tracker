import { prisma as defaultPrisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/password';
import { recordVaultAuditEvent } from './audit';
import { computeLockoutDurationMs } from './session';
import {
  buildPurposeChallengeHash,
  buildTotpOtpAuthUri,
  decryptTotpSecretForUser,
  encryptTotpSecretForUser,
  generateChallengeNonce,
  generateServerTotpSecretBase32,
  generateTotpQrDataUrl,
  generateTotpRecoveryCodes,
  hashTotpRecoveryCode,
  inspectTotpEncryptionConfig,
  TOTP_ALGORITHM,
  TOTP_CHALLENGE_TTL_SECONDS,
  TOTP_CLOCK_SKEW_WINDOW,
  TOTP_DIGITS,
  TOTP_ISSUER,
  TOTP_PERIOD_SECONDS,
  TOTP_RECOVERY_CODE_COUNT,
  verifyTotpRecoveryCode,
  verifyTotpToken,
} from './totp-server';
import type {
  TotpEnableConfirmDTO,
  TotpEnrollmentSetupDTO,
  TotpSecurityStatusDTO,
} from '../types';

export type TotpDbClient = typeof defaultPrisma;

export interface ServiceResult<T> {
  ok: true;
  data: T;
}

export interface ServiceError {
  ok: false;
  error: string;
  lockedUntil?: string | null;
}

export type TotpServiceResult<T> = ServiceResult<T> | ServiceError;

const PENDING_ENROLLMENT_TTL_MS = 10 * 60 * 1000;
const ENROLL_CHALLENGE_TTL_SECONDS = 600;

function formatLockoutMessage(lockedUntil: Date): string {
  const secs = Math.max(
    1,
    Math.ceil((lockedUntil.getTime() - Date.now()) / 1000)
  );
  return `Too many failed verification attempts. Try again in ${secs}s.`;
}

async function recordFailedTotpAttempt(params: {
  db: TotpDbClient;
  totpId: string;
  currentFailed: number;
  userId: string;
  workspaceId: string;
  reason: string;
  challengeId?: string;
}): Promise<{ lockedUntil: Date | null }> {
  const nextFailed = params.currentFailed + 1;
  const lockoutMs = computeLockoutDurationMs(nextFailed);
  const lockedUntil = lockoutMs ? new Date(Date.now() + lockoutMs) : null;

  await params.db.userTotpSecurity.update({
    where: { id: params.totpId },
    data: {
      failedAttempts: nextFailed,
      lockedUntil,
    },
  });

  if (params.challengeId) {
    await params.db.vaultTotpChallenge.updateMany({
      where: {
        id: params.challengeId,
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
      },
      data: { attempts: { increment: 1 } },
    });
  }

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_VERIFIED_FAILED',
    targetId: params.totpId,
    metadata: {
      reason: params.reason,
      failedAttempts: nextFailed,
      locked: Boolean(lockedUntil),
    },
  });

  return { lockedUntil };
}

export async function getTotpSecurityStatusService(params: {
  userId: string;
  workspaceId: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
}): Promise<TotpSecurityStatusDTO> {
  const db = params.db ?? defaultPrisma;
  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);

  const row = await db.userTotpSecurity.findUnique({
    where: { userId: params.userId },
    include: {
      recoveryCodes: {
        select: { usedAt: true },
      },
    },
  });

  const matchingWorkspaceRow =
    row && row.workspaceId === params.workspaceId ? row : null;

  const totalRecoveryCodes = matchingWorkspaceRow?.recoveryCodes.length ?? 0;
  const remainingRecoveryCodes =
    matchingWorkspaceRow?.recoveryCodes.filter((c) => c.usedAt === null)
      .length ?? 0;

  const now = new Date();
  const hasPendingEnrollment = Boolean(
    matchingWorkspaceRow?.pendingEncryptedSecret &&
      matchingWorkspaceRow?.pendingExpiresAt &&
      matchingWorkspaceRow.pendingExpiresAt > now
  );

  const lockedUntil =
    matchingWorkspaceRow?.lockedUntil &&
    matchingWorkspaceRow.lockedUntil > now
      ? matchingWorkspaceRow.lockedUntil.toISOString()
      : null;

  return {
    encryptionConfigured: encStatus.configured,
    configurationError: encStatus.reason ?? null,
    isEnabled: Boolean(matchingWorkspaceRow?.isEnabled),
    enrolledAt: matchingWorkspaceRow?.enrolledAt
      ? matchingWorkspaceRow.enrolledAt.toISOString()
      : null,
    lastVerifiedAt: matchingWorkspaceRow?.lastVerifiedAt
      ? matchingWorkspaceRow.lastVerifiedAt.toISOString()
      : null,
    remainingRecoveryCodes,
    totalRecoveryCodes,
    hasPendingEnrollment,
    pendingExpiresAt: hasPendingEnrollment
      ? matchingWorkspaceRow!.pendingExpiresAt!.toISOString()
      : null,
    lockedUntil,
  };
}

export async function beginTotpEnrollmentService(params: {
  userId: string;
  userEmail: string;
  workspaceId: string;
  authProof?: string;
  code?: string;
  recoveryCode?: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<TotpServiceResult<TotpEnrollmentSetupDTO>> {
  const db = params.db ?? defaultPrisma;
  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error:
        encStatus.reason ||
        'Authenticator MFA cannot be enabled because TOTP_ENCRYPTION_KEY is missing.',
    };
  }

  const account = await db.vaultAccount.findUnique({
    where: { userId: params.userId },
    select: { id: true, workspaceId: true, unlockProofHash: true },
  });
  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault account not found in this workspace.' };
  }

  const existing = await db.userTotpSecurity.findUnique({
    where: { userId: params.userId },
    include: {
      recoveryCodes: {
        where: { usedAt: null },
        select: { id: true, codeHash: true },
      },
    },
  });

  if (existing && existing.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Cross-workspace TOTP access denied.' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);
  if (existing?.lockedUntil && existing.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(existing.lockedUntil),
      lockedUntil: existing.lockedUntil.toISOString(),
    };
  }

  const isReenrollment = Boolean(existing?.isEnabled);
  if (isReenrollment && existing) {
    if (!params.authProof || (!params.code && !params.recoveryCode)) {
      return {
        ok: false,
        error:
          'Master Password, Secret Key, and current Authenticator OTP (or Recovery Code) are required to replace Authenticator.',
      };
    }

    if (!verifyPassword(params.authProof, account.unlockProofHash)) {
      const { lockedUntil } = await recordFailedTotpAttempt({
        db,
        totpId: existing.id,
        currentFailed: existing.failedAttempts,
        userId: params.userId,
        workspaceId: params.workspaceId,
        reason: 'REENROLL_INVALID_MASTER_PROOF',
      });
      return {
        ok: false,
        error: lockedUntil
          ? formatLockoutMessage(lockedUntil)
          : 'Master Password or Secret Key verification failed.',
        lockedUntil: lockedUntil?.toISOString() ?? null,
      };
    }

    if (params.code) {
      const decryptedSecret = decryptTotpSecretForUser({
        encryptedSecret: existing.encryptedSecret,
        secretIv: existing.secretIv,
        secretTag: existing.secretTag,
        userId: params.userId,
        workspaceId: params.workspaceId,
        encryptionKeyOverride: params.encryptionKeyOverride,
      });
      const res = verifyTotpToken({
        secretBase32: decryptedSecret,
        token: params.code,
        nowMs,
        window: TOTP_CLOCK_SKEW_WINDOW,
        lastAcceptedTimeStep: existing.lastAcceptedTimeStep,
      });
      if (!res.valid) {
        const { lockedUntil } = await recordFailedTotpAttempt({
          db,
          totpId: existing.id,
          currentFailed: existing.failedAttempts,
          userId: params.userId,
          workspaceId: params.workspaceId,
          reason: `REENROLL_${res.reason}`,
        });
        return {
          ok: false,
          error: lockedUntil
            ? formatLockoutMessage(lockedUntil)
            : res.reason === 'REPLAY_DETECTED'
              ? 'This 6-digit code was already used. Wait for the next 30-second code.'
              : 'Invalid or expired authenticator code.',
          lockedUntil: lockedUntil?.toISOString() ?? null,
        };
      }
      await db.userTotpSecurity.update({
        where: { id: existing.id },
        data: {
          lastAcceptedTimeStep: res.matchedStep,
          lastVerifiedAt: now,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
    } else if (params.recoveryCode) {
      const matchedCode = existing.recoveryCodes.find((rc) =>
        verifyTotpRecoveryCode(params.recoveryCode!, rc.codeHash)
      );
      if (!matchedCode) {
        const { lockedUntil } = await recordFailedTotpAttempt({
          db,
          totpId: existing.id,
          currentFailed: existing.failedAttempts,
          userId: params.userId,
          workspaceId: params.workspaceId,
          reason: 'REENROLL_INVALID_RECOVERY_CODE',
        });
        return {
          ok: false,
          error: lockedUntil
            ? formatLockoutMessage(lockedUntil)
            : 'Invalid or already used recovery code.',
          lockedUntil: lockedUntil?.toISOString() ?? null,
        };
      }
      const claimed = await db.userTotpRecoveryCode.updateMany({
        where: { id: matchedCode.id, userId: params.userId, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        return {
          ok: false,
          error: 'Recovery code has already been consumed.',
        };
      }
      await recordVaultAuditEvent({
        db,
        workspaceId: params.workspaceId,
        actorId: params.userId,
        eventType: 'TOTP_RECOVERY_CODE_USED',
        targetId: existing.id,
        metadata: { action: 'REENROLL' },
      });
    }
  }

  const secretBase32 = generateServerTotpSecretBase32();
  const encryptedPending = encryptTotpSecretForUser({
    secretBase32,
    userId: params.userId,
    workspaceId: params.workspaceId,
    encryptionKeyOverride: params.encryptionKeyOverride,
  });
  const pendingExpiresAt = new Date(nowMs + PENDING_ENROLLMENT_TTL_MS);

  const upserted = await db.userTotpSecurity.upsert({
    where: { userId: params.userId },
    create: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      isEnabled: false,
      pendingEncryptedSecret: encryptedPending.encryptedSecret,
      pendingSecretIv: encryptedPending.secretIv,
      pendingSecretTag: encryptedPending.secretTag,
      pendingExpiresAt,
    },
    update: {
      pendingEncryptedSecret: encryptedPending.encryptedSecret,
      pendingSecretIv: encryptedPending.secretIv,
      pendingSecretTag: encryptedPending.secretTag,
      pendingExpiresAt,
    },
  });

  const otpAuthUri = buildTotpOtpAuthUri({
    secretBase32,
    accountEmail: params.userEmail,
    issuer: TOTP_ISSUER,
  });
  const qrCodeDataUrl = await generateTotpQrDataUrl(otpAuthUri);

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_ENROLLMENT_STARTED',
    targetId: upserted.id,
    metadata: { isReenrollment },
  });

  return {
    ok: true,
    data: {
      manualSecret: secretBase32,
      otpAuthUri,
      qrCodeDataUrl,
      issuer: TOTP_ISSUER,
      accountEmail: params.userEmail,
      algorithm: TOTP_ALGORITHM,
      digits: TOTP_DIGITS,
      period: TOTP_PERIOD_SECONDS,
      pendingExpiresAt: pendingExpiresAt.toISOString(),
      isReenrollment,
    },
  };
}

export async function confirmTotpEnrollmentService(params: {
  userId: string;
  workspaceId: string;
  code: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<TotpServiceResult<TotpEnableConfirmDTO>> {
  const db = params.db ?? defaultPrisma;
  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error:
        encStatus.reason ||
        'Authenticator MFA cannot be enabled because TOTP_ENCRYPTION_KEY is missing.',
    };
  }

  const record = await db.userTotpSecurity.findUnique({
    where: { userId: params.userId },
  });

  if (!record || record.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Start Authenticator setup first.' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);
  if (record.lockedUntil && record.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(record.lockedUntil),
      lockedUntil: record.lockedUntil.toISOString(),
    };
  }

  if (
    !record.pendingEncryptedSecret ||
    !record.pendingSecretIv ||
    !record.pendingSecretTag ||
    !record.pendingExpiresAt ||
    record.pendingExpiresAt.getTime() <= nowMs
  ) {
    return {
      ok: false,
      error: 'Authenticator setup expired. Restart setup to generate a fresh QR code.',
    };
  }

  const pendingSecretBase32 = decryptTotpSecretForUser({
    encryptedSecret: record.pendingEncryptedSecret,
    secretIv: record.pendingSecretIv,
    secretTag: record.pendingSecretTag,
    userId: params.userId,
    workspaceId: params.workspaceId,
    encryptionKeyOverride: params.encryptionKeyOverride,
  });

  const verifyRes = verifyTotpToken({
    secretBase32: pendingSecretBase32,
    token: params.code,
    nowMs,
    window: TOTP_CLOCK_SKEW_WINDOW,
    lastAcceptedTimeStep: null,
  });

  if (!verifyRes.valid) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: record.id,
      currentFailed: record.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: `ENROLL_CONFIRM_${verifyRes.reason}`,
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : 'Verification code did not match. Check device clock and enter the latest 6-digit code.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  const wasAlreadyEnabled = record.isEnabled;
  const freshEncrypted = encryptTotpSecretForUser({
    secretBase32: pendingSecretBase32,
    userId: params.userId,
    workspaceId: params.workspaceId,
    encryptionKeyOverride: params.encryptionKeyOverride,
  });

  const rawRecoveryCodes = generateTotpRecoveryCodes(TOTP_RECOVERY_CODE_COUNT);
  const hashedRecoveryCodes = rawRecoveryCodes.map((c) =>
    hashTotpRecoveryCode(c)
  );

  await db.$transaction(async (tx) => {
    await tx.userTotpSecurity.update({
      where: { id: record.id },
      data: {
        isEnabled: true,
        encryptedSecret: freshEncrypted.encryptedSecret,
        secretIv: freshEncrypted.secretIv,
        secretTag: freshEncrypted.secretTag,
        algorithm: TOTP_ALGORITHM,
        digits: TOTP_DIGITS,
        period: TOTP_PERIOD_SECONDS,
        enrolledAt: now,
        lastVerifiedAt: now,
        lastAcceptedTimeStep: verifyRes.matchedStep,
        failedAttempts: 0,
        lockedUntil: null,
        pendingEncryptedSecret: '',
        pendingSecretIv: '',
        pendingSecretTag: '',
        pendingExpiresAt: null,
      },
    });

    await tx.userTotpRecoveryCode.deleteMany({
      where: { totpSecurityId: record.id },
    });

    await tx.userTotpRecoveryCode.createMany({
      data: hashedRecoveryCodes.map((codeHash) => ({
        totpSecurityId: record.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        codeHash,
      })),
    });
  });

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: wasAlreadyEnabled ? 'TOTP_REENROLLED' : 'TOTP_ENABLED',
    targetId: record.id,
    metadata: {
      recoveryCodesCount: rawRecoveryCodes.length,
      algorithm: TOTP_ALGORITHM,
      digits: TOTP_DIGITS,
      period: TOTP_PERIOD_SECONDS,
    },
  });

  return {
    ok: true,
    data: {
      enabled: true,
      enrolledAt: now.toISOString(),
      recoveryCodes: rawRecoveryCodes,
    },
  };
}

export async function verifyTotpChallengeAndConsumeService(params: {
  userId: string;
  workspaceId: string;
  challengeId: string;
  challengeTokenHash: string;
  code: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<
  TotpServiceResult<{ inactivityMinutes: number; matchedStep: number }>
> {
  const db = params.db ?? defaultPrisma;
  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error:
        encStatus.reason ||
        'Authenticator verification unavailable: TOTP_ENCRYPTION_KEY is missing.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [challenge, totpSec, account] = await Promise.all([
    db.vaultTotpChallenge.findUnique({
      where: { id: params.challengeId },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
    }),
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, inactivityMinutes: true },
    }),
  ]);

  if (
    !challenge ||
    challenge.userId !== params.userId ||
    challenge.workspaceId !== params.workspaceId ||
    challenge.challengeTokenHash !== params.challengeTokenHash ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= nowMs
  ) {
    return {
      ok: false,
      error: 'Verification session expired or invalid. Unlock with Master Password again.',
    };
  }

  if (
    !totpSec ||
    !totpSec.isEnabled ||
    totpSec.workspaceId !== params.workspaceId ||
    !account ||
    account.workspaceId !== params.workspaceId
  ) {
    return { ok: false, error: 'Authenticator is not active for this vault.' };
  }

  if (totpSec.lockedUntil && totpSec.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(totpSec.lockedUntil),
      lockedUntil: totpSec.lockedUntil.toISOString(),
    };
  }

  const secretBase32 = decryptTotpSecretForUser({
    encryptedSecret: totpSec.encryptedSecret,
    secretIv: totpSec.secretIv,
    secretTag: totpSec.secretTag,
    userId: params.userId,
    workspaceId: params.workspaceId,
    encryptionKeyOverride: params.encryptionKeyOverride,
  });

  const verifyRes = verifyTotpToken({
    secretBase32,
    token: params.code,
    nowMs,
    window: TOTP_CLOCK_SKEW_WINDOW,
    lastAcceptedTimeStep: totpSec.lastAcceptedTimeStep,
  });

  if (!verifyRes.valid) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: totpSec.id,
      currentFailed: totpSec.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: verifyRes.reason,
      challengeId: challenge.id,
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : verifyRes.reason === 'REPLAY_DETECTED'
          ? 'This 6-digit code was already used. Wait for the next 30-second code.'
          : 'Invalid or expired authenticator code.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  const committed = await db.$transaction(async (tx) => {
    const claimedChallenge = await tx.vaultTotpChallenge.updateMany({
      where: {
        id: challenge.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    if (claimedChallenge.count !== 1) {
      return { ok: false as const, error: 'Verification session already consumed.' };
    }

    const updatedTotp = await tx.userTotpSecurity.updateMany({
      where: {
        id: totpSec.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        OR: [
          { lastAcceptedTimeStep: null },
          { lastAcceptedTimeStep: { lt: verifyRes.matchedStep } },
        ],
      },
      data: {
        lastAcceptedTimeStep: verifyRes.matchedStep,
        lastVerifiedAt: now,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
    if (updatedTotp.count !== 1) {
      return {
        ok: false as const,
        error: 'This 6-digit code was already used. Wait for the next 30-second code.',
      };
    }

    return { ok: true as const };
  });

  if (!committed.ok) {
    await recordVaultAuditEvent({
      db,
      workspaceId: params.workspaceId,
      actorId: params.userId,
      eventType: 'TOTP_VERIFIED_FAILED',
      targetId: totpSec.id,
      metadata: { reason: 'CONCURRENT_OR_REPLAY_CONFLICT' },
    });
    return { ok: false, error: committed.error };
  }

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_VERIFIED_SUCCESS',
    targetId: totpSec.id,
    metadata: { clockSkewDelta: verifyRes.delta },
  });

  return {
    ok: true,
    data: {
      inactivityMinutes: account.inactivityMinutes,
      matchedStep: verifyRes.matchedStep,
    },
  };
}

export async function verifyRecoveryCodeChallengeAndConsumeService(params: {
  userId: string;
  workspaceId: string;
  challengeId: string;
  challengeTokenHash: string;
  recoveryCode: string;
  db?: TotpDbClient;
  nowMs?: number;
}): Promise<
  TotpServiceResult<{
    inactivityMinutes: number;
    remainingRecoveryCodes: number;
  }>
> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [challenge, totpSec, account] = await Promise.all([
    db.vaultTotpChallenge.findUnique({ where: { id: params.challengeId } }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
      include: {
        recoveryCodes: {
          where: { usedAt: null },
          select: { id: true, codeHash: true },
        },
      },
    }),
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, inactivityMinutes: true },
    }),
  ]);

  if (
    !challenge ||
    challenge.userId !== params.userId ||
    challenge.workspaceId !== params.workspaceId ||
    challenge.challengeTokenHash !== params.challengeTokenHash ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= nowMs
  ) {
    return {
      ok: false,
      error: 'Verification session expired or invalid. Unlock with Master Password again.',
    };
  }

  if (
    !totpSec ||
    !totpSec.isEnabled ||
    totpSec.workspaceId !== params.workspaceId ||
    !account ||
    account.workspaceId !== params.workspaceId
  ) {
    return { ok: false, error: 'Authenticator is not active for this vault.' };
  }

  if (totpSec.lockedUntil && totpSec.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(totpSec.lockedUntil),
      lockedUntil: totpSec.lockedUntil.toISOString(),
    };
  }

  const matched = totpSec.recoveryCodes.find((rc) =>
    verifyTotpRecoveryCode(params.recoveryCode, rc.codeHash)
  );

  if (!matched) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: totpSec.id,
      currentFailed: totpSec.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: 'INVALID_RECOVERY_CODE',
      challengeId: challenge.id,
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : 'Invalid or already used recovery code.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  const committed = await db.$transaction(async (tx) => {
    const claimedChallenge = await tx.vaultTotpChallenge.updateMany({
      where: {
        id: challenge.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    if (claimedChallenge.count !== 1) {
      return { ok: false as const, error: 'Verification session already consumed.' };
    }

    const claimedCode = await tx.userTotpRecoveryCode.updateMany({
      where: {
        id: matched.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        usedAt: null,
      },
      data: { usedAt: now },
    });
    if (claimedCode.count !== 1) {
      return {
        ok: false as const,
        error: 'Recovery code has already been used.',
      };
    }

    await tx.userTotpSecurity.update({
      where: { id: totpSec.id },
      data: {
        lastVerifiedAt: now,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    const remainingRecoveryCodes = await tx.userTotpRecoveryCode.count({
      where: {
        totpSecurityId: totpSec.id,
        usedAt: null,
      },
    });

    return { ok: true as const, remainingRecoveryCodes };
  });

  if (!committed.ok) {
    await recordVaultAuditEvent({
      db,
      workspaceId: params.workspaceId,
      actorId: params.userId,
      eventType: 'TOTP_VERIFIED_FAILED',
      targetId: totpSec.id,
      metadata: { reason: 'CONCURRENT_RECOVERY_CODE_CONFLICT' },
    });
    return { ok: false, error: committed.error };
  }

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_RECOVERY_CODE_USED',
    targetId: totpSec.id,
    metadata: { remainingRecoveryCodes: committed.remainingRecoveryCodes },
  });

  return {
    ok: true,
    data: {
      inactivityMinutes: account.inactivityMinutes,
      remainingRecoveryCodes: committed.remainingRecoveryCodes,
    },
  };
}

export async function regenerateRecoveryCodesService(params: {
  userId: string;
  workspaceId: string;
  authProof: string;
  code: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<TotpServiceResult<{ recoveryCodes: string[] }>> {
  const db = params.db ?? defaultPrisma;
  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error: encStatus.reason || 'TOTP_ENCRYPTION_KEY is not configured.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [account, totpSec] = await Promise.all([
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, unlockProofHash: true },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
    }),
  ]);

  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault account not found in this workspace.' };
  }
  if (
    !totpSec ||
    !totpSec.isEnabled ||
    totpSec.workspaceId !== params.workspaceId
  ) {
    return { ok: false, error: 'Authenticator MFA is not enabled.' };
  }
  if (totpSec.lockedUntil && totpSec.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(totpSec.lockedUntil),
      lockedUntil: totpSec.lockedUntil.toISOString(),
    };
  }

  if (!verifyPassword(params.authProof, account.unlockProofHash)) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: totpSec.id,
      currentFailed: totpSec.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: 'REGEN_INVALID_MASTER_PROOF',
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : 'Master Password or Secret Key verification failed.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  const secretBase32 = decryptTotpSecretForUser({
    encryptedSecret: totpSec.encryptedSecret,
    secretIv: totpSec.secretIv,
    secretTag: totpSec.secretTag,
    userId: params.userId,
    workspaceId: params.workspaceId,
    encryptionKeyOverride: params.encryptionKeyOverride,
  });

  const verifyRes = verifyTotpToken({
    secretBase32,
    token: params.code,
    nowMs,
    window: TOTP_CLOCK_SKEW_WINDOW,
    lastAcceptedTimeStep: totpSec.lastAcceptedTimeStep,
  });
  if (!verifyRes.valid) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: totpSec.id,
      currentFailed: totpSec.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: `REGEN_${verifyRes.reason}`,
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : verifyRes.reason === 'REPLAY_DETECTED'
          ? 'This 6-digit code was already used. Wait for the next 30-second code.'
          : 'Invalid or expired authenticator code.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  const rawRecoveryCodes = generateTotpRecoveryCodes(TOTP_RECOVERY_CODE_COUNT);
  const hashedRecoveryCodes = rawRecoveryCodes.map((c) =>
    hashTotpRecoveryCode(c)
  );

  await db.$transaction(async (tx) => {
    await tx.userTotpSecurity.update({
      where: { id: totpSec.id },
      data: {
        lastAcceptedTimeStep: verifyRes.matchedStep,
        lastVerifiedAt: now,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
    await tx.userTotpRecoveryCode.deleteMany({
      where: { totpSecurityId: totpSec.id },
    });
    await tx.userTotpRecoveryCode.createMany({
      data: hashedRecoveryCodes.map((codeHash) => ({
        totpSecurityId: totpSec.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        codeHash,
      })),
    });
  });

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_RECOVERY_CODES_REGENERATED',
    targetId: totpSec.id,
    metadata: { recoveryCodesCount: rawRecoveryCodes.length },
  });

  return { ok: true, data: { recoveryCodes: rawRecoveryCodes } };
}

export async function disableTotpService(params: {
  userId: string;
  workspaceId: string;
  authProof: string;
  code?: string;
  recoveryCode?: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<TotpServiceResult<{ disabled: true }>> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [account, totpSec] = await Promise.all([
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, unlockProofHash: true },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
      include: {
        recoveryCodes: {
          where: { usedAt: null },
          select: { id: true, codeHash: true },
        },
      },
    }),
  ]);

  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault account not found in this workspace.' };
  }
  if (
    !totpSec ||
    !totpSec.isEnabled ||
    totpSec.workspaceId !== params.workspaceId
  ) {
    return { ok: false, error: 'Authenticator MFA is not enabled.' };
  }

  if (totpSec.lockedUntil && totpSec.lockedUntil.getTime() > nowMs) {
    return {
      ok: false,
      error: formatLockoutMessage(totpSec.lockedUntil),
      lockedUntil: totpSec.lockedUntil.toISOString(),
    };
  }

  if (!verifyPassword(params.authProof, account.unlockProofHash)) {
    const { lockedUntil } = await recordFailedTotpAttempt({
      db,
      totpId: totpSec.id,
      currentFailed: totpSec.failedAttempts,
      userId: params.userId,
      workspaceId: params.workspaceId,
      reason: 'DISABLE_INVALID_MASTER_PROOF',
    });
    return {
      ok: false,
      error: lockedUntil
        ? formatLockoutMessage(lockedUntil)
        : 'Master Password or Secret Key verification failed.',
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  if (params.code) {
    const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
    if (!encStatus.configured) {
      return {
        ok: false,
        error:
          'TOTP_ENCRYPTION_KEY is missing on the server. Use a single-use Recovery Code to disable Authenticator.',
      };
    }
    const secretBase32 = decryptTotpSecretForUser({
      encryptedSecret: totpSec.encryptedSecret,
      secretIv: totpSec.secretIv,
      secretTag: totpSec.secretTag,
      userId: params.userId,
      workspaceId: params.workspaceId,
      encryptionKeyOverride: params.encryptionKeyOverride,
    });
    const verifyRes = verifyTotpToken({
      secretBase32,
      token: params.code,
      nowMs,
      window: TOTP_CLOCK_SKEW_WINDOW,
      lastAcceptedTimeStep: totpSec.lastAcceptedTimeStep,
    });
    if (!verifyRes.valid) {
      const { lockedUntil } = await recordFailedTotpAttempt({
        db,
        totpId: totpSec.id,
        currentFailed: totpSec.failedAttempts,
        userId: params.userId,
        workspaceId: params.workspaceId,
        reason: `DISABLE_${verifyRes.reason}`,
      });
      return {
        ok: false,
        error: lockedUntil
          ? formatLockoutMessage(lockedUntil)
          : verifyRes.reason === 'REPLAY_DETECTED'
            ? 'This 6-digit code was already used. Wait for the next 30-second code.'
            : 'Invalid or expired authenticator code.',
        lockedUntil: lockedUntil?.toISOString() ?? null,
      };
    }
  } else if (params.recoveryCode) {
    const matchedCode = totpSec.recoveryCodes.find((rc) =>
      verifyTotpRecoveryCode(params.recoveryCode!, rc.codeHash)
    );
    if (!matchedCode) {
      const { lockedUntil } = await recordFailedTotpAttempt({
        db,
        totpId: totpSec.id,
        currentFailed: totpSec.failedAttempts,
        userId: params.userId,
        workspaceId: params.workspaceId,
        reason: 'DISABLE_INVALID_RECOVERY_CODE',
      });
      return {
        ok: false,
        error: lockedUntil
          ? formatLockoutMessage(lockedUntil)
          : 'Invalid or already used recovery code.',
        lockedUntil: lockedUntil?.toISOString() ?? null,
      };
    }
  } else {
    return {
      ok: false,
      error: 'Enter your 6-digit authenticator code or a valid recovery code.',
    };
  }

  await db.$transaction(async (tx) => {
    await tx.userTotpSecurity.update({
      where: { id: totpSec.id },
      data: {
        isEnabled: false,
        encryptedSecret: '',
        secretIv: '',
        secretTag: '',
        enrolledAt: null,
        lastVerifiedAt: null,
        lastAcceptedTimeStep: null,
        failedAttempts: 0,
        lockedUntil: null,
        pendingEncryptedSecret: '',
        pendingSecretIv: '',
        pendingSecretTag: '',
        pendingExpiresAt: null,
      },
    });
    await tx.userTotpRecoveryCode.deleteMany({
      where: { totpSecurityId: totpSec.id },
    });
    await tx.vaultTotpChallenge.updateMany({
      where: { userId: params.userId, workspaceId: params.workspaceId, consumedAt: null },
      data: { consumedAt: now },
    });
  });

  await recordVaultAuditEvent({
    db: params.db,
    workspaceId: params.workspaceId,
    actorId: params.userId,
    eventType: 'TOTP_DISABLED',
    targetId: totpSec.id,
    metadata: { usedRecoveryCode: Boolean(params.recoveryCode && !params.code) },
  });

  return { ok: true, data: { disabled: true } };
}

export type VaultUnlockGateResult =
  | {
      mode: 'ENROLLMENT_REQUIRED';
      challengeId: string;
      challengeNonce: string;
      challengeExpiresAt: Date;
      inactivityMinutes: number;
      setup: TotpEnrollmentSetupDTO;
    }
  | {
      mode: 'TOTP_CHALLENGE';
      challengeId: string;
      challengeNonce: string;
      challengeExpiresAt: Date;
      inactivityMinutes: number;
    };

export async function beginMandatoryEnrollmentChallengeService(params: {
  userId: string;
  userEmail: string;
  workspaceId: string;
  tokenVersion: number;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<
  TotpServiceResult<{
    challengeId: string;
    challengeNonce: string;
    challengeExpiresAt: Date;
    inactivityMinutes: number;
    setup: TotpEnrollmentSetupDTO;
  }>
> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [account, existingTotp] = await Promise.all([
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { id: true, workspaceId: true, inactivityMinutes: true },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, isEnabled: true, lockedUntil: true },
    }),
  ]);

  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault account not found in this workspace.' };
  }

  if (existingTotp && existingTotp.workspaceId !== params.workspaceId) {
    return {
      ok: false,
      error: 'Workspace isolation violation for Authenticator security configuration.',
    };
  }

  if (existingTotp?.isEnabled) {
    return {
      ok: false,
      error: 'Authenticator MFA is already enabled. Verify your 6-digit OTP to unlock.',
    };
  }

  const setupRes = await beginTotpEnrollmentService({
    userId: params.userId,
    userEmail: params.userEmail,
    workspaceId: params.workspaceId,
    db,
    encryptionKeyOverride: params.encryptionKeyOverride,
    nowMs,
  });

  if (!setupRes.ok) {
    return setupRes;
  }

  const challengeNonce = generateChallengeNonce();
  const challengeTokenHash = buildPurposeChallengeHash(
    'ENROLL_OTP',
    challengeNonce
  );
  const challengeExpiresAt = new Date(
    nowMs + ENROLL_CHALLENGE_TTL_SECONDS * 1000
  );

  const challenge = await db.$transaction(async (tx) => {
    await tx.vaultTotpChallenge.updateMany({
      where: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    return tx.vaultTotpChallenge.create({
      data: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        challengeTokenHash,
        sessionTokenVersion: params.tokenVersion,
        expiresAt: challengeExpiresAt,
      },
    });
  });

  return {
    ok: true,
    data: {
      challengeId: challenge.id,
      challengeNonce,
      challengeExpiresAt,
      inactivityMinutes: account.inactivityMinutes,
      setup: setupRes.data,
    },
  };
}

export async function confirmMandatoryEnrollmentChallengeService(params: {
  userId: string;
  workspaceId: string;
  challengeId: string;
  challengeTokenHash: string;
  tokenVersion: number;
  code: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<
  TotpServiceResult<{
    enabled: boolean;
    enrolledAt: string;
    recoveryCodes: string[];
    ackChallengeId: string;
    ackChallengeNonce: string;
    ackChallengeExpiresAt: Date;
  }>
> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [challenge, existingTotp] = await Promise.all([
    db.vaultTotpChallenge.findUnique({
      where: { id: params.challengeId },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, isEnabled: true },
    }),
  ]);

  if (
    !challenge ||
    challenge.userId !== params.userId ||
    challenge.workspaceId !== params.workspaceId ||
    challenge.challengeTokenHash !== params.challengeTokenHash ||
    challenge.sessionTokenVersion !== params.tokenVersion ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= nowMs
  ) {
    return {
      ok: false,
      error:
        'Enrollment session expired or invalid. Unlock with Master Password and Secret Key again.',
    };
  }

  if (existingTotp?.isEnabled) {
    return {
      ok: false,
      error:
        'Authenticator MFA is already enabled. Verify your 6-digit OTP to unlock.',
    };
  }

  const confirmRes = await confirmTotpEnrollmentService({
    userId: params.userId,
    workspaceId: params.workspaceId,
    code: params.code,
    db,
    encryptionKeyOverride: params.encryptionKeyOverride,
    nowMs,
  });

  if (!confirmRes.ok) {
    await db.vaultTotpChallenge.updateMany({
      where: {
        id: challenge.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
      },
      data: { attempts: { increment: 1 } },
    });
    return confirmRes;
  }

  const ackChallengeNonce = generateChallengeNonce();
  const ackChallengeTokenHash = buildPurposeChallengeHash(
    'ENROLL_ACK',
    ackChallengeNonce
  );
  const ackChallengeExpiresAt = new Date(
    nowMs + ENROLL_CHALLENGE_TTL_SECONDS * 1000
  );

  const ackResult = await db.$transaction(async (tx) => {
    const claimed = await tx.vaultTotpChallenge.updateMany({
      where: {
        id: challenge.id,
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });

    if (claimed.count !== 1) {
      return null;
    }

    return tx.vaultTotpChallenge.create({
      data: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        challengeTokenHash: ackChallengeTokenHash,
        sessionTokenVersion: params.tokenVersion,
        expiresAt: ackChallengeExpiresAt,
      },
    });
  });

  if (!ackResult) {
    return {
      ok: false,
      error: 'Enrollment challenge has already been consumed. Sign in again to continue.',
    };
  }

  return {
    ok: true,
    data: {
      enabled: confirmRes.data.enabled,
      enrolledAt: confirmRes.data.enrolledAt,
      recoveryCodes: confirmRes.data.recoveryCodes,
      ackChallengeId: ackResult.id,
      ackChallengeNonce,
      ackChallengeExpiresAt,
    },
  };
}

export async function completeMandatoryEnrollmentUnlockService(params: {
  userId: string;
  workspaceId: string;
  challengeId: string;
  challengeTokenHash: string;
  tokenVersion: number;
  db?: TotpDbClient;
  nowMs?: number;
}): Promise<TotpServiceResult<{ inactivityMinutes: number }>> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [challenge, totpSec, account] = await Promise.all([
    db.vaultTotpChallenge.findUnique({
      where: { id: params.challengeId },
    }),
    db.userTotpSecurity.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, isEnabled: true },
    }),
    db.vaultAccount.findUnique({
      where: { userId: params.userId },
      select: { workspaceId: true, inactivityMinutes: true },
    }),
  ]);

  if (
    !challenge ||
    challenge.userId !== params.userId ||
    challenge.workspaceId !== params.workspaceId ||
    challenge.challengeTokenHash !== params.challengeTokenHash ||
    challenge.sessionTokenVersion !== params.tokenVersion ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= nowMs
  ) {
    return {
      ok: false,
      error:
        'Recovery acknowledgement session expired or invalid. Unlock with Master Password and Secret Key again.',
    };
  }

  if (
    !totpSec?.isEnabled ||
    totpSec.workspaceId !== params.workspaceId ||
    !account ||
    account.workspaceId !== params.workspaceId
  ) {
    return {
      ok: false,
      error: 'Authenticator MFA enrollment must be verified before unlocking the vault.',
    };
  }

  const claimed = await db.vaultTotpChallenge.updateMany({
    where: {
      id: challenge.id,
      userId: params.userId,
      workspaceId: params.workspaceId,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    data: { consumedAt: now },
  });

  if (claimed.count !== 1) {
    return {
      ok: false,
      error: 'Enrollment completion challenge was already consumed.',
    };
  }

  return {
    ok: true,
    data: { inactivityMinutes: account.inactivityMinutes },
  };
}

export async function processVaultUnlockService(params: {
  userId: string;
  workspaceId: string;
  tokenVersion: number;
  authProof: string;
  userEmail?: string;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<TotpServiceResult<VaultUnlockGateResult>> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [account, totpSecurity] = await Promise.all([
    db.vaultAccount.findUnique({ where: { userId: params.userId } }),
    db.userTotpSecurity.findUnique({ where: { userId: params.userId } }),
  ]);

  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault has not been initialized yet.' };
  }

  if (account.lockedUntil && account.lockedUntil.getTime() > nowMs) {
    const secondsLeft = Math.ceil((account.lockedUntil.getTime() - nowMs) / 1000);
    return {
      ok: false,
      error: `Too many failed unlock attempts. Try again in ${secondsLeft}s.`,
      lockedUntil: account.lockedUntil.toISOString(),
    };
  }

  const proofValid = verifyPassword(params.authProof, account.unlockProofHash);
  if (!proofValid) {
    const nextFailed = account.failedAttempts + 1;
    const lockoutMs = computeLockoutDurationMs(nextFailed);
    const lockedUntil = lockoutMs ? new Date(nowMs + lockoutMs) : null;

    await db.vaultAccount.update({
      where: { id: account.id },
      data: {
        failedAttempts: nextFailed,
        lockedUntil,
      },
    });

    await recordVaultAuditEvent({
      db,
      workspaceId: params.workspaceId,
      actorId: params.userId,
      eventType: 'VAULT_UNLOCK_FAILED',
      metadata: { failedAttempts: nextFailed, locked: Boolean(lockedUntil) },
    });

    if (lockedUntil) {
      const seconds = Math.ceil((lockedUntil.getTime() - nowMs) / 1000);
      return {
        ok: false,
        error: `Incorrect Master Password or Secret Key. Vault locked for ${seconds}s.`,
        lockedUntil: lockedUntil.toISOString(),
      };
    }

    return {
      ok: false,
      error: 'Incorrect Master Password or Secret Key.',
    };
  }

  if (account.failedAttempts > 0 || account.lockedUntil) {
    await db.vaultAccount.update({
      where: { id: account.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
  }

  if (totpSecurity && totpSecurity.workspaceId !== params.workspaceId) {
    return {
      ok: false,
      error: 'Workspace isolation violation for Authenticator security configuration.',
    };
  }

  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error:
        encStatus.reason ||
        'Authenticator verification cannot proceed because TOTP_ENCRYPTION_KEY is missing on the server.',
    };
  }

  if (totpSecurity?.lockedUntil && totpSecurity.lockedUntil.getTime() > nowMs) {
    const secs = Math.ceil(
      (totpSecurity.lockedUntil.getTime() - nowMs) / 1000
    );
    return {
      ok: false,
      error: `Too many failed authenticator attempts. Try again in ${secs}s.`,
      lockedUntil: totpSecurity.lockedUntil.toISOString(),
    };
  }

  if (totpSecurity?.isEnabled) {
    if (
      !totpSecurity.encryptedSecret ||
      !totpSecurity.secretIv ||
      !totpSecurity.secretTag
    ) {
      return {
        ok: false,
        error:
          'Authenticator MFA is enabled but secret material is incomplete. Use a recovery key or contact support.',
      };
    }

    const challengeNonce = generateChallengeNonce();
    const challengeTokenHash = buildPurposeChallengeHash(
      'LOGIN_OTP',
      challengeNonce
    );
    const challengeExpiresAt = new Date(
      nowMs + TOTP_CHALLENGE_TTL_SECONDS * 1000
    );

    const challenge = await db.$transaction(async (tx) => {
      await tx.vaultTotpChallenge.updateMany({
        where: {
          userId: params.userId,
          workspaceId: params.workspaceId,
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      return tx.vaultTotpChallenge.create({
        data: {
          userId: params.userId,
          workspaceId: params.workspaceId,
          challengeTokenHash,
          sessionTokenVersion: params.tokenVersion,
          expiresAt: challengeExpiresAt,
        },
      });
    });

    return {
      ok: true,
      data: {
        mode: 'TOTP_CHALLENGE',
        challengeId: challenge.id,
        challengeNonce,
        challengeExpiresAt,
        inactivityMinutes: account.inactivityMinutes,
      },
    };
  }

  // Mandatory MFA gate: users without enabled TOTP must enroll before vault access.
  const mandatorySetup = await beginMandatoryEnrollmentChallengeService({
    userId: params.userId,
    userEmail: params.userEmail ?? 'vault-user@arthovista',
    workspaceId: params.workspaceId,
    tokenVersion: params.tokenVersion,
    db,
    encryptionKeyOverride: params.encryptionKeyOverride,
    nowMs,
  });

  if (!mandatorySetup.ok) {
    return mandatorySetup;
  }

  return {
    ok: true,
    data: {
      mode: 'ENROLLMENT_REQUIRED',
      challengeId: mandatorySetup.data.challengeId,
      challengeNonce: mandatorySetup.data.challengeNonce,
      challengeExpiresAt: mandatorySetup.data.challengeExpiresAt,
      inactivityMinutes: mandatorySetup.data.inactivityMinutes,
      setup: mandatorySetup.data.setup,
    },
  };
}

/**
 * Issues a LOGIN_OTP challenge directly for an already-enrolled user on a trusted browser
 * (where the browser holds the non-exportable CryptoKey AUK handle in IndexedDB).
 * Still requires valid Task Tracker session auth + active Authenticator MFA + lockout checks.
 */
export async function beginTrustedDeviceTotpChallengeService(params: {
  userId: string;
  workspaceId: string;
  tokenVersion: number;
  db?: TotpDbClient;
  encryptionKeyOverride?: string;
  nowMs?: number;
}): Promise<
  TotpServiceResult<{
    challengeId: string;
    challengeNonce: string;
    challengeExpiresAt: Date;
    inactivityMinutes: number;
  }>
> {
  const db = params.db ?? defaultPrisma;
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [account, totpSecurity] = await Promise.all([
    db.vaultAccount.findUnique({ where: { userId: params.userId } }),
    db.userTotpSecurity.findUnique({ where: { userId: params.userId } }),
  ]);

  if (!account || account.workspaceId !== params.workspaceId) {
    return { ok: false, error: 'Vault has not been initialized yet.' };
  }

  if (account.lockedUntil && account.lockedUntil.getTime() > nowMs) {
    const secondsLeft = Math.ceil((account.lockedUntil.getTime() - nowMs) / 1000);
    return {
      ok: false,
      error: `Too many failed unlock attempts. Try again in ${secondsLeft}s.`,
      lockedUntil: account.lockedUntil.toISOString(),
    };
  }

  if (
    !totpSecurity ||
    !totpSecurity.isEnabled ||
    totpSecurity.workspaceId !== params.workspaceId
  ) {
    return {
      ok: false,
      error: 'Authenticator MFA is not enabled for this vault yet.',
    };
  }

  if (totpSecurity.lockedUntil && totpSecurity.lockedUntil.getTime() > nowMs) {
    const secs = Math.ceil((totpSecurity.lockedUntil.getTime() - nowMs) / 1000);
    return {
      ok: false,
      error: `Too many failed authenticator attempts. Try again in ${secs}s.`,
      lockedUntil: totpSecurity.lockedUntil.toISOString(),
    };
  }

  const encStatus = inspectTotpEncryptionConfig(params.encryptionKeyOverride);
  if (!encStatus.configured) {
    return {
      ok: false,
      error:
        encStatus.reason ||
        'Authenticator verification cannot proceed because TOTP_ENCRYPTION_KEY is missing on the server.',
    };
  }

  if (
    !totpSecurity.encryptedSecret ||
    !totpSecurity.secretIv ||
    !totpSecurity.secretTag
  ) {
    return {
      ok: false,
      error: 'Authenticator MFA secret material is incomplete. Use Master Password & Recovery Key.',
    };
  }

  const challengeNonce = generateChallengeNonce();
  const challengeTokenHash = buildPurposeChallengeHash('LOGIN_OTP', challengeNonce);
  const challengeExpiresAt = new Date(nowMs + TOTP_CHALLENGE_TTL_SECONDS * 1000);

  const challenge = await db.$transaction(async (tx) => {
    await tx.vaultTotpChallenge.updateMany({
      where: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    return tx.vaultTotpChallenge.create({
      data: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        challengeTokenHash,
        sessionTokenVersion: params.tokenVersion,
        expiresAt: challengeExpiresAt,
      },
    });
  });

  return {
    ok: true,
    data: {
      challengeId: challenge.id,
      challengeNonce,
      challengeExpiresAt,
      inactivityMinutes: account.inactivityMinutes,
    },
  };
}
