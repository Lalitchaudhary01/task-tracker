'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { triggerBrowserFileDownload } from '@/lib/utils';
import { initializeVaultAction } from '../actions/vault.actions';
import {
  deriveRecoveryMaterials,
  encryptRecoveryBundle,
  generateRecoveryKey,
} from '../lib/backup-crypto';
import {
  bytesToBase64,
  decryptPrivateKeyPkcs8Base64,
  deriveUnlockMaterials,
  exportVaultKeyBase64,
  generateAndWrapUserKeyPair,
  generateRandomBytes,
  generateSecretKey,
  generateVaultKey,
  VAULT_KDF_DEFAULTS,
  wrapVaultKey,
} from '../lib/crypto';
import type { TotpEnrollmentSetupDTO, VaultSummaryDTO } from '../types';

interface VaultSetupCardProps {
  userId: string;
  userName: string;
  userEmail: string;
  legacyUnmigratedCount: number;
  onInitialized: (payload: {
    vault: VaultSummaryDTO;
    vaultKey: CryptoKey;
    aukKey: CryptoKey;
    privateKey: CryptoKey;
    challengeExpiresAt: number;
    setup: TotpEnrollmentSetupDTO;
  }) => void;
}

export function VaultSetupCard({
  userId,
  userName,
  userEmail,
  legacyUnmigratedCount,
  onInitialized,
}: VaultSetupCardProps) {
  const secretKey = useMemo(() => generateSecretKey(), []);
  const recoveryKey = useMemo(() => generateRecoveryKey(), []);
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showMaster, setShowMaster] = useState(false);
  const [savedSecretConfirmed, setSavedSecretConfirmed] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [inactivityMinutes, setInactivityMinutes] = useState(15);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleCopySecret = async () => {
    try {
      await navigator.clipboard.writeText(secretKey);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setError('Unable to copy Secret Key. Please copy or download it manually.');
    }
  };

  const handleCopyRecoveryKey = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopiedRecoveryKey(true);
      window.setTimeout(() => setCopiedRecoveryKey(false), 2000);
    } catch {
      setError('Unable to copy Vault Recovery Key. Please download your Emergency Kit manually.');
    }
  };

  const handleDownloadKit = () => {
    const content = [
      'ArthoVista Password Manager — Emergency Recovery Kit',
      '====================================================',
      `Account Name      : ${userName}`,
      `Account Email     : ${userEmail}`,
      `Created At        : ${new Date().toISOString()}`,
      '',
      `Secret Key        : ${secretKey}`,
      '  (Required together with your Master Password to unlock your vault)',
      '',
      `Vault Recovery Key: ${recoveryKey}`,
      '  (Required ONLY if you forget your Master Password or Secret Key)',
      '',
      'IMPORTANT SECURITY NOTICE:',
      '- Store this Emergency Kit offline in a safe place.',
      '- Your Master Password, Secret Key, and Recovery Key are NEVER stored in plaintext on ArthoVista servers.',
      '- Workspace administrators cannot reset your Master Password or recover zero-knowledge items.',
    ].join('\n');

    triggerBrowserFileDownload(
      content,
      `arthovista-emergency-kit-${userEmail.split('@')[0] || 'vault'}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (masterPassword.length < 10) {
      setError('Master Password must be at least 10 characters long.');
      return;
    }
    if (masterPassword !== confirmPassword) {
      setError('Master Passwords do not match.');
      return;
    }
    if (!savedSecretConfirmed) {
      setError('Please confirm that you have saved your Secret Key safely.');
      return;
    }

    setSubmitting(true);
    try {
      const saltBytes = generateRandomBytes(16);
      const kdfSalt = bytesToBase64(saltBytes);
      const { aukKey, authProof } = await deriveUnlockMaterials({
        masterPassword,
        secretKey,
        saltB64: kdfSalt,
        memoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        iterations: VAULT_KDF_DEFAULTS.iterations,
        parallelism: VAULT_KDF_DEFAULTS.parallelism,
      });

      const personalVaultId = `pv_${globalThis.crypto.randomUUID().replace(/-/g, '')}`;
      const vaultKey = await generateVaultKey();
      const wrapped = await wrapVaultKey(vaultKey, aukKey);
      const keyPair = await generateAndWrapUserKeyPair(aukKey, userId);

      const recoverySalt = bytesToBase64(generateRandomBytes(16));
      const { recoveryAesKey, recoveryProof } = await deriveRecoveryMaterials({
        recoveryKey,
        saltB64: recoverySalt,
        memoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        iterations: VAULT_KDF_DEFAULTS.iterations,
        parallelism: VAULT_KDF_DEFAULTS.parallelism,
      });
      const privateKeyPkcs8B64 = await decryptPrivateKeyPkcs8Base64(
        {
          encryptedPrivateKey: keyPair.encryptedPrivateKey,
          privateKeyIv: keyPair.privateKeyIv,
          privateKeyTag: keyPair.privateKeyTag,
        },
        aukKey,
        userId
      );
      const personalVaultKeyB64 = await exportVaultKeyBase64(vaultKey);
      const encryptedRecovery = await encryptRecoveryBundle(
        {
          version: 1,
          privateKeyPkcs8B64,
          vaultKeys: [{ vaultId: personalVaultId, rawKeyB64: personalVaultKeyB64 }],
        },
        recoveryAesKey,
        userId
      );

      const res = await initializeVaultAction({
        personalVaultId,
        kdfSalt,
        kdfMemoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        kdfIterations: VAULT_KDF_DEFAULTS.iterations,
        kdfParallelism: VAULT_KDF_DEFAULTS.parallelism,
        authProof,
        wrappedKey: wrapped.wrappedKey,
        keyIv: wrapped.keyIv,
        keyTag: wrapped.keyTag,
        inactivityMinutes,
        publicKey: keyPair.publicKey,
        encryptedPrivateKey: keyPair.encryptedPrivateKey,
        privateKeyIv: keyPair.privateKeyIv,
        privateKeyTag: keyPair.privateKeyTag,
        initialRecoveryKey: {
          label: 'Initial Emergency Recovery Key',
          recoverySalt,
          recoveryProof,
          encryptedBundle: encryptedRecovery.encryptedBundle,
          bundleIv: encryptedRecovery.bundleIv,
          bundleTag: encryptedRecovery.bundleTag,
        },
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      // Clear plaintext password inputs before handing over the memory-only key material to mandatory MFA setup.
      setMasterPassword('');
      setConfirmPassword('');
      onInitialized({
        vault: res.data.vault,
        vaultKey,
        aukKey,
        privateKey: keyPair.privateKeyCryptoKey,
        challengeExpiresAt: res.data.challengeExpiresAt,
        setup: res.data.setup,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to initialize zero-knowledge vault.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[620px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Initialize Your Zero-Knowledge Vault
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Set a dedicated <strong className="text-slate-700">Master Password</strong> (separate
            from your ArthoVista login password) and save your generated{' '}
            <strong className="text-slate-700">Secret Key</strong>. All encryption and key
            derivation (Argon2id + AES-256-GCM) happens in your browser.
          </p>
        </div>
      </div>

      {legacyUnmigratedCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
          You have <strong>{legacyUnmigratedCount}</strong> legacy password
          {legacyUnmigratedCount === 1 ? '' : 's'} waiting to be migrated safely after you
          create your Master Password.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <KeyRound className="h-3.5 w-3.5 text-[#635BDB]" />
            Your Generated Secret Key
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopySecret}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedSecret ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadKit}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-100/70"
            >
              <Download className="h-3 w-3" />
              Download Emergency Kit
            </button>
          </div>
        </div>
        <div className="select-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-slate-900 break-all">
          {secretKey}
        </div>
        <p className="text-[11px] text-slate-500">
          Never stored on our servers or in browser storage. You will need both your Master
          Password and this Secret Key to unlock your vault.
        </p>

        <div className="pt-2 border-t border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Your Vault Recovery Key (Password / Secret Key Reset)
            </div>
            <button
              type="button"
              onClick={handleCopyRecoveryKey}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedRecoveryKey ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <div className="select-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-slate-900 break-all">
            {recoveryKey}
          </div>
          <p className="text-[11px] text-slate-500">
            Save this <span className="font-mono">AVREC-...</span> Recovery Key (included in your
            Emergency Kit download). It is the only way to reset a forgotten Master Password or
            Secret Key.
          </p>
        </div>
      </div>

      <form onSubmit={handleSetup} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Master Password (min 10 chars) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showMaster ? 'text' : 'password'}
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder="Choose a strong master passphrase"
                autoComplete="new-password"
                className="h-10 w-full rounded-[10px] border border-slate-200 pl-3 pr-9 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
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
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Confirm Master Password <span className="text-rose-500">*</span>
            </label>
            <input
              type={showMaster ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter Master Password"
              autoComplete="new-password"
              className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Auto-Lock After Inactivity
          </label>
          <select
            value={inactivityMinutes}
            onChange={(e) => setInactivityMinutes(Number(e.target.value))}
            className="h-9 w-full sm:w-56 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-[#635BDB] focus:outline-none"
          >
            <option value={5}>5 minutes</option>
            <option value={15}>15 minutes (Recommended)</option>
            <option value={30}>30 minutes</option>
            <option value={60}>60 minutes</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={savedSecretConfirmed}
            onChange={(e) => setSavedSecretConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
          />
          <span>
            I have saved my Secret Key and Vault Recovery Key safely. I understand administrators
            cannot decrypt or recover my zero-knowledge vault without them.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
        >
          <ShieldCheck className="h-4 w-4" />
          {submitting
            ? 'Deriving Argon2id Keys & Creating Vault...'
            : 'Create Zero-Knowledge Vault'}
        </button>
      </form>
    </div>
  );
}
