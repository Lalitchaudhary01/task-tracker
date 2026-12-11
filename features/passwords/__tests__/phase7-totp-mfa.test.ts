import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import { hashPassword } from '@/lib/password';
import {
  beginMandatoryEnrollmentChallengeService,
  beginTotpEnrollmentService,
  beginTrustedDeviceTotpChallengeService,
  completeMandatoryEnrollmentUnlockService,
  confirmMandatoryEnrollmentChallengeService,
  confirmTotpEnrollmentService,
  disableTotpService,
  getTotpSecurityStatusService,
  processVaultUnlockService,
  regenerateRecoveryCodesService,
  verifyRecoveryCodeChallengeAndConsumeService,
  verifyTotpChallengeAndConsumeService,
  type TotpDbClient,
} from '../lib/totp-service';
import {
  buildPurposeChallengeHash,
  buildTotpOtpAuthUri,
  decryptTotpSecretForUser,
  encryptTotpSecretForUser,
  generateChallengeNonce,
  generateServerTotpSecretBase32,
  generateTotpQrDataUrl,
  hashChallengeNonce,
  inspectTotpEncryptionConfig,
  normalizeRecoveryCode,
  TOTP_ALGORITHM,
  TOTP_DIGITS,
  TOTP_PERIOD_SECONDS,
  verifyTotpToken,
} from '../lib/totp-server';
import { validateZkSessionState } from '../lib/session';
import { sanitizeAuditMetadata } from '../lib/audit';

const TEST_TOTP_KEY = randomBytes(32).toString('base64');
const ROOT = process.cwd();

interface MemAccount {
  id: string;
  userId: string;
  workspaceId: string;
  unlockProofHash: string;
  inactivityMinutes: number;
  failedAttempts?: number;
  lockedUntil?: Date | null;
}

interface MemTotp {
  id: string;
  userId: string;
  workspaceId: string;
  isEnabled: boolean;
  encryptedSecret: string;
  secretIv: string;
  secretTag: string;
  algorithm: string;
  digits: number;
  period: number;
  enrolledAt: Date | null;
  lastVerifiedAt: Date | null;
  lastAcceptedTimeStep: number | null;
  failedAttempts: number;
  lockedUntil: Date | null;
  pendingEncryptedSecret: string;
  pendingSecretIv: string;
  pendingSecretTag: string;
  pendingExpiresAt: Date | null;
}

interface MemRecoveryCode {
  id: string;
  totpSecurityId: string;
  userId: string;
  workspaceId: string;
  codeHash: string;
  usedAt: Date | null;
}

