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
import { initializeVaultAction, registerUserKeyPairAction } from '../actions/vault.actions';
import {
  bytesToBase64,
  deriveUnlockMaterials,
  generateAndWrapUserKeyPair,
  generateRandomBytes,
  generateSecretKey,
  generateVaultKey,
  VAULT_KDF_DEFAULTS,
  wrapVaultKey,
} from '../lib/crypto';
import type { VaultSummaryDTO } from '../types';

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
    expiresAt: number;
    inactivityMinutes: number;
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
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showMaster, setShowMaster] = useState(false);
  const [savedSecretConfirmed, setSavedSecretConfirmed] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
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

  const handleDownloadKit = () => {
    const content = [
      'ArthoVista Password Manager — Emergency Recovery Kit',
      '====================================================',
      `Account Name : ${userName}`,
      `Account Email: ${userEmail}`,
      `Created At   : ${new Date().toISOString()}`,
      '',
      `Secret Key   : ${secretKey}`,
      '',
      'IMPORTANT SECURITY NOTICE:',
      '- Store this Secret Key offline in a safe place.',
      '- Your Master Password and Secret Key are NEVER sent to or stored on ArthoVista servers.',
      '- Workspace administrators cannot reset your Master Password or recover zero-knowledge items.',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arthovista-emergency-kit-${userEmail.split('@')[0] || 'vault'}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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

      const vaultKey = await generateVaultKey();
      const wrapped = await wrapVaultKey(vaultKey, aukKey);

      const res = await initializeVaultAction({
        kdfSalt,
        kdfMemoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        kdfIterations: VAULT_KDF_DEFAULTS.iterations,
        kdfParallelism: VAULT_KDF_DEFAULTS.parallelism,
        authProof,
        wrappedKey: wrapped.wrappedKey,
        keyIv: wrapped.keyIv,
        keyTag: wrapped.keyTag,
        inactivityMinutes,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      const keyPair = await generateAndWrapUserKeyPair(aukKey, userId);
      await registerUserKeyPairAction({
        publicKey: keyPair.publicKey,
        encryptedPrivateKey: keyPair.encryptedPrivateKey,
        privateKeyIv: keyPair.privateKeyIv,
        privateKeyTag: keyPair.privateKeyTag,
      });

      // Clear plaintext password inputs before handing over the memory-only Vault Key.
      setMasterPassword('');
      setConfirmPassword('');
      onInitialized({
        vault: res.data.vault,
        vaultKey,
        aukKey,
        privateKey: keyPair.privateKeyCryptoKey,
        expiresAt: res.data.expiresAt,
        inactivityMinutes: res.data.inactivityMinutes,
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
            I have saved my Secret Key safely. I understand administrators cannot decrypt or
            recover my zero-knowledge vault without my Master Password and Secret Key.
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
