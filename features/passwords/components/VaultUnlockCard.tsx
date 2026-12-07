'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react';
import { registerUserKeyPairAction, unlockVaultAction } from '../actions/vault.actions';
import {
  cancelPendingTotpChallengeAction,
  verifyVaultRecoveryCodeUnlockAction,
  verifyVaultTotpUnlockAction,
} from '../actions/totp.actions';
import {
  completeVaultRecoveryAction,
  fetchRecoveryBundleAction,
  listRecoveryChallengesAction,
} from '../actions/recovery.actions';
import { decryptRecoveryBundle, deriveRecoveryMaterials } from '../lib/backup-crypto';
import {
  bytesToBase64,
  deriveUnlockMaterials,
  generateAndWrapUserKeyPair,
  generateRandomBytes,
  generateSecretKey,
  getVaultEnvelopeAad,
  importVaultKeyFromBase64,
  rewrapPrivateKeyPkcs8WithAuk,
  unwrapAesKeyWithPrivateKey,
  unwrapUserPrivateKey,
  unwrapVaultKey,
  VAULT_KDF_DEFAULTS,
  wrapVaultKey,
  zeroizeBytes,
} from '../lib/crypto';
import { MandatoryTotpEnrollmentCard } from './MandatoryTotpEnrollmentCard';
import type {
  CompleteVaultUnlockDTO,
  TotpEnrollmentSetupDTO,
  VaultKdfParams,
  VaultSummaryDTO,
} from '../types';

interface VaultUnlockCardProps {
  userId: string;
  userName: string;
  userEmail: string;
  kdfParams: VaultKdfParams;
  hasKeyPair: boolean;
  encryptedPrivateKey: string;
  privateKeyIv: string;
  privateKeyTag: string;
  initialLockedUntil: string | null;
  legacyUnmigratedCount: number;
  totpEnabled?: boolean;
  initialEnrollChallenge?: {
    setup: TotpEnrollmentSetupDTO;
    challengeExpiresAt: number;
    aukKey?: CryptoKey;
  } | null;
  onSignOut?: () => Promise<void>;
  onUnlocked: (payload: {
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    vaultKeys: Map<string, CryptoKey>;
    aukKey: CryptoKey;
    privateKey: CryptoKey;
    expiresAt: number;
    inactivityMinutes: number;
  }) => void;
}

