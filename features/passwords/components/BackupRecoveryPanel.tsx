'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Download,
  KeyRound,
  Monitor,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn, formatTimestamp, triggerBrowserFileDownload } from '@/lib/utils';
import { createVaultItemAction } from '../actions/items.actions';
import {
  createRecoveryKeyAction,
  listRecoveryKeysAction,
  logBackupActivityAction,
  revokeRecoveryKeyAction,
  verifyVaultReauthAction,
} from '../actions/recovery.actions';
import { listVaultDevicesAction, revokeVaultDeviceAction } from '../actions/security.actions';
import { AuthenticatorSecurityCard } from './AuthenticatorSecurityCard';
import {
  createEncryptedBackup,
  decryptEncryptedBackup,
  deriveRecoveryMaterials,
  encryptRecoveryBundle,
  generateRecoveryKey,
} from '../lib/backup-crypto';
import {
  bytesToBase64,
  decryptPrivateKeyPkcs8Base64,
  deriveUnlockMaterials,
  encryptVaultItemPayload,
  exportVaultKeyBase64,
  generateRandomBytes,
  VAULT_KDF_DEFAULTS,
} from '../lib/crypto';
import type {
  DecryptedVaultItem,
  DecryptedVaultPayload,
  EncryptedBackupEnvelope,
  VaultBootstrapInfo,
  VaultDeviceDTO,
  VaultItemDTO,
  VaultRecoveryKeyDTO,
  VaultSummaryDTO,
} from '../types';

interface BackupRecoveryPanelProps {
  userId: string;
  userEmail: string;
  bootstrap: VaultBootstrapInfo;
  vaults: VaultSummaryDTO[];
  items: DecryptedVaultItem[];
  inactivityMinutes: number;
  onChangeInactivity: (minutes: number) => void;
  lockOnTabHide: boolean;
  onToggleLockOnTabHide: (next: boolean) => void;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  onImportedItem: (item: DecryptedVaultItem, rawDto: VaultItemDTO) => void;
  onNotify: (title: string, variant?: 'default' | 'success' | 'danger') => void;
  onVaultLocked: () => void;
  onTotpStatusChanged?: (enabled: boolean) => void;
  autoStartEnrollSeq?: number;
}