interface MemChallenge {
  id: string;
  userId: string;
  workspaceId: string;
  challengeTokenHash: string;
  sessionTokenVersion: number;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

function createMemoryTotpDb(initialAccounts: MemAccount[]) {
  const accounts = new Map<string, MemAccount & { failedAttempts: number; lockedUntil: Date | null }>(
    initialAccounts.map((a) => [
      a.userId,
      { failedAttempts: 0, lockedUntil: null, ...a },
    ])
  );
  const totpRows = new Map<string, MemTotp>();
  const recoveryRows: MemRecoveryCode[] = [];
  const challenges = new Map<string, MemChallenge>();
  const auditEvents: Array<Record<string, unknown>> = [];
  let seq = 1;

  const db = {
    vaultAccount: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        accounts.get(where.userId) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { failedAttempts?: number; lockedUntil?: Date | null };
      }) => {
        for (const acc of accounts.values()) {
          if (acc.id === where.id) {
            Object.assign(acc, data);
            return acc;
          }
        }
        return null;
      },
    },
    userTotpSecurity: {
      findUnique: async ({
        where,
        include,
      }: {
        where: { userId: string };
        include?: { recoveryCodes?: { where?: { usedAt?: null } } };
      }) => {
        const row = totpRows.get(where.userId) ?? null;
        if (!row) return null;
        if (!include?.recoveryCodes) return { ...row };
        const codes = recoveryRows.filter(
          (rc) =>
            rc.totpSecurityId === row.id &&
            (!include.recoveryCodes?.where || rc.usedAt === null)
        );
        return { ...row, recoveryCodes: codes.map((c) => ({ ...c })) };
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId: string };
        create: Partial<MemTotp> & { userId: string; workspaceId: string };
        update: Partial<MemTotp>;
      }) => {
        const existing = totpRows.get(where.userId);
        if (existing) {
          Object.assign(existing, update);
          return { ...existing };
        }
        const created: MemTotp = {
          id: `totp_${seq++}`,
          userId: create.userId,
          workspaceId: create.workspaceId,
          isEnabled: create.isEnabled ?? false,
          encryptedSecret: create.encryptedSecret ?? '',
          secretIv: create.secretIv ?? '',
          secretTag: create.secretTag ?? '',
          algorithm: create.algorithm ?? 'SHA1',
          digits: create.digits ?? 6,
          period: create.period ?? 30,
          enrolledAt: create.enrolledAt ?? null,
          lastVerifiedAt: create.lastVerifiedAt ?? null,
          lastAcceptedTimeStep: create.lastAcceptedTimeStep ?? null,
          failedAttempts: create.failedAttempts ?? 0,
          lockedUntil: create.lockedUntil ?? null,
          pendingEncryptedSecret: create.pendingEncryptedSecret ?? '',
          pendingSecretIv: create.pendingSecretIv ?? '',
          pendingSecretTag: create.pendingSecretTag ?? '',
          pendingExpiresAt: create.pendingExpiresAt ?? null,
        };
        totpRows.set(created.userId, created);
        return { ...created };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MemTotp>;
      }) => {
        for (const r of totpRows.values()) {
          if (r.id === where.id) {
            Object.assign(r, data);
            return { ...r };
          }
        }
        throw new Error('Totp row not found');
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id: string;
          userId?: string;
          workspaceId?: string;
          OR?: Array<{ lastAcceptedTimeStep: null | { lt: number } }>;
        };
        data: Partial<MemTotp>;
      }) => {
        let count = 0;
        for (const r of totpRows.values()) {
          if (r.id !== where.id) continue;
          if (where.userId && r.userId !== where.userId) continue;
          if (where.workspaceId && r.workspaceId !== where.workspaceId) continue;
          if (where.OR) {
            const okStep = where.OR.some((cond) =>
              cond.lastAcceptedTimeStep === null
                ? r.lastAcceptedTimeStep === null
                : r.lastAcceptedTimeStep !== null &&
                  r.lastAcceptedTimeStep < cond.lastAcceptedTimeStep.lt
            );
            if (!okStep) continue;
          }
          Object.assign(r, data);
          count += 1;
        }
        return { count };
      },
    },
    userTotpRecoveryCode: {
      deleteMany: async ({ where }: { where: { totpSecurityId: string } }) => {
        for (let i = recoveryRows.length - 1; i >= 0; i--) {
          if (recoveryRows[i].totpSecurityId === where.totpSecurityId) {
            recoveryRows.splice(i, 1);
          }
        }
        return { count: 1 };
      },
      createMany: async ({
        data,
      }: {
        data: Array<{
          totpSecurityId: string;
          userId: string;
          workspaceId: string;
          codeHash: string;
        }>;
      }) => {
        for (const row of data) {
          recoveryRows.push({
            id: `rc_${seq++}`,
            usedAt: null,
            ...row,
          });
        }
        return { count: data.length };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; userId?: string; workspaceId?: string; usedAt?: null };
        data: { usedAt: Date };
      }) => {
        let count = 0;
        for (const rc of recoveryRows) {
          if (rc.id !== where.id) continue;
          if (where.userId && rc.userId !== where.userId) continue;
          if (where.workspaceId && rc.workspaceId !== where.workspaceId) continue;
          if ('usedAt' in where && rc.usedAt !== where.usedAt) continue;
          rc.usedAt = data.usedAt;
          count += 1;
        }
        return { count };
      },
      count: async ({
        where,
      }: {
        where: { totpSecurityId: string; usedAt: null };
      }) =>
        recoveryRows.filter(
          (rc) => rc.totpSecurityId === where.totpSecurityId && rc.usedAt === null
        ).length,
    },
    vaultTotpChallenge: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        challenges.get(where.id) ?? null,
      create: async ({
        data,
      }: {
        data: {
          userId: string;
          workspaceId: string;
          challengeTokenHash: string;
          sessionTokenVersion: number;
          expiresAt: Date;
        };
      }) => {
        const ch: MemChallenge = {
          id: `ch_${seq++}`,
          userId: data.userId,
          workspaceId: data.workspaceId,
          challengeTokenHash: data.challengeTokenHash,
          sessionTokenVersion: data.sessionTokenVersion,
          attempts: 0,
          expiresAt: data.expiresAt,
          consumedAt: null,
        };
        challenges.set(ch.id, ch);
        return ch;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id: string;
          userId?: string;
          workspaceId?: string;
          consumedAt?: null;
          expiresAt?: { gt: Date };
        };
        data: { consumedAt?: Date; attempts?: { increment: number } };
      }) => {
        let count = 0;
        const ch = challenges.get(where.id);
        if (ch) {
          if (where.userId && ch.userId !== where.userId) return { count: 0 };
          if (where.workspaceId && ch.workspaceId !== where.workspaceId) {
            return { count: 0 };
          }
          if ('consumedAt' in where && ch.consumedAt !== where.consumedAt) {
            return { count: 0 };
          }
          if (where.expiresAt?.gt && ch.expiresAt <= where.expiresAt.gt) {
            return { count: 0 };
          }
          if (data.consumedAt) ch.consumedAt = data.consumedAt;
          if (data.attempts?.increment) ch.attempts += data.attempts.increment;
          count = 1;
        }
        return { count };
      },
    },
    vaultAuditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        auditEvents.push(data);
        return data;
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
      fn(db),
  };

  function addChallenge(params: {
    userId: string;
    workspaceId: string;
    challengeTokenHash: string;
    expiresAt?: Date;
  }): MemChallenge {
    const ch: MemChallenge = {
      id: `ch_${seq++}`,
      userId: params.userId,
      workspaceId: params.workspaceId,
      challengeTokenHash: params.challengeTokenHash,
      sessionTokenVersion: 1,
      attempts: 0,
      expiresAt: params.expiresAt ?? new Date(Date.now() + 300_000),
      consumedAt: null,
    };
    challenges.set(ch.id, ch);
    return ch;
  }

  return {
    db: db as unknown as TotpDbClient,
    addChallenge,
    getTotpRow: (userId: string) => totpRows.get(userId) ?? null,
    getRecoveryRows: (userId: string) =>
      recoveryRows.filter((r) => r.userId === userId),
    getAuditEvents: () => auditEvents,
  };
}

function generateCodeAt(secretBase32: string, nowMs: number): string {
  return new OTPAuth.TOTP({
    issuer: 'ArthoVista Vault',
    label: 'test',
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  }).generate({ timestamp: nowMs });
}