export function VaultUnlockCard({
  userId,
  userName,
  userEmail,
  kdfParams,
  hasKeyPair,
  encryptedPrivateKey,
  privateKeyIv,
  privateKeyTag,
  initialLockedUntil,
  legacyUnmigratedCount,
  totpEnabled = false,
  initialEnrollChallenge = null,
  onSignOut,
  onUnlocked,
}: VaultUnlockCardProps) {
  const pendingAukRef = useRef<CryptoKey | null>(initialEnrollChallenge?.aukKey ?? null);
  const [stage, setStage] = useState<'credentials' | 'totp' | 'enroll'>(
    initialEnrollChallenge ? 'enroll' : 'credentials'
  );
  const [enrollChallenge, setEnrollChallenge] = useState<{
    setup: TotpEnrollmentSetupDTO;
    challengeExpiresAt: number;
  } | null>(initialEnrollChallenge);
  const [challengeExpiresAt, setChallengeExpiresAt] = useState<number | null>(null);
  const [challengeRemainingSecs, setChallengeRemainingSecs] = useState(0);
  const [totpCode, setTotpCode] = useState('');
  const [totpRecoveryMode, setTotpRecoveryMode] = useState(false);
  const [totpRecoveryCode, setTotpRecoveryCode] = useState('');
  const [totpWindowSecs, setTotpWindowSecs] = useState(() =>
    30 - (Math.floor(Date.now() / 1000) % 30)
  );
  const [verifyingTotp, setVerifyingTotp] = useState(false);

  const [masterPassword, setMasterPassword] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [showMaster, setShowMaster] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState('');
  const [lockedUntilIso, setLockedUntilIso] = useState<string | null>(initialLockedUntil);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newMasterPassword, setNewMasterPassword] = useState('');
  const [confirmNewMaster, setConfirmNewMaster] = useState('');
  const newSecretKey = useMemo(() => generateSecretKey(), []);
  const [copiedNewSecret, setCopiedNewSecret] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    initialLockedUntil
      ? Math.max(0, Math.ceil((new Date(initialLockedUntil).getTime() - Date.now()) / 1000))
      : 0
  );

  useEffect(() => {
    return () => {
      pendingAukRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (stage !== 'totp') return;
    const tick = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      setTotpWindowSecs(30 - (nowSec % 30));
      if (challengeExpiresAt) {
        setChallengeRemainingSecs(Math.max(0, challengeExpiresAt - nowSec));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [stage, challengeExpiresAt]);

  useEffect(() => {
    if (!lockedUntilIso) return;
    const id = window.setInterval(() => {
      const diff = Math.ceil((new Date(lockedUntilIso).getTime() - Date.now()) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        setLockedUntilIso(null);
      } else {
        setSecondsLeft(diff);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntilIso]);

  const applyLockoutFromError = useCallback((msg: string) => {
    const match = msg.match(/(\d+)s\.?$/);
    if (match) {
      const secs = Number(match[1]);
      setSecondsLeft(secs);
      setLockedUntilIso(new Date(Date.now() + secs * 1000).toISOString());
    }
  }, []);

  const finalizeClientUnlock = useCallback(
    async (
      unlockData: {
        vaults: VaultSummaryDTO[];
        archivedVaults: VaultSummaryDTO[];
        expiresAt: number;
        inactivityMinutes: number;
      },
      aukKey: CryptoKey
    ) => {
      let privateKey: CryptoKey;
      if (hasKeyPair && encryptedPrivateKey && privateKeyIv && privateKeyTag) {
        privateKey = await unwrapUserPrivateKey(
          { encryptedPrivateKey, privateKeyIv, privateKeyTag },
          aukKey,
          userId
        );
      } else {
        const pair = await generateAndWrapUserKeyPair(aukKey, userId);
        await registerUserKeyPairAction({
          publicKey: pair.publicKey,
          encryptedPrivateKey: pair.encryptedPrivateKey,
          privateKeyIv: pair.privateKeyIv,
          privateKeyTag: pair.privateKeyTag,
        });
        privateKey = pair.privateKeyCryptoKey;
      }

      const allVaults = [...unlockData.vaults, ...unlockData.archivedVaults];
      const unwrappedEntries = await Promise.all(
        allVaults.map(async (vault) => {
          const canExtract = vault.role === 'MANAGER';
          const unwrapped =
            vault.envelope.wrappingAlg === 'RSA-OAEP-256'
              ? await unwrapAesKeyWithPrivateKey(
                  vault.envelope.wrappedKey,
                  privateKey,
                  canExtract
                )
              : await unwrapVaultKey(
                  vault.envelope,
                  aukKey,
                  getVaultEnvelopeAad(vault.envelope.wrappingAlg, userId),
                  canExtract
                );
          return [vault.id, unwrapped] as const;
        })
      );
      const vaultKeys = new Map<string, CryptoKey>(unwrappedEntries);

      pendingAukRef.current = null;
      setMasterPassword('');
      setSecretKey('');
      setTotpCode('');
      setTotpRecoveryCode('');
      setTotpRecoveryMode(false);
      setChallengeExpiresAt(null);
      zeroizeBytes(null);

      onUnlocked({
        vaults: unlockData.vaults,
        archivedVaults: unlockData.archivedVaults,
        vaultKeys,
        aukKey,
        privateKey,
        expiresAt: unlockData.expiresAt,
        inactivityMinutes: unlockData.inactivityMinutes,
      });
    },
    [
      encryptedPrivateKey,
      hasKeyPair,
      onUnlocked,
      privateKeyIv,
      privateKeyTag,
      userId,
    ]
  );

  const handleRecoverWithKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!recoveryKeyInput.trim()) {
      setError('Enter your Recovery Key (AVREC-...).');
      return;
    }
    if (newMasterPassword.length < 10) {
      setError('New Master Password must be at least 10 characters.');
      return;
    }
    if (newMasterPassword !== confirmNewMaster) {
      setError('New Master Passwords do not match.');
      return;
    }

    setRecovering(true);
    try {
      const chRes = await listRecoveryChallengesAction();
      if (!chRes.ok || chRes.data.length === 0) {
        setError('No active Recovery Keys found for this account.');
        return;
      }

      let matchedBundle: {
        recoveryKeyId: string;
        encryptedBundle: string;
        bundleIv: string;
        bundleTag: string;
        recoveryAesKey: CryptoKey;
        recoveryProof: string;
      } | null = null;

      for (const ch of chRes.data) {
        const mats = await deriveRecoveryMaterials({
          recoveryKey: recoveryKeyInput,
          saltB64: ch.recoverySalt,
          memoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
          iterations: VAULT_KDF_DEFAULTS.iterations,
          parallelism: VAULT_KDF_DEFAULTS.parallelism,
        });
        const bundleRes = await fetchRecoveryBundleAction({
          recoveryKeyId: ch.id,
          recoveryProof: mats.recoveryProof,
        });
        if (bundleRes.ok) {
          matchedBundle = {
            ...bundleRes.data,
            recoveryAesKey: mats.recoveryAesKey,
            recoveryProof: mats.recoveryProof,
          };
          break;
        }
      }

      if (!matchedBundle) {
        setError('Recovery Key did not match any active recovery record.');
        return;
      }

      const bundle = await decryptRecoveryBundle(
        matchedBundle,
        matchedBundle.recoveryAesKey,
        userId
      );

      const newKdfSalt = bytesToBase64(generateRandomBytes(16));
      const { aukKey: newAuk, authProof: newAuthProof } = await deriveUnlockMaterials({
        masterPassword: newMasterPassword,
        secretKey: newSecretKey,
        saltB64: newKdfSalt,
        memoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        iterations: VAULT_KDF_DEFAULTS.iterations,
        parallelism: VAULT_KDF_DEFAULTS.parallelism,
      });

      const rewrappedPriv = await rewrapPrivateKeyPkcs8WithAuk(
        bundle.privateKeyPkcs8B64,
        newAuk,
        userId
      );

      // Keep existing publicKey if available via SPKI; or generate fresh if empty.
      const rewrappedVaultEnvelopes: Array<{
        vaultId: string;
        wrappedKey: string;
        keyIv: string;
        keyTag: string;
        wrappingAlg: 'A256GCM-V2';
      }> = [];

      for (const vkEntry of bundle.vaultKeys) {
        const vk = await importVaultKeyFromBase64(vkEntry.rawKeyB64, false);
        const aad = getVaultEnvelopeAad('A256GCM-V2', userId);
        const wrapped = await wrapVaultKey(vk, newAuk, aad);
        rewrappedVaultEnvelopes.push({
          vaultId: vkEntry.vaultId,
          wrappedKey: wrapped.wrappedKey,
          keyIv: wrapped.keyIv,
          keyTag: wrapped.keyTag,
          wrappingAlg: 'A256GCM-V2',
        });
      }

      const freshPair = await generateAndWrapUserKeyPair(newAuk, userId);

      const rotRes = await completeVaultRecoveryAction({
        recoveryKeyId: matchedBundle.recoveryKeyId,
        recoveryProof: matchedBundle.recoveryProof,
        newKdfSalt,
        newKdfMemoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        newKdfIterations: VAULT_KDF_DEFAULTS.iterations,
        newKdfParallelism: VAULT_KDF_DEFAULTS.parallelism,
        newAuthProof,
        newPublicKey: freshPair.publicKey,
        newEncryptedPrivateKey: rewrappedPriv.encryptedPrivateKey,
        newPrivateKeyIv: rewrappedPriv.privateKeyIv,
        newPrivateKeyTag: rewrappedPriv.privateKeyTag,
        rewrappedVaultEnvelopes,
      });

      if (!rotRes.ok) {
        setError(rotRes.error);
        return;
      }

      // Automatically unlock with the newly rotated credentials.
      const unlockRes = await unlockVaultAction({ authProof: newAuthProof });
      if (!unlockRes.ok) {
        setError(unlockRes.error);
        return;
      }

      setRecoveryKeyInput('');
      setNewMasterPassword('');
      setConfirmNewMaster('');
      setRecoveryMode(false);

      if (unlockRes.data.totpRequired) {
        pendingAukRef.current = newAuk;
        setChallengeExpiresAt(unlockRes.data.challengeExpiresAt);
        setStage('totp');
        return;
      }

      if (unlockRes.data.enrollmentRequired) {
        pendingAukRef.current = newAuk;
        setEnrollChallenge({
          setup: unlockRes.data.setup,
          challengeExpiresAt: unlockRes.data.challengeExpiresAt,
        });
        setStage('enroll');
        return;
      }

      throw new Error('Authenticator MFA verification is required to unlock the vault.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setRecovering(false);
    }
  };

  const activeSecondsLeft = lockedUntilIso ? secondsLeft : 0;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!masterPassword) {
      setError('Enter your vault Master Password.');
      return;
    }
    if (!secretKey.trim()) {
      setError('Enter your Secret Key (AV1-...).');
      return;
    }

    setUnlocking(true);
    try {
      const { aukKey, authProof } = await deriveUnlockMaterials({
        masterPassword,
        secretKey,
        saltB64: kdfParams.salt,
        memoryKiB: kdfParams.memoryKiB,
        iterations: kdfParams.iterations,
        parallelism: kdfParams.parallelism,
      });

      const res = await unlockVaultAction({ authProof });
      if (!res.ok) {
        setError(res.error);
        applyLockoutFromError(res.error);
        return;
      }

      if (res.data.totpRequired) {
        pendingAukRef.current = aukKey;
        setMasterPassword('');
        setSecretKey('');
        setTotpCode('');
        setTotpRecoveryCode('');
        setTotpRecoveryMode(false);
        setChallengeExpiresAt(res.data.challengeExpiresAt);
        setStage('totp');
        return;
      }

      if (res.data.enrollmentRequired) {
        pendingAukRef.current = aukKey;
        setMasterPassword('');
        setSecretKey('');
        setEnrollChallenge({
          setup: res.data.setup,
          challengeExpiresAt: res.data.challengeExpiresAt,
        });
        setStage('enroll');
        return;
      }

      setError('Authenticator verification is required before unlocking.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to derive keys or unwrap vault.'
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handleVerifyTotpStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const aukKey = pendingAukRef.current;
    if (!aukKey) {
      setStage('credentials');
      setError('Key derivation session cleared. Re-enter Master Password and Secret Key.');
      return;
    }

    if (!totpRecoveryMode && !/^\d{6}$/.test(totpCode.trim())) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    if (totpRecoveryMode && totpRecoveryCode.trim().length < 8) {
      setError('Enter a valid single-use recovery code.');
      return;
    }

    setVerifyingTotp(true);
    try {
      const res = totpRecoveryMode
        ? await verifyVaultRecoveryCodeUnlockAction({
            recoveryCode: totpRecoveryCode.trim(),
          })
        : await verifyVaultTotpUnlockAction({
            code: totpCode.trim(),
          });

      if (!res.ok) {
        setError(res.error);
        applyLockoutFromError(res.error);
        return;
      }

      await finalizeClientUnlock(res.data, aukKey);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete verification or decrypt vault.'
      );
    } finally {
      setVerifyingTotp(false);
    }
  };

  const handleCancelTotpStage = async () => {
    pendingAukRef.current = null;
    setTotpCode('');
    setTotpRecoveryCode('');
    setTotpRecoveryMode(false);
    setChallengeExpiresAt(null);
    setError('');
    setStage('credentials');
    await cancelPendingTotpChallengeAction().catch(() => {});
  };

  const handleMandatoryEnrollmentUnlocked = async (
    unlockData: CompleteVaultUnlockDTO
  ) => {
    const aukKey = pendingAukRef.current;
    if (!aukKey) {
      setEnrollChallenge(null);
      setStage('credentials');
      setError('Key derivation session cleared. Sign in with Master Password, Secret Key, and Authenticator OTP.');
      return;
    }
    await finalizeClientUnlock(unlockData, aukKey);
  };

  const handleMandatorySignOut = async () => {
    pendingAukRef.current = null;
    setMasterPassword('');
    setSecretKey('');
    setTotpCode('');
    setTotpRecoveryCode('');
    setEnrollChallenge(null);
    await cancelPendingTotpChallengeAction().catch(() => {});
    if (onSignOut) {
      await onSignOut();
    } else {
      setStage('credentials');
    }
  };

  if (stage === 'enroll' && enrollChallenge) {
    return (
      <MandatoryTotpEnrollmentCard
        initialSetup={enrollChallenge.setup}
        initialChallengeExpiresAt={enrollChallenge.challengeExpiresAt}
        userEmail={userEmail}
        onUnlockCompleted={handleMandatoryEnrollmentUnlocked}
        onSignOut={handleMandatorySignOut}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[480px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
          {stage === 'totp' ? (
            <Smartphone className="h-5 w-5" />
          ) : (
            <Lock className="h-5 w-5" />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">
            {stage === 'totp' ? 'Verify Your Identity' : 'Unlock Zero-Knowledge Vault'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            {stage === 'totp' ? (
              'Enter the 6-digit code from your authenticator app.'
            ) : (
              <>
                Signed in as <strong className="text-slate-700">{userName}</strong> ({userEmail}).
                Keys exist only in memory while unlocked and are never stored in cookies or
                browser storage.
              </>
            )}
          </p>
          {stage === 'credentials' && totpEnabled && (
            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3 w-3" />
              3-Step Authenticator MFA Active
            </span>
          )}
        </div>
      </div>

      {legacyUnmigratedCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
          <strong>{legacyUnmigratedCount}</strong> legacy password
          {legacyUnmigratedCount === 1 ? '' : 's'} pending migration once unlocked.
        </div>
      )}

      {activeSecondsLeft > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Rate-limited after failed attempts. Retry in {activeSecondsLeft}s.</span>
        </div>
      )}

      {stage === 'totp' ? (
        <form onSubmit={handleVerifyTotpStep} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          {!totpRecoveryMode ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="zk-totp-code"
                  className="font-medium text-slate-700"
                >
                  6-Digit Authenticator Code
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 tabular-nums">
                  <Clock className="h-3 w-3 text-[#635BDB]" />
                  Next code in {totpWindowSecs}s
                </span>
              </div>
              <input
                id="zk-totp-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoFocus
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) =>
                  setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="000000"
                className="h-11 w-full rounded-[10px] border border-slate-200 px-3 text-center font-mono text-lg tracking-[0.4em] text-slate-900 placeholder:text-slate-300 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
              />
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-[#635BDB] transition-all duration-1000"
                  style={{ width: `${Math.round((totpWindowSecs / 30) * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="zk-totp-recovery"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Single-Use Recovery Code
              </label>
              <input
                id="zk-totp-recovery"
                type="text"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={totpRecoveryCode}
                onChange={(e) => setTotpRecoveryCode(e.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                className="h-10 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs uppercase text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
              />
            </div>
          )}

          {challengeExpiresAt !== null && (
            <p className="text-[11px] text-slate-400 tabular-nums">
              Challenge expires in{' '}
              {Math.floor(challengeRemainingSecs / 60)}:
              {String(challengeRemainingSecs % 60).padStart(2, '0')}
            </p>
          )}

          <button
            type="submit"
            disabled={
              verifyingTotp ||
              activeSecondsLeft > 0 ||
              (!totpRecoveryMode && totpCode.length !== 6)
            }
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {verifyingTotp ? 'Verifying & Decrypting...' : 'Verify'}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setTotpRecoveryMode((v) => !v);
                setError('');
              }}
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              {totpRecoveryMode
                ? 'Use 6-digit Authenticator code'
                : 'Use a recovery code'}
            </button>
            <button
              type="button"
              onClick={() => void handleCancelTotpStage()}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back / Cancel
            </button>
          </div>
        </form>
      ) : recoveryMode ? (
        <form onSubmit={handleRecoverWithKey} className="space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5249C9]">
              <span>New Generated Secret Key (Save Now)</span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(newSecretKey);
                  setCopiedNewSecret(true);
                  window.setTimeout(() => setCopiedNewSecret(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-white px-2 py-0.5 text-[10px]"
              >
                {copiedNewSecret ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copiedNewSecret ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="font-mono text-[11px] text-slate-900 break-all select-all">
              {newSecretKey}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Recovery Key <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={recoveryKeyInput}
              onChange={(e) => setRecoveryKeyInput(e.target.value)}
              placeholder="AVREC-XXXX-XXXX-..."
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="password"
              value={newMasterPassword}
              onChange={(e) => setNewMasterPassword(e.target.value)}
              placeholder="New Master Password (10+ chars)"
              className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
            />
            <input
              type="password"
              value={confirmNewMaster}
              onChange={(e) => setConfirmNewMaster(e.target.value)}
              placeholder="Confirm Master Password"
              className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={recovering}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {recovering ? 'Rotating Vault Keys...' : 'Recover & Rotate Master Password'}
          </button>

          <button
            type="button"
            onClick={() => {
              setRecoveryMode(false);
              setError('');
            }}
            className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Back to Standard Unlock
          </button>
        </form>
      ) : (
        <form onSubmit={handleUnlock} className="space-y-4">
        <input
          type="email"
          name="vault-account-email"
          value={userEmail}
          readOnly
          autoComplete="username"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="zk-master-password"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            Master Password <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              id="zk-master-password"
              type={showMaster ? 'text' : 'password'}
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              placeholder="Enter your vault Master Password"
              autoComplete="current-password"
              className="h-10 w-full rounded-[10px] border border-slate-200 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
            <button
              type="button"
              onClick={() => setShowMaster((v) => !v)}
              aria-label={showMaster ? 'Hide master password' : 'Show master password'}
              className="absolute right-2.5 top-2 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              {showMaster ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="zk-secret-key"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"
          >
            <KeyRound className="h-3.5 w-3.5 text-slate-400" />
            Secret Key <span className="text-rose-500">*</span>
          </label>
          <input
            id="zk-secret-key"
            type="text"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder="AV1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <button
          type="submit"
          disabled={unlocking || activeSecondsLeft > 0}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
        >
          <Unlock className="h-3.5 w-3.5" />
          {unlocking ? 'Deriving Argon2id Keys...' : 'Unlock Vault'}
        </button>

        <button
          type="button"
          onClick={() => {
            setRecoveryMode(true);
            setError('');
          }}
          className="w-full text-center text-xs font-medium text-[#635BDB] hover:underline"
        >
          Forgot Master Password or Secret Key? Use Recovery Key
        </button>
      </form>
      )}
    </div>
  );
}