export function BackupRecoveryPanel({
  userId,
  userEmail,
  bootstrap,
  vaults,
  items,
  inactivityMinutes,
  onChangeInactivity,
  lockOnTabHide,
  onToggleLockOnTabHide,
  getVaultKey,
  onImportedItem,
  onNotify,
  onVaultLocked,
  onTotpStatusChanged,
  autoStartEnrollSeq = 0,
}: BackupRecoveryPanelProps) {
  const [backupPass, setBackupPass] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importVaultId, setImportVaultId] = useState(
    vaults.find((v) => v.isPersonal)?.id ?? vaults[0]?.id ?? ''
  );
  const [importFileText, setImportFileText] = useState('');
  const [workingBackup, setWorkingBackup] = useState(false);

  // Plaintext export modal (explicit confirmation + recent re-auth)
  const [plaintextModalOpen, setPlaintextModalOpen] = useState(false);
  const [plaintextAck, setPlaintextAck] = useState(false);
  const [reauthMaster, setReauthMaster] = useState('');
  const [reauthSecret, setReauthSecret] = useState('');
  const [exportingPlaintext, setExportingPlaintext] = useState(false);

  // Recovery Keys
  const [recoveryKeys, setRecoveryKeys] = useState<VaultRecoveryKeyDTO[]>([]);
  const [recLabel, setRecLabel] = useState('Primary Recovery Key');
  const [recMaster, setRecMaster] = useState('');
  const [recSecret, setRecSecret] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState('');
  const [copiedRec, setCopiedRec] = useState(false);
  const [creatingRec, setCreatingRec] = useState(false);

  // Devices
  const [devices, setDevices] = useState<VaultDeviceDTO[]>([]);

  const loadSecurityLists = useCallback(async () => {
    const [recRes, devRes] = await Promise.all([
      listRecoveryKeysAction(),
      listVaultDevicesAction(),
    ]);
    if (recRes.ok) setRecoveryKeys(recRes.data);
    if (devRes.ok) setDevices(devRes.data);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSecurityLists();
    });
    return () => {
      active = false;
    };
  }, [loadSecurityLists]);

  const downloadJson = (filename: string, obj: unknown) => {
    triggerBrowserFileDownload(
      JSON.stringify(obj, null, 2),
      filename,
      'application/json;charset=utf-8'
    );
  };

  const handleEncryptedExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (backupPass.length < 8) {
      onNotify('Backup passphrase must be at least 8 characters.', 'danger');
      return;
    }
    setWorkingBackup(true);
    try {
      const payloads = items.map((i) => i.payload);
      const encrypted = await createEncryptedBackup(payloads, backupPass);
      downloadJson(
        `arthovista-vault-backup-${new Date().toISOString().slice(0, 10)}.json`,
        encrypted
      );
      await logBackupActivityAction({
        kind: 'EXPORT_ENCRYPTED',
        itemCount: payloads.length,
      });
      setBackupPass('');
      onNotify(`Exported ${payloads.length} encrypted item(s).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Encrypted export failed.', 'danger');
    } finally {
      setWorkingBackup(false);
    }
  };

  const handleEncryptedImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFileText || !importPass || !importVaultId) {
      onNotify('Select a backup file, destination vault, and passphrase.', 'danger');
      return;
    }
    const vaultKey = getVaultKey(importVaultId);
    if (!vaultKey) {
      onVaultLocked();
      return;
    }

    setWorkingBackup(true);
    try {
      const parsed = JSON.parse(importFileText) as EncryptedBackupEnvelope;
      const payloads: DecryptedVaultPayload[] = await decryptEncryptedBackup(
        parsed,
        importPass
      );
      let importedCount = 0;
      for (const payload of payloads) {
        const envelope = await encryptVaultItemPayload(payload, vaultKey, importVaultId);
        const res = await createVaultItemAction(envelope);
        if (res.ok) {
          importedCount += 1;
          onImportedItem(
            {
              id: res.data.item.id,
              vaultId: res.data.item.vaultId,
              favorite: res.data.item.favorite,
              createdAt: res.data.item.createdAt,
              updatedAt: res.data.item.updatedAt,
              payload,
            },
            res.data.item
          );
        }
      }
      await logBackupActivityAction({
        kind: 'IMPORT_ENCRYPTED',
        itemCount: importedCount,
      });
      setImportPass('');
      setImportFileText('');
      onNotify(`Imported ${importedCount} encrypted item(s).`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to decrypt or import backup.',
        'danger'
      );
    } finally {
      setWorkingBackup(false);
    }
  };

  const handlePlaintextExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plaintextAck || !bootstrap.kdfParams) {
      onNotify('Confirm plaintext export risks first.', 'danger');
      return;
    }
    setExportingPlaintext(true);
    try {
      const { authProof } = await deriveUnlockMaterials({
        masterPassword: reauthMaster,
        secretKey: reauthSecret,
        saltB64: bootstrap.kdfParams.salt,
        memoryKiB: bootstrap.kdfParams.memoryKiB,
        iterations: bootstrap.kdfParams.iterations,
        parallelism: bootstrap.kdfParams.parallelism,
      });
      const verify = await verifyVaultReauthAction({ authProof });
      if (!verify.ok) {
        onNotify(verify.error, 'danger');
        return;
      }

      const payloads = items.map((i) => i.payload);
      downloadJson(
        `arthovista-PLAINTEXT-export-${new Date().toISOString().slice(0, 10)}.json`,
        {
          warning: 'CONTAINS UNENCRYPTED SECRETS — STORE SAFELY AND DELETE AFTER USE',
          exportedAt: new Date().toISOString(),
          account: userEmail,
          items: payloads,
        }
      );
      await logBackupActivityAction({
        kind: 'EXPORT_PLAINTEXT',
        itemCount: payloads.length,
      });
      setReauthMaster('');
      setReauthSecret('');
      setPlaintextAck(false);
      setPlaintextModalOpen(false);
      onNotify(`Exported ${payloads.length} plaintext item(s).`, 'default');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Plaintext export failed.', 'danger');
    } finally {
      setExportingPlaintext(false);
    }
  };

  const handleCreateRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bootstrap.kdfParams) return;
    setCreatingRec(true);
    try {
      const { aukKey, authProof } = await deriveUnlockMaterials({
        masterPassword: recMaster,
        secretKey: recSecret,
        saltB64: bootstrap.kdfParams.salt,
        memoryKiB: bootstrap.kdfParams.memoryKiB,
        iterations: bootstrap.kdfParams.iterations,
        parallelism: bootstrap.kdfParams.parallelism,
      });

      const privateKeyPkcs8B64 = await decryptPrivateKeyPkcs8Base64(
        {
          encryptedPrivateKey: bootstrap.encryptedPrivateKey,
          privateKeyIv: bootstrap.privateKeyIv,
          privateKeyTag: bootstrap.privateKeyTag,
        },
        aukKey,
        userId
      );

      const managerVaults = vaults
        .map((v) => ({ vault: v, key: v.role === 'MANAGER' ? getVaultKey(v.id) : null }))
        .filter((entry): entry is { vault: (typeof vaults)[number]; key: CryptoKey } => Boolean(entry.key));
      const vaultKeysExported = await Promise.all(
        managerVaults.map(async ({ vault, key }) => ({
          vaultId: vault.id,
          rawKeyB64: await exportVaultKeyBase64(key),
        }))
      );

      const recKey = generateRecoveryKey();
      const recoverySalt = bytesToBase64(generateRandomBytes(16));
      const { recoveryAesKey, recoveryProof } = await deriveRecoveryMaterials({
        recoveryKey: recKey,
        saltB64: recoverySalt,
        memoryKiB: VAULT_KDF_DEFAULTS.memoryKiB,
        iterations: VAULT_KDF_DEFAULTS.iterations,
        parallelism: VAULT_KDF_DEFAULTS.parallelism,
      });

      const encryptedBundle = await encryptRecoveryBundle(
        {
          version: 1,
          privateKeyPkcs8B64,
          vaultKeys: vaultKeysExported,
        },
        recoveryAesKey,
        userId
      );

      const res = await createRecoveryKeyAction({
        authProof,
        label: recLabel.trim() || 'Primary Recovery Key',
        recoverySalt,
        recoveryProof,
        ...encryptedBundle,
      });

      if (!res.ok) {
        onNotify(res.error, 'danger');
        return;
      }

      setGeneratedRecoveryKey(recKey);
      setRecoveryKeys((prev) => [res.data.key, ...prev]);
      setRecMaster('');
      setRecSecret('');
      onNotify('Recovery Key generated — save it offline immediately.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate recovery key.',
        'danger'
      );
    } finally {
      setCreatingRec(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 0. Account-Level Authenticator MFA Settings */}
      <AuthenticatorSecurityCard
        kdfParams={bootstrap.kdfParams}
        onNotify={onNotify}
        onTotpStatusChanged={onTotpStatusChanged}
        autoStartEnrollSeq={autoStartEnrollSeq}
      />

      {/* 1. Encrypted Backup Export & Import */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleEncryptedExport}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-[#635BDB]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Export Encrypted Backup
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Encrypts all {items.length} decrypted item(s) locally using Argon2id + AES-256-GCM
            with a backup passphrase.
          </p>
          <input
            type="password"
            value={backupPass}
            onChange={(e) => setBackupPass(e.target.value)}
            placeholder="Backup passphrase (min 8 chars)"
            autoComplete="new-password"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="submit"
              disabled={workingBackup || items.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              Export Encrypted JSON
            </button>
            <button
              type="button"
              onClick={() => setPlaintextModalOpen(true)}
              className="text-[11px] font-medium text-rose-600 hover:underline"
            >
              Plaintext Export (Requires Re-Auth)
            </button>
          </div>
        </form>

        <form
          onSubmit={handleEncryptedImport}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#635BDB]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Import Encrypted Backup
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                file.text().then(setImportFileText).catch(() => {});
              }}
              className="text-xs text-slate-600"
            />
            <select
              value={importVaultId}
              onChange={(e) => setImportVaultId(e.target.value)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
            >
              {vaults
                .filter((v) => v.role !== 'VIEWER')
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    Into: {v.name}
                  </option>
                ))}
            </select>
          </div>
          <input
            type="password"
            value={importPass}
            onChange={(e) => setImportPass(e.target.value)}
            placeholder="Backup passphrase"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <button
            type="submit"
            disabled={workingBackup || !importFileText}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Upload className="h-3.5 w-3.5" />
            Decrypt & Import Items
          </button>
        </form>
      </div>

      {/* 2. Zero-Knowledge Recovery Keys */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 h-4 w-4 text-[#635BDB]" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Zero-Knowledge Recovery Key
            </h3>
            <p className="text-xs text-slate-500">
              Allows you to reset a forgotten Master Password or Secret Key without administrator
              access. Store the generated Recovery Key offline.
            </p>
          </div>
        </div>

        {generatedRecoveryKey && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-emerald-800">
              Save Your New Recovery Key Offline (Shown Once)
            </div>
            <div className="rounded-lg border border-emerald-200 bg-white p-2.5 font-mono text-xs font-bold text-slate-900 select-all break-all">
              {generatedRecoveryKey}
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(generatedRecoveryKey);
                setCopiedRec(true);
                window.setTimeout(() => setCopiedRec(false), 1800);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white"
            >
              {copiedRec ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedRec ? 'Copied' : 'Copy Recovery Key'}
            </button>
          </div>
        )}

        <form onSubmit={handleCreateRecoveryKey} className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <input
            type="text"
            value={recLabel}
            onChange={(e) => setRecLabel(e.target.value)}
            placeholder="Key label"
            className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <input
            type="password"
            value={recMaster}
            onChange={(e) => setRecMaster(e.target.value)}
            placeholder="Current Master Password"
            className="h-9 rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <input
            type="text"
            value={recSecret}
            onChange={(e) => setRecSecret(e.target.value)}
            placeholder="Current Secret Key (AV1-...)"
            className="h-9 rounded-[10px] border border-slate-200 px-3 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={creatingRec || !recMaster || !recSecret}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {creatingRec ? 'Generating...' : 'Create Recovery Key'}
          </button>
        </form>

        {recoveryKeys.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {recoveryKeys.map((rk) => {
              const inactive = Boolean(rk.revokedAt || rk.usedAt);
              return (
                <div key={rk.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">{rk.label}</span>
                    <span className="ml-2 text-[11px] text-slate-400">
                      Created {formatTimestamp(rk.createdAt)}
                      {rk.usedAt && ` · Used ${formatTimestamp(rk.usedAt)}`}
                      {rk.revokedAt && ' · Revoked'}
                    </span>
                  </div>
                  {!inactive && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await revokeRecoveryKeyAction({ recoveryKeyId: rk.id });
                        if (res.ok) {
                          setRecoveryKeys((prev) =>
                            prev.map((x) =>
                              x.id === rk.id
                                ? { ...x, revokedAt: new Date().toISOString() }
                                : x
                            )
                          );
                          onNotify('Recovery key revoked', 'default');
                        }
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 px-2 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Ban className="h-3 w-3" />
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Device & Session Management */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Monitor className="h-4 w-4 text-[#635BDB]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Vault Device Sessions
          </h3>
        </div>
        {devices.length === 0 ? (
          <p className="text-xs text-slate-400">No active device sessions recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {devices.map((dev) => (
              <div key={dev.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800">{dev.deviceLabel}</span>
                    {dev.isCurrent && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Current Device
                      </span>
                    )}
                    {dev.revokedAt && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                        Revoked
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Last active {formatTimestamp(dev.lastActiveAt)}
                  </div>
                </div>
                {!dev.revokedAt && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await revokeVaultDeviceAction({ deviceId: dev.id });
                      if (!res.ok) {
                        onNotify(res.error, 'danger');
                        return;
                      }
                      if (res.data.revokedSelf) {
                        onVaultLocked();
                      } else {
                        setDevices((prev) =>
                          prev.map((d) =>
                            d.id === dev.id
                              ? { ...d, revokedAt: new Date().toISOString() }
                              : d
                          )
                        );
                        onNotify('Device session revoked', 'default');
                      }
                    }}
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded border border-rose-200 px-2.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50'
                    )}
                  >
                    Revoke Session
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Security & Auto-Lock Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
              Vault Security & Auto-Lock Controls
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Memory-only keys clear automatically on timeout, sign-out, or tab locking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <span>Auto-lock after</span>
              <select
                value={inactivityMinutes}
                onChange={(e) => onChangeInactivity(Number(e.target.value))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={60}>60 min</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={lockOnTabHide}
                onChange={(e) => onToggleLockOnTabHide(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
              />
              <span>Lock immediately on tab switch</span>
            </label>
          </div>
        </div>
      </div>

      {/* Plaintext Export Confirmation + Re-auth Modal */}
      <Modal
        open={plaintextModalOpen}
        onClose={() => setPlaintextModalOpen(false)}
        title="Plaintext Export (High Risk)"
        subtitle="Requires explicit confirmation and recent credential re-authentication."
        maxWidth="480px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPlaintextModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="plaintext-export-form"
              disabled={exportingPlaintext || !plaintextAck}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {exportingPlaintext ? 'Verifying...' : 'Export Plaintext JSON'}
            </button>
          </>
        }
      >
        <form id="plaintext-export-form" onSubmit={handlePlaintextExport} className="space-y-3.5">
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>
              Plaintext exports contain unencrypted passwords, API secrets, and notes. Prefer
              encrypted backups whenever possible.
            </span>
          </div>

          <input
            type="password"
            required
            value={reauthMaster}
            onChange={(e) => setReauthMaster(e.target.value)}
            placeholder="Re-enter Master Password"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <input
            type="text"
            required
            value={reauthSecret}
            onChange={(e) => setReauthSecret(e.target.value)}
            placeholder="Re-enter Secret Key (AV1-...)"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs"
          />

          <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={plaintextAck}
              onChange={(e) => setPlaintextAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600"
            />
            <span>
              I understand this export is unencrypted plaintext and take responsibility for
              securing and deleting the file.
            </span>
          </label>
        </form>
      </Modal>
    </div>
  );
}
