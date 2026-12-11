'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  totpBeginEnrollmentSchema,
  totpRecoveryChallengeSchema,
  totpRegenerateRecoverySchema,
  totpVerifyCodeSchema,
} from '../schemas';
import {
  clearVaultTotpChallengeCookie,
  clearZkVaultSessionCookie,
  getVerifiedVaultTotpChallengeCookie,
  getZkVaultSessionExpiry,
  setVaultTotpChallengeCookie,
  setZkVaultSessionCookie,
} from '../lib/session';
import {
  buildPurposeChallengeHash,
  TOTP_CHALLENGE_TTL_SECONDS,
} from '../lib/totp-server';
import {
  beginMandatoryEnrollmentChallengeService,
  beginTotpEnrollmentService,
  beginTrustedDeviceTotpChallengeService,
  completeMandatoryEnrollmentUnlockService,
  confirmMandatoryEnrollmentChallengeService,
  confirmTotpEnrollmentService,
  getTotpSecurityStatusService,
  regenerateRecoveryCodesService,
  verifyRecoveryCodeChallengeAndConsumeService,
  verifyTotpChallengeAndConsumeService,
} from '../lib/totp-service';
import {
  completeServerVaultUnlock,
  revokeOpenTotpChallenges,
} from '../lib/unlock-helper';
import type {
  TotpEnableConfirmDTO,
  TotpEnrollmentSetupDTO,
  TotpMandatoryConfirmDTO,
  TotpSecurityStatusDTO,
  VaultSummaryDTO,
} from '../types';

export async function getTotpSecurityStatusAction(): Promise<
  ActionResult<TotpSecurityStatusDTO>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault must be unlocked to inspect Authenticator settings.' };
    }

    const status = await getTotpSecurityStatusService({
      userId: user.id,
      workspaceId,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Authenticator security status.'),
    };
  }
}

export async function beginTotpEnrollmentAction(
  rawInput?: unknown
): Promise<ActionResult<TotpEnrollmentSetupDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault must be unlocked to set up Authenticator.' };
    }

    const parsed = totpBeginEnrollmentSchema.safeParse(rawInput ?? undefined);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid Authenticator setup request.',
      };
    }

    const res = await beginTotpEnrollmentService({
      userId: user.id,
      userEmail: user.email,
      workspaceId,
      authProof: parsed.data?.authProof,
      code: parsed.data?.code,
      recoveryCode: parsed.data?.recoveryCode,
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    return { ok: true, data: res.data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to initialize Authenticator setup.'),
    };
  }
}

export async function confirmTotpEnrollmentAction(
  rawInput: unknown
): Promise<ActionResult<TotpEnableConfirmDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault must be unlocked to confirm Authenticator.' };
    }

    const parsed = totpVerifyCodeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Enter a valid 6-digit authenticator code.',
      };
    }

    const res = await confirmTotpEnrollmentService({
      userId: user.id,
      workspaceId,
      code: parsed.data.code,
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15,
      {
        mfaVerified: true,
        issuedAtMs: new Date(res.data.enrolledAt).getTime() + 1,
      }
    );

    return { ok: true, data: res.data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to verify and enable Authenticator.'),
    };
  }
}

export async function beginTrustedDeviceTotpUnlockAction(): Promise<
  ActionResult<{ challengeExpiresAt: number }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';

    await clearZkVaultSessionCookie();

    const gate = await beginTrustedDeviceTotpChallengeService({
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
    });

    if (!gate.ok) {
      return { ok: false, error: gate.error };
    }

    const challengeExpiresAt = await setVaultTotpChallengeCookie({
      challengeId: gate.data.challengeId,
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      challengeNonce: gate.data.challengeNonce,
      purpose: 'LOGIN_OTP',
      ttlSeconds: TOTP_CHALLENGE_TTL_SECONDS,
    });

    return { ok: true, data: { challengeExpiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to initialize Authenticator challenge.'),
    };
  }
}