describe('Password Manager Authenticator TOTP MFA (Phase 10)', () => {
  it('enforces strict TOTP_ENCRYPTION_KEY validation without hardcoded fallback and isolates AES-256-GCM AAD per user & workspace', () => {
    assert.equal(inspectTotpEncryptionConfig('').configured, false);
    assert.equal(inspectTotpEncryptionConfig('short-key').configured, false);
    assert.equal(inspectTotpEncryptionConfig(TEST_TOTP_KEY).configured, true);

    const secret = generateServerTotpSecretBase32();
    const enc = encryptTotpSecretForUser({
      secretBase32: secret,
      userId: 'user-a',
      workspaceId: 'ws-1',
      encryptionKeyOverride: TEST_TOTP_KEY,
    });

    assert.equal(
      decryptTotpSecretForUser({
        ...enc,
        userId: 'user-a',
        workspaceId: 'ws-1',
        encryptionKeyOverride: TEST_TOTP_KEY,
      }),
      secret
    );

    // Cross-user decryption fails authenticated AAD tag check
    assert.throws(() =>
      decryptTotpSecretForUser({
        ...enc,
        userId: 'user-b',
        workspaceId: 'ws-1',
        encryptionKeyOverride: TEST_TOTP_KEY,
      })
    );

    // Cross-workspace decryption fails authenticated AAD tag check
    assert.throws(() =>
      decryptTotpSecretForUser({
        ...enc,
        userId: 'user-a',
        workspaceId: 'ws-2',
        encryptionKeyOverride: TEST_TOTP_KEY,
      })
    );
  });

  it('1-5: handles valid TOTP, invalid TOTP, expired OTP, ±1 clock skew, and OTP replay prevention', async () => {
    const secret = generateServerTotpSecretBase32();
    const t0 = 1_765_000_020_000; // Clean window timestamp

    const validCode = generateCodeAt(secret, t0);
    const validRes = verifyTotpToken({ secretBase32: secret, token: validCode, nowMs: t0 });
    assert.equal(validRes.valid, true);
    if (!validRes.valid) throw new Error('expected valid');

    // Invalid code & bad format
    const invalidRes = verifyTotpToken({ secretBase32: secret, token: '000000', nowMs: t0 });
    assert.equal(invalidRes.valid, false);
    assert.equal(
      verifyTotpToken({ secretBase32: secret, token: '12ab56', nowMs: t0 }).valid,
      false
    );

    // Clock-skew tolerance: ±1 step (±30s) accepted
    const prevStepCode = generateCodeAt(secret, t0 - 30_000);
    const prevRes = verifyTotpToken({
      secretBase32: secret,
      token: prevStepCode,
      nowMs: t0,
      window: 1,
    });
    assert.equal(prevRes.valid, true);
    if (prevRes.valid) assert.equal(prevRes.delta, -1);

    // Expired OTP: ±2 steps (±60s) rejected
    const expiredCode = generateCodeAt(secret, t0 - 60_000);
    const expiredRes = verifyTotpToken({
      secretBase32: secret,
      token: expiredCode,
      nowMs: t0,
      window: 1,
    });
    assert.equal(expiredRes.valid, false);

    // Replay prevention: same or earlier time-step rejected once accepted
    const replaySame = verifyTotpToken({
      secretBase32: secret,
      token: validCode,
      nowMs: t0,
      lastAcceptedTimeStep: validRes.matchedStep,
    });
    assert.equal(replaySame.valid, false);
    if (!replaySame.valid) assert.equal(replaySame.reason, 'REPLAY_DETECTED');

    const replayOlder = verifyTotpToken({
      secretBase32: secret,
      token: prevStepCode,
      nowMs: t0,
      lastAcceptedTimeStep: validRes.matchedStep,
    });
    assert.equal(replayOlder.valid, false);
    if (!replayOlder.valid) assert.equal(replayOlder.reason, 'REPLAY_DETECTED');
  });

  it('7-8: completes full QR enrollment, verifies 6-digit OTP, stores hashed recovery codes only, and handles bad confirm OTP', async () => {
    const authProof = randomBytes(32).toString('base64');
    const mem = createMemoryTotpDb([
      {
        id: 'va_1',
        userId: 'user-1',
        workspaceId: 'default',
        unlockProofHash: hashPassword(authProof),
        inactivityMinutes: 15,
      },
    ]);

    // Missing TOTP_ENCRYPTION_KEY fails safely
    const noKeyRes = await beginTotpEnrollmentService({
      userId: 'user-1',
      userEmail: 'dev@arthovista.com',
      workspaceId: 'default',
      db: mem.db,
      encryptionKeyOverride: '',
    });
    assert.equal(noKeyRes.ok, false);

    const startRes = await beginTotpEnrollmentService({
      userId: 'user-1',
      userEmail: 'dev@arthovista.com',
      workspaceId: 'default',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
    });
    assert.equal(startRes.ok, true);
    if (!startRes.ok) throw new Error('expected enrollment start ok');

    assert.ok(startRes.data.otpAuthUri.startsWith('otpauth://totp/'));
    assert.ok(startRes.data.qrCodeDataUrl.startsWith('data:image/png;base64,'));
    const qrCheck = await generateTotpQrDataUrl(
      buildTotpOtpAuthUri({
        secretBase32: startRes.data.manualSecret,
        accountEmail: 'dev@arthovista.com',
      })
    );
    assert.ok(qrCheck.startsWith('data:image/png;base64,'));

    // Verification failure keeps TOTP disabled
    const badConfirm = await confirmTotpEnrollmentService({
      userId: 'user-1',
      workspaceId: 'default',
      code: '000001',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: 1_765_000_020_000,
    });
    assert.equal(badConfirm.ok, false);
    assert.equal(mem.getTotpRow('user-1')?.isEnabled, false);

    // Valid OTP enables TOTP & emits 10 recovery codes shown once
    const enrollNow = 1_765_000_020_000;
    const validOtp = generateCodeAt(startRes.data.manualSecret, enrollNow);
    const confirmRes = await confirmTotpEnrollmentService({
      userId: 'user-1',
      workspaceId: 'default',
      code: validOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: enrollNow,
    });
    assert.equal(confirmRes.ok, true);
    if (!confirmRes.ok) throw new Error('expected enrollment confirm ok');

    assert.equal(confirmRes.data.enabled, true);
    assert.equal(confirmRes.data.recoveryCodes.length, 10);
    assert.equal(mem.getTotpRow('user-1')?.isEnabled, true);
    assert.equal(mem.getTotpRow('user-1')?.pendingEncryptedSecret, '');

    // Ensure raw recovery codes are NEVER stored in database rows
    const storedRows = mem.getRecoveryRows('user-1');
    assert.equal(storedRows.length, 10);
    for (const raw of confirmRes.data.recoveryCodes) {
      const normalized = normalizeRecoveryCode(raw);
      assert.equal(
        storedRows.some((r) => r.codeHash.includes(normalized) || r.codeHash === raw),
        false
      );
    }

    const status = await getTotpSecurityStatusService({
      userId: 'user-1',
      workspaceId: 'default',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
    });
    assert.equal(status.isEnabled, true);
    assert.equal(status.remainingRecoveryCodes, 10);
    assert.equal(status.totalRecoveryCodes, 10);
  });

  it('6 & 9-14: enforces lockout after repeated failures, recovery single-use + concurrency safety, disable auth, cross-user & workspace isolation', async () => {
    const authProof = randomBytes(32).toString('base64');
    const mem = createMemoryTotpDb([
      {
        id: 'va_1',
        userId: 'user-1',
        workspaceId: 'ws-alpha',
        unlockProofHash: hashPassword(authProof),
        inactivityMinutes: 20,
      },
      {
        id: 'va_2',
        userId: 'user-2',
        workspaceId: 'ws-beta',
        unlockProofHash: hashPassword(authProof),
        inactivityMinutes: 15,
      },
    ]);

    const tEnroll = 1_765_000_020_000;
    const enroll = await beginTotpEnrollmentService({
      userId: 'user-1',
      userEmail: 'alpha@arthovista.com',
      workspaceId: 'ws-alpha',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tEnroll,
    });
    assert.equal(enroll.ok, true);
    if (!enroll.ok) throw new Error('expected enroll ok');

    const confirm = await confirmTotpEnrollmentService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      code: generateCodeAt(enroll.data.manualSecret, tEnroll),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tEnroll,
    });
    assert.equal(confirm.ok, true);
    if (!confirm.ok) throw new Error('expected confirm ok');

    const recoveryCodes = confirm.data.recoveryCodes;

    // Cross-user isolation: user-2 cannot use user-1's challenge
    const chCross = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_cross',
    });
    const crossUserAttempt = await verifyTotpChallengeAndConsumeService({
      userId: 'user-2',
      workspaceId: 'ws-beta',
      challengeId: chCross.id,
      challengeTokenHash: 'hash_cross',
      code: generateCodeAt(enroll.data.manualSecret, tEnroll + 30_000),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tEnroll + 30_000,
    });
    assert.equal(crossUserAttempt.ok, false);

    // Workspace isolation: user-1 with mismatched workspace rejected
    const wrongWsAttempt = await verifyTotpChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-beta',
      challengeId: chCross.id,
      challengeTokenHash: 'hash_cross',
      code: generateCodeAt(enroll.data.manualSecret, tEnroll + 30_000),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tEnroll + 30_000,
    });
    assert.equal(wrongWsAttempt.ok, false);

    // Repeated invalid attempts trigger progressive lockout at attempt #5
    const chLock = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_lock',
    });
    let lockoutError = '';
    for (let i = 0; i < 5; i++) {
      const fail = await verifyTotpChallengeAndConsumeService({
        userId: 'user-1',
        workspaceId: 'ws-alpha',
        challengeId: chLock.id,
        challengeTokenHash: 'hash_lock',
        code: '999999',
        db: mem.db,
        encryptionKeyOverride: TEST_TOTP_KEY,
        nowMs: tEnroll + 30_000,
      });
      assert.equal(fail.ok, false);
      if (!fail.ok) lockoutError = fail.error;
    }
    assert.ok(lockoutError.includes('Try again in'));

    // Even valid OTP is blocked during lockout
    const blockedDuringLockout = await verifyTotpChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeId: chLock.id,
      challengeTokenHash: 'hash_lock',
      code: generateCodeAt(enroll.data.manualSecret, tEnroll + 30_000),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tEnroll + 30_000,
    });
    assert.equal(blockedDuringLockout.ok, false);

    // Advance clock past lockout window (31s later) & verify OTP succeeds + blocks replay
    const tAfterLock = tEnroll + 61_000;
    const totpRow = mem.getTotpRow('user-1')!;
    totpRow.lockedUntil = new Date(tAfterLock - 1000);

    const nextValidOtp = generateCodeAt(enroll.data.manualSecret, tAfterLock);
    const chSuccess = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_ok',
      expiresAt: new Date(tAfterLock + 300_000),
    });
    const okRes = await verifyTotpChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeId: chSuccess.id,
      challengeTokenHash: 'hash_ok',
      code: nextValidOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tAfterLock,
    });
    assert.equal(okRes.ok, true);

    // Same OTP replayed with a fresh challenge fails
    const chReplay = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_replay',
      expiresAt: new Date(tAfterLock + 300_000),
    });
    const replayAttempt = await verifyTotpChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeId: chReplay.id,
      challengeTokenHash: 'hash_replay',
      code: nextValidOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tAfterLock,
    });
    assert.equal(replayAttempt.ok, false);

    // Recovery code verification + concurrent single-use race test
    const rc0 = recoveryCodes[0];
    const chRaceA = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_race_a',
      expiresAt: new Date(tAfterLock + 300_000),
    });
    const chRaceB = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_race_b',
      expiresAt: new Date(tAfterLock + 300_000),
    });

    const [race1, race2] = await Promise.all([
      verifyRecoveryCodeChallengeAndConsumeService({
        userId: 'user-1',
        workspaceId: 'ws-alpha',
        challengeId: chRaceA.id,
        challengeTokenHash: 'hash_race_a',
        recoveryCode: rc0,
        db: mem.db,
        nowMs: tAfterLock,
      }),
      verifyRecoveryCodeChallengeAndConsumeService({
        userId: 'user-1',
        workspaceId: 'ws-alpha',
        challengeId: chRaceB.id,
        challengeTokenHash: 'hash_race_b',
        recoveryCode: rc0,
        db: mem.db,
        nowMs: tAfterLock,
      }),
    ]);
    assert.equal([race1.ok, race2.ok].filter(Boolean).length, 1);

    // Subsequent attempt with same consumed recovery code fails
    const chAfter = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_after',
      expiresAt: new Date(tAfterLock + 300_000),
    });
    const reused = await verifyRecoveryCodeChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeId: chAfter.id,
      challengeTokenHash: 'hash_after',
      recoveryCode: rc0,
      db: mem.db,
      nowMs: tAfterLock,
    });
    assert.equal(reused.ok, false);

    // Regenerate recovery codes requires authProof + valid OTP and invalidates old codes
    const tRegen = tAfterLock + 30_000;
    const regenOtp = generateCodeAt(enroll.data.manualSecret, tRegen);
    const regenRes = await regenerateRecoveryCodesService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      authProof,
      code: regenOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tRegen,
    });
    assert.equal(regenRes.ok, true);
    if (!regenRes.ok) throw new Error('expected regen ok');
    assert.equal(regenRes.data.recoveryCodes.length, 10);

    // Old unused code rc1 must now be invalid after regeneration
    const chOldRc = mem.addChallenge({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeTokenHash: 'hash_old_rc',
      expiresAt: new Date(tRegen + 300_000),
    });
    const oldRcAttempt = await verifyRecoveryCodeChallengeAndConsumeService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      challengeId: chOldRc.id,
      challengeTokenHash: 'hash_old_rc',
      recoveryCode: recoveryCodes[1],
      db: mem.db,
      nowMs: tRegen,
    });
    assert.equal(oldRcAttempt.ok, false);

    // Disable requires valid authProof + current OTP or recovery code
    const badDisable = await disableTotpService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      authProof: randomBytes(32).toString('base64'),
      code: generateCodeAt(enroll.data.manualSecret, tRegen + 30_000),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tRegen + 30_000,
    });
    assert.equal(badDisable.ok, false);

    const goodDisable = await disableTotpService({
      userId: 'user-1',
      workspaceId: 'ws-alpha',
      authProof,
      recoveryCode: regenRes.data.recoveryCodes[0],
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: tRegen + 30_000,
    });
    assert.equal(goodDisable.ok, true);
    assert.equal(mem.getTotpRow('user-1')?.isEnabled, false);
    assert.equal(mem.getRecoveryRows('user-1').length, 0);

    // Verify all lifecycle audit events recorded cleanly without any raw secrets/codes
    const eventTypes = new Set(mem.getAuditEvents().map((e) => e.eventType));
    for (const expectedType of [
      'TOTP_ENROLLMENT_STARTED',
      'TOTP_ENABLED',
      'TOTP_VERIFIED_FAILED',
      'TOTP_VERIFIED_SUCCESS',
      'TOTP_RECOVERY_CODE_USED',
      'TOTP_RECOVERY_CODES_REGENERATED',
      'TOTP_DISABLED',
    ]) {
      assert.ok(eventTypes.has(expectedType), `Missing audit event ${expectedType}`);
    }
    const serializedAllEvents = JSON.stringify(mem.getAuditEvents());
    assert.equal(serializedAllEvents.includes(enroll.data.manualSecret), false);
    assert.equal(serializedAllEvents.includes(rc0), false);
    assert.equal(serializedAllEvents.includes(nextValidOtp), false);
  });

  it('15-17: enforces mandatory MFA gate in vault actions, recovery-key flow, session binding, and audit sanitization', () => {
    const vaultActionsSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/actions/vault.actions.ts'),
      'utf8'
    );
    const totpActionsSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/actions/totp.actions.ts'),
      'utf8'
    );
    const totpServiceSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/lib/totp-service.ts'),
      'utf8'
    );
    const sessionSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/lib/session.ts'),
      'utf8'
    );
    const unlockCardSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/VaultUnlockCard.tsx'),
      'utf8'
    );
    const mandatoryCardSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/MandatoryTotpEnrollmentCard.tsx'),
      'utf8'
    );
    const recoveryActionsSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/actions/recovery.actions.ts'),
      'utf8'
    );

    // Server-side gating: unlockVaultAction delegates to processVaultUnlockService and initializeVaultAction forces enrollment
    assert.ok(vaultActionsSrc.includes('processVaultUnlockService'));
    assert.ok(vaultActionsSrc.includes('beginMandatoryEnrollmentChallengeService'));
    assert.ok(totpServiceSrc.includes('totpSecurity?.isEnabled'));
    assert.ok(totpServiceSrc.includes("'ENROLLMENT_REQUIRED'"));
    assert.equal(vaultActionsSrc.includes("method: 'PASSWORD_SECRET'"), false);
    assert.equal(totpServiceSrc.includes("'DIRECT_UNLOCK'"), false);
    assert.ok(vaultActionsSrc.includes('totpRequired: true'));
    assert.ok(vaultActionsSrc.includes('enrollmentRequired: true'));
    assert.ok(vaultActionsSrc.includes('clearZkVaultSessionCookie()'));
    assert.ok(vaultActionsSrc.includes('setVaultTotpChallengeCookie'));

    // Disable action refuses disabling mandatory MFA
    assert.ok(
      totpActionsSrc.includes('Authenticator MFA is mandatory for all Password Manager accounts')
    );

    // Sliding refresh must never elevate an unverified session to mfaVerified: true
    assert.ok(sessionSrc.includes('validateZkSessionState'));
    assert.ok(sessionSrc.includes('Boolean(existing.mfaVerified)'));
    assert.ok(sessionSrc.includes("'MFA_ENROLLMENT_REQUIRED'"));

    // Client holds pendingAukRef only in memory and supports Verify Your Identity & Mandatory Setup UI
    assert.ok(unlockCardSrc.includes('Verify Your Identity'));
    assert.ok(unlockCardSrc.includes('MandatoryTotpEnrollmentCard'));
    assert.ok(unlockCardSrc.includes('pendingAukRef'));
    assert.equal(/\b(localStorage|sessionStorage|indexedDB)\b/.test(unlockCardSrc), false);
    assert.equal(/\b(localStorage|sessionStorage|indexedDB)\b/.test(mandatoryCardSrc), false);

    // Existing recovery-key actions & client recovery rotation remain intact
    assert.ok(recoveryActionsSrc.includes('completeVaultRecoveryAction'));
    assert.ok(unlockCardSrc.includes('completeVaultRecoveryAction'));

    // Audit metadata sanitization strips totp, otp, recoveryCode, secrets
    const cleaned = sanitizeAuditMetadata({
      totpEnabled: true,
      totpSecret: 'JBSWY3DPEHPK3PXP',
      otp: '123456',
      recoveryCode: 'ABCD-EFGH-JKLM',
      nested: { otpauthUri: 'otpauth://totp/x?secret=y' },
    });
    assert.equal(cleaned.totpEnabled, true);
    assert.equal('totpSecret' in cleaned, false);
    assert.equal('otp' in cleaned, false);
    assert.equal('recoveryCode' in cleaned, false);
    assert.equal('otpauthUri' in (cleaned.nested as Record<string, unknown>), false);
  });

  it('mandatory MFA & bypass regression suite (scenarios 1-11)', async () => {
    const authProof = 'master-password-plus-secret-key-proof';
    const mem = createMemoryTotpDb([
      {
        id: 'va_bypass',
        userId: 'u_bypass',
        workspaceId: 'ws_bypass',
        unlockProofHash: hashPassword(authProof),
        inactivityMinutes: 15,
      },
    ]);

    const nowSec = 1_800_000_000;

    // Scenario 1: New user / un-enrolled account CANNOT hold an unlocked session or access vault items
    const noMfaSession = validateZkSessionState({
      payload: {
        userId: 'u_bypass',
        workspaceId: 'ws_bypass',
        exp: nowSec + 900,
        iat: (nowSec - 10) * 1000,
        mfaVerified: true,
      },
      expectedUserId: 'u_bypass',
      expectedWorkspaceId: 'ws_bypass',
      nowSec,
      device: { userId: 'u_bypass', revokedAt: null },
      totpSecurity: null,
    });
    assert.equal(noMfaSession.valid, false);
    assert.equal(noMfaSession.reason, 'MFA_ENROLLMENT_REQUIRED');

    // Also verify new vault post-init mandatory enrollment flow requires OTP before unlock
    const initEnroll = await beginMandatoryEnrollmentChallengeService({
      userId: 'u_bypass',
      userEmail: 'newuser@example.com',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
    });
    assert.equal(initEnroll.ok, true);
    if (!initEnroll.ok) throw new Error('expected initEnroll ok');
    assert.ok(initEnroll.data.setup.qrCodeDataUrl.startsWith('data:image/png;base64,'));

    // Scenario 2: Existing user without TOTP submitting Master Password + Secret Key is FORCED into ENROLLMENT_REQUIRED
    const forcedEnrollGate = await processVaultUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      authProof,
      userEmail: 'existing@example.com',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
    });
    assert.equal(forcedEnrollGate.ok, true);
    if (!forcedEnrollGate.ok) throw new Error('expected forcedEnrollGate ok');
    assert.equal(forcedEnrollGate.data.mode, 'ENROLLMENT_REQUIRED');
    assert.ok(forcedEnrollGate.data.setup.manualSecret.length >= 16);

    // Scenario 2b: Missing TOTP_ENCRYPTION_KEY fails closed (never falls back to unlocked access)
    const missingKeyGate = await processVaultUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      authProof,
      db: mem.db,
      encryptionKeyOverride: '',
    });
    assert.equal(missingKeyGate.ok, false);

    // Scenario 4 & 5: Invalid OTP CANNOT enable MFA and vault remains locked
    const t0 = Math.floor(Date.now() / 30_000) * 30_000;
    const validEnrollOtp = generateCodeAt(forcedEnrollGate.data.setup.manualSecret, t0);
    const badOtp = validEnrollOtp === '000000' ? '111111' : '000000';
    const invalidEnrollConfirm = await confirmMandatoryEnrollmentChallengeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: forcedEnrollGate.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_OTP',
        forcedEnrollGate.data.challengeNonce
      ),
      tokenVersion: 1,
      code: badOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0,
    });
    assert.equal(invalidEnrollConfirm.ok, false);
    assert.equal(mem.getTotpRow('u_bypass')?.isEnabled, false);

    // Attempting to complete vault unlock before TOTP is enabled fails
    const prematureComplete = await completeMandatoryEnrollmentUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: forcedEnrollGate.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_OTP',
        forcedEnrollGate.data.challengeNonce
      ),
      tokenVersion: 1,
      db: mem.db,
      nowMs: t0,
    });
    assert.equal(prematureComplete.ok, false);

    // Scenario 3 & 5: Valid OTP enables MFA and produces ENROLL_ACK; using wrong purpose token fails
    const enrollConfirmOk = await confirmMandatoryEnrollmentChallengeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: forcedEnrollGate.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_OTP',
        forcedEnrollGate.data.challengeNonce
      ),
      tokenVersion: 1,
      code: validEnrollOtp,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0,
    });
    assert.equal(enrollConfirmOk.ok, true);
    if (!enrollConfirmOk.ok) throw new Error('expected enrollConfirmOk');
    assert.equal(enrollConfirmOk.data.recoveryCodes.length, 10);
    const enrolledAt = new Date(enrollConfirmOk.data.enrolledAt);
    assert.equal(mem.getTotpRow('u_bypass')?.isEnabled, true);

    // Wrong purpose (LOGIN_OTP / ENROLL_OTP) cannot unlock on ENROLL_ACK step
    const crossPurposeFail = await completeMandatoryEnrollmentUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: enrollConfirmOk.data.ackChallengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_OTP',
        enrollConfirmOk.data.ackChallengeNonce
      ),
      tokenVersion: 1,
      db: mem.db,
      nowMs: t0,
    });
    assert.equal(crossPurposeFail.ok, false);

    // Acknowledging recovery codes completes unlock once
    const ackUnlockOk = await completeMandatoryEnrollmentUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: enrollConfirmOk.data.ackChallengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_ACK',
        enrollConfirmOk.data.ackChallengeNonce
      ),
      tokenVersion: 1,
      db: mem.db,
      nowMs: t0,
    });
    assert.equal(ackUnlockOk.ok, true);

    // Reusing ACK challenge fails
    const ackReplay = await completeMandatoryEnrollmentUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: enrollConfirmOk.data.ackChallengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'ENROLL_ACK',
        enrollConfirmOk.data.ackChallengeNonce
      ),
      tokenVersion: 1,
      db: mem.db,
      nowMs: t0,
    });
    assert.equal(ackReplay.ok, false);

    // Scenario 6: Enabled TOTP user MUST enter OTP on every new unlock (TOTP_CHALLENGE)
    const gated = await processVaultUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      authProof,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 30_000,
    });
    assert.equal(gated.ok, true);
    if (!gated.ok || gated.data.mode !== 'TOTP_CHALLENGE') {
      throw new Error('expected gated TOTP_CHALLENGE');
    }

    const wrongOtpRes = await verifyTotpChallengeAndConsumeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: gated.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        gated.data.challengeNonce
      ),
      code: validEnrollOtp === '000000' ? '111111' : '000000',
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 30_000,
    });
    assert.equal(wrongOtpRes.ok, false);

    const validOtp2 = generateCodeAt(forcedEnrollGate.data.setup.manualSecret, t0 + 30_000);
    const validOtpRes = await verifyTotpChallengeAndConsumeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: gated.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        gated.data.challengeNonce
      ),
      code: validOtp2,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 30_000,
    });
    assert.equal(validOtpRes.ok, true);

    // Scenario 7: Recovery code works once only
    const gateForRecovery = await processVaultUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      authProof,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 60_000,
    });
    assert.equal(gateForRecovery.ok, true);
    if (!gateForRecovery.ok || gateForRecovery.data.mode !== 'TOTP_CHALLENGE') {
      throw new Error('expected recovery TOTP_CHALLENGE');
    }

    const recoveryCode = enrollConfirmOk.data.recoveryCodes[0];
    const recOk = await verifyRecoveryCodeChallengeAndConsumeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: gateForRecovery.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        gateForRecovery.data.challengeNonce
      ),
      recoveryCode,
      db: mem.db,
      nowMs: t0 + 60_000,
    });
    assert.equal(recOk.ok, true);
    if (!recOk.ok) throw new Error('expected recovery unlock ok');
    assert.equal(recOk.data.remainingRecoveryCodes, 9);

    const gateForReuse = await processVaultUnlockService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      tokenVersion: 1,
      authProof,
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 90_000,
    });
    assert.equal(gateForReuse.ok, true);
    if (!gateForReuse.ok || gateForReuse.data.mode !== 'TOTP_CHALLENGE') {
      throw new Error('expected reuse TOTP_CHALLENGE');
    }
    const recReuse = await verifyRecoveryCodeChallengeAndConsumeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: gateForReuse.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        gateForReuse.data.challengeNonce
      ),
      recoveryCode,
      db: mem.db,
      nowMs: t0 + 90_000,
    });
    assert.equal(recReuse.ok, false);

    // Scenario 8: Forged challenge nonce or wrong purpose hash fails
    const forgedChallengeRes = await verifyTotpChallengeAndConsumeService({
      userId: 'u_bypass',
      workspaceId: 'ws_bypass',
      challengeId: gateForReuse.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        generateChallengeNonce()
      ),
      code: generateCodeAt(forcedEnrollGate.data.setup.manualSecret, t0 + 90_000),
      db: mem.db,
      encryptionKeyOverride: TEST_TOTP_KEY,
      nowMs: t0 + 90_000,
    });
    assert.equal(forgedChallengeRes.ok, false);

    // Scenario 9 & 10: Old / pre-enrollment / legacy / expired / revoked sessions fail validation
    const checkSec = Math.floor(enrolledAt.getTime() / 1000) + 60;
    assert.equal(
      validateZkSessionState({
        payload: {
          userId: 'u_bypass',
          workspaceId: 'ws_bypass',
          exp: checkSec + 900,
          iat: enrolledAt.getTime() - 5_000,
          mfaVerified: false,
        },
        expectedUserId: 'u_bypass',
        expectedWorkspaceId: 'ws_bypass',
        nowSec: checkSec,
        device: { userId: 'u_bypass', revokedAt: null },
        totpSecurity: {
          workspaceId: 'ws_bypass',
          isEnabled: true,
          enrolledAt,
        },
      }).valid,
      false
    );

    assert.equal(
      validateZkSessionState({
        payload: {
          userId: 'u_bypass',
          workspaceId: 'ws_bypass',
          exp: checkSec + 900,
        },
        expectedUserId: 'u_bypass',
        expectedWorkspaceId: 'ws_bypass',
        nowSec: checkSec,
        device: { userId: 'u_bypass', revokedAt: null },
        totpSecurity: {
          workspaceId: 'ws_bypass',
          isEnabled: true,
          enrolledAt,
        },
      }).valid,
      false
    );

    const validMfaSession = validateZkSessionState({
      payload: {
        userId: 'u_bypass',
        workspaceId: 'ws_bypass',
        exp: checkSec + 900,
        iat: enrolledAt.getTime() + 1000,
        mfaVerified: true,
      },
      expectedUserId: 'u_bypass',
      expectedWorkspaceId: 'ws_bypass',
      nowSec: checkSec,
      device: { userId: 'u_bypass', revokedAt: null },
      totpSecurity: {
        workspaceId: 'ws_bypass',
        isEnabled: true,
        enrolledAt,
      },
    });
    assert.equal(validMfaSession.valid, true);

    const expiredMfaSession = validateZkSessionState({
      payload: {
        userId: 'u_bypass',
        workspaceId: 'ws_bypass',
        exp: checkSec + 900,
        iat: enrolledAt.getTime() + 1000,
        mfaVerified: true,
      },
      expectedUserId: 'u_bypass',
      expectedWorkspaceId: 'ws_bypass',
      nowSec: checkSec + 900,
      device: { userId: 'u_bypass', revokedAt: null },
      totpSecurity: {
        workspaceId: 'ws_bypass',
        isEnabled: true,
        enrolledAt,
      },
    });
    assert.equal(expiredMfaSession.valid, false);

    const revokedDeviceSession = validateZkSessionState({
      payload: {
        userId: 'u_bypass',
        workspaceId: 'ws_bypass',
        exp: checkSec + 900,
        iat: enrolledAt.getTime() + 1000,
        mfaVerified: true,
      },
      expectedUserId: 'u_bypass',
      expectedWorkspaceId: 'ws_bypass',
      nowSec: checkSec,
      device: { userId: 'u_bypass', revokedAt: new Date(checkSec * 1000) },
      totpSecurity: {
        workspaceId: 'ws_bypass',
        isEnabled: true,
        enrolledAt,
      },
    });
    assert.equal(revokedDeviceSession.valid, false);

    assert.equal(hashChallengeNonce('probe').length, 64);
  });

  it('Scenario 11 & enrollment UI wiring: renders mandatory onboarding gate and prevents disabling MFA', () => {
    const workspaceSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/PasswordVaultWorkspace.tsx'),
      'utf8'
    );
    const setupCardSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/VaultSetupCard.tsx'),
      'utf8'
    );
    const mandatoryCardSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/MandatoryTotpEnrollmentCard.tsx'),
      'utf8'
    );
    const backupPanelSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/BackupRecoveryPanel.tsx'),
      'utf8'
    );
    const securityCardSrc = fs.readFileSync(
      path.join(ROOT, 'features/passwords/components/AuthenticatorSecurityCard.tsx'),
      'utf8'
    );

    // Mandatory onboarding screen displays required copy, QR, manual key, OTP, recovery ack, and Sign Out
    assert.ok(mandatoryCardSrc.includes('Secure Your Password Manager'));
    assert.ok(
      mandatoryCardSrc.includes(
        'Authenticator setup is required before you can access your vault.'
      )
    );
    assert.ok(mandatoryCardSrc.includes('setup.qrCodeDataUrl'));
    assert.ok(mandatoryCardSrc.includes('setup.manualSecret'));
    assert.ok(mandatoryCardSrc.includes('Open Authenticator App'));
    assert.ok(mandatoryCardSrc.includes('confirmMandatoryTotpEnrollmentAction'));
    assert.ok(mandatoryCardSrc.includes('completeMandatoryTotpUnlockAction'));
    assert.ok(mandatoryCardSrc.includes('savedCodesAck'));
    assert.ok(mandatoryCardSrc.includes('Sign Out'));
    assert.equal(mandatoryCardSrc.includes('Cancel'), false);

    // Setup card passes wrapped keypair atomically and routes into mandatory MFA without direct unlock
    assert.ok(setupCardSrc.includes('generateAndWrapUserKeyPair'));
    assert.ok(workspaceSrc.includes('initialEnrollChallenge'));
    assert.ok(workspaceSrc.includes('handleVaultSignOut'));
    assert.ok(workspaceSrc.includes('handleTotpStatusChanged'));
    assert.ok(workspaceSrc.includes('handleSecurityNotify'));
    assert.ok(workspaceSrc.includes('autoStartEnrollSeq={enrollRequestSeq}'));

    // BackupRecoveryPanel forwards autoStartEnrollSeq cleanly
    assert.ok(backupPanelSrc.includes('autoStartEnrollSeq={autoStartEnrollSeq}'));

    // AuthenticatorSecurityCard enforces mandatory policy (no Disable button) and stable refs
    assert.ok(securityCardSrc.includes('onNotifyRef'));
    assert.ok(securityCardSrc.includes('onTotpStatusChangedRef'));
    assert.ok(securityCardSrc.includes('Mandatory 2FA Active'));
    assert.ok(securityCardSrc.includes('Replace Authenticator'));
    assert.equal(securityCardSrc.includes('Disable Authenticator'), false);
  });

  it('trusted-device direct Authenticator OTP challenge rejects un-enrolled accounts and verifies valid enrolled OTPs', async () => {
    const authProof = 'master-password-plus-secret-key-proof';
    const mem = createMemoryTotpDb([
      {
        id: 'va_trusted',
        userId: 'u_trusted',
        workspaceId: 'ws_trusted',
        unlockProofHash: hashPassword(authProof),
        inactivityMinutes: 15,
      },
    ]);

    const encKey = randomBytes(32).toString('base64');
    const t0 = 1_800_000_000_000;

    // 1. Un-enrolled account cannot initiate trusted-device TOTP challenge
    const unEnrolledRes = await beginTrustedDeviceTotpChallengeService({
      userId: 'u_trusted',
      workspaceId: 'ws_trusted',
      tokenVersion: 1,
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0,
    });
    assert.equal(unEnrolledRes.ok, false);
    if (!unEnrolledRes.ok) {
      assert.match(unEnrolledRes.error, /not enabled/i);
    }

    // 2. Complete mandatory TOTP enrollment first
    const beginEnroll = await beginTotpEnrollmentService({
      userId: 'u_trusted',
      userEmail: 'trusted@arthovista.com',
      workspaceId: 'ws_trusted',
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0,
    });
    assert.equal(beginEnroll.ok, true);
    if (!beginEnroll.ok) return;

    const confirmRes = await confirmTotpEnrollmentService({
      userId: 'u_trusted',
      workspaceId: 'ws_trusted',
      code: generateCodeAt(beginEnroll.data.manualSecret, t0),
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0,
    });
    assert.equal(confirmRes.ok, true);

    // 3. Cross-workspace request is rejected
    const crossWs = await beginTrustedDeviceTotpChallengeService({
      userId: 'u_trusted',
      workspaceId: 'ws_other',
      tokenVersion: 1,
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0 + 35_000,
    });
    assert.equal(crossWs.ok, false);

    // 4. Enrolled user gets a valid LOGIN_OTP challenge and unlocks with 6-digit OTP
    const directChallenge = await beginTrustedDeviceTotpChallengeService({
      userId: 'u_trusted',
      workspaceId: 'ws_trusted',
      tokenVersion: 1,
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0 + 35_000,
    });
    assert.equal(directChallenge.ok, true);
    if (!directChallenge.ok) return;

    const verifyRes = await verifyTotpChallengeAndConsumeService({
      userId: 'u_trusted',
      workspaceId: 'ws_trusted',
      challengeId: directChallenge.data.challengeId,
      challengeTokenHash: buildPurposeChallengeHash(
        'LOGIN_OTP',
        directChallenge.data.challengeNonce
      ),
      code: generateCodeAt(beginEnroll.data.manualSecret, t0 + 35_000),
      db: mem.db,
      encryptionKeyOverride: encKey,
      nowMs: t0 + 35_000,
    });
    assert.equal(verifyRes.ok, true);
  });
});