export async function verifyVaultTotpUnlockAction(rawInput: unknown): Promise<
  ActionResult<{
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    expiresAt: number;
    inactivityMinutes: number;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const parsed = totpVerifyCodeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Enter a valid 6-digit authenticator code.',
      };
    }

    const challengeCookie = await getVerifiedVaultTotpChallengeCookie(
      user.id,
      workspaceId,
      user.tokenVersion,
      'LOGIN_OTP'
    );
    if (!challengeCookie) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error: 'Verification session expired. Unlock with Master Password and Secret Key again.',
      };
    }

    const verified = await verifyTotpChallengeAndConsumeService({
      userId: user.id,
      workspaceId,
      challengeId: challengeCookie.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        challengeCookie.challengeNonce
      ),
      code: parsed.data.code,
    });

    if (!verified.ok) {
      return { ok: false, error: verified.error };
    }

    const unlockData = await completeServerVaultUnlock({
      userId: user.id,
      workspaceId,
      inactivityMinutes: verified.data.inactivityMinutes,
      method: 'TOTP',
    });

    return { ok: true, data: unlockData };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to verify Authenticator code.'),
    };
  }
}

export async function verifyVaultRecoveryCodeUnlockAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    expiresAt: number;
    inactivityMinutes: number;
    remainingRecoveryCodes: number;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const parsed = totpRecoveryChallengeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Enter a valid recovery code.',
      };
    }

    const challengeCookie = await getVerifiedVaultTotpChallengeCookie(
      user.id,
      workspaceId,
      user.tokenVersion,
      'LOGIN_OTP'
    );
    if (!challengeCookie) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error: 'Verification session expired. Unlock with Master Password and Secret Key again.',
      };
    }

    const verified = await verifyRecoveryCodeChallengeAndConsumeService({
      userId: user.id,
      workspaceId,
      challengeId: challengeCookie.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        challengeCookie.challengeNonce
      ),
      recoveryCode: parsed.data.recoveryCode,
    });

    if (!verified.ok) {
      return { ok: false, error: verified.error };
    }

    const unlockData = await completeServerVaultUnlock({
      userId: user.id,
      workspaceId,
      inactivityMinutes: verified.data.inactivityMinutes,
      method: 'RECOVERY_CODE',
    });

    return {
      ok: true,
      data: {
        ...unlockData,
        remainingRecoveryCodes: verified.data.remainingRecoveryCodes,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to verify recovery code.'),
    };
  }
}

export async function cancelPendingTotpChallengeAction(): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    await revokeOpenTotpChallenges(user.id, workspaceId);
    await clearVaultTotpChallengeCookie();
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to cancel verification session.'),
    };
  }
}

export async function regenerateTotpRecoveryCodesAction(
  rawInput: unknown
): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault must be unlocked to regenerate recovery codes.' };
    }

    const parsed = totpRegenerateRecoverySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Master Password proof and current 6-digit authenticator code are required.',
      };
    }

    const res = await regenerateRecoveryCodesService({
      userId: user.id,
      workspaceId,
      authProof: parsed.data.authProof,
      code: parsed.data.code,
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    return { ok: true, data: res.data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to regenerate recovery codes.'),
    };
  }
}

export async function disableTotpAuthenticatorAction(
  _rawInput?: unknown
): Promise<ActionResult<{ disabled: true }>> {
  try {
    await requireAuth();
    void _rawInput;
    return {
      ok: false,
      error:
        'Authenticator MFA is mandatory for all Password Manager accounts and cannot be disabled. Use Replace Authenticator to switch devices.',
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Authenticator MFA is mandatory.'),
    };
  }
}

export async function restartMandatoryTotpEnrollmentAction(): Promise<
  ActionResult<{ challengeExpiresAt: number; setup: TotpEnrollmentSetupDTO }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const enrollCookie = await getVerifiedVaultTotpChallengeCookie(
      user.id,
      workspaceId,
      user.tokenVersion,
      'ENROLL_OTP'
    );
    if (!enrollCookie) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error:
          'Enrollment session expired. Re-enter Master Password and Secret Key to continue setup.',
      };
    }

    const existingChallenge = await prisma.vaultTotpChallenge.findUnique({
      where: { id: enrollCookie.challengeId },
    });
    if (
      !existingChallenge ||
      existingChallenge.userId !== user.id ||
      existingChallenge.workspaceId !== workspaceId ||
      existingChallenge.consumedAt !== null ||
      existingChallenge.expiresAt.getTime() <= Date.now() ||
      existingChallenge.challengeTokenHash !==
        buildPurposeChallengeHash('ENROLL_OTP', enrollCookie.challengeNonce)
    ) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error:
          'Enrollment session expired or invalid. Re-enter Master Password and Secret Key to continue.',
      };
    }

    const res = await beginMandatoryEnrollmentChallengeService({
      userId: user.id,
      userEmail: user.email,
      workspaceId,
      tokenVersion: user.tokenVersion,
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    await clearZkVaultSessionCookie();
    const challengeExpiresAt = await setVaultTotpChallengeCookie({
      challengeId: res.data.challengeId,
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      challengeNonce: res.data.challengeNonce,
      purpose: 'ENROLL_OTP',
      ttlSeconds: 600,
    });

    return {
      ok: true,
      data: {
        challengeExpiresAt,
        setup: res.data.setup,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to refresh Authenticator setup.'),
    };
  }
}

export async function confirmMandatoryTotpEnrollmentAction(
  rawInput: unknown
): Promise<ActionResult<TotpMandatoryConfirmDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const parsed = totpVerifyCodeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Enter a valid 6-digit authenticator code.',
      };
    }

    const enrollCookie = await getVerifiedVaultTotpChallengeCookie(
      user.id,
      workspaceId,
      user.tokenVersion,
      'ENROLL_OTP'
    );
    if (!enrollCookie) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error:
          'Enrollment session expired. Re-enter Master Password and Secret Key to continue.',
      };
    }

    const res = await confirmMandatoryEnrollmentChallengeService({
      userId: user.id,
      workspaceId,
      challengeId: enrollCookie.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_OTP',
        enrollCookie.challengeNonce
      ),
      tokenVersion: user.tokenVersion,
      code: parsed.data.code,
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    // Do NOT unlock vault yet: hold an ENROLL_ACK challenge until user acknowledges saving recovery codes.
    await clearZkVaultSessionCookie();
    const challengeExpiresAt = await setVaultTotpChallengeCookie({
      challengeId: res.data.ackChallengeId,
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      challengeNonce: res.data.ackChallengeNonce,
      purpose: 'ENROLL_ACK',
      ttlSeconds: 600,
    });

    return {
      ok: true,
      data: {
        enabled: res.data.enabled,
        enrolledAt: res.data.enrolledAt,
        recoveryCodes: res.data.recoveryCodes,
        challengeExpiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to verify Authenticator code.'),
    };
  }
}

export async function completeMandatoryTotpUnlockAction(): Promise<
  ActionResult<{
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    expiresAt: number;
    inactivityMinutes: number;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || 'default';
    const ackCookie = await getVerifiedVaultTotpChallengeCookie(
      user.id,
      workspaceId,
      user.tokenVersion,
      'ENROLL_ACK'
    );
    if (!ackCookie) {
      await clearVaultTotpChallengeCookie();
      return {
        ok: false,
        error:
          'Recovery acknowledgement session expired. Unlock with Master Password, Secret Key, and Authenticator OTP.',
      };
    }

    const ack = await completeMandatoryEnrollmentUnlockService({
      userId: user.id,
      workspaceId,
      challengeId: ackCookie.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_ACK',
        ackCookie.challengeNonce
      ),
      tokenVersion: user.tokenVersion,
    });

    if (!ack.ok) {
      return { ok: false, error: ack.error };
    }

    const unlockData = await completeServerVaultUnlock({
      userId: user.id,
      workspaceId,
      inactivityMinutes: ack.data.inactivityMinutes,
      method: 'TOTP',
    });

    return { ok: true, data: unlockData };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Unable to finish unlocking your vault.'
      ),
    };
  }
}
