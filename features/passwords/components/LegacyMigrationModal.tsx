'use client';

import React, { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import {
  commitLegacyMigrationAction,
  fetchLegacyEntriesForMigrationAction,
} from '../actions/migration.actions';
import { decryptVaultItemEnvelope, encryptVaultItemPayload } from '../lib/crypto';
import type { DecryptedVaultPayload, VaultItemDTO } from '../types';

interface LegacyMigrationModalProps {
  open: boolean;
  vaultId: string;
  getVaultKey: () => CryptoKey | null;
  legacyCount: number;
  userEmail: string;
  onClose: () => void;
  onMigrated: (payload: {
    items: VaultItemDTO[];
    migratedCount: number;
    expiresAt: number;
  }) => void;
}

export function LegacyMigrationModal({
  open,
  vaultId,
  getVaultKey,
  legacyCount,
  userEmail,
  onClose,
  onMigrated,
}: LegacyMigrationModalProps) {
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');

  const handleMigrate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const vaultKey = getVaultKey();
    if (!vaultKey) {
      setError('Unlock your Zero-Knowledge Vault before migrating legacy items.');
      return;
    }
    if (!loginPassword) {
      setError('Enter your ArthoVista account login password.');
      return;
    }

    setMigrating(true);
    setStatusText('Verifying account password & reading legacy encrypted items...');

    try {
      const fetchRes = await fetchLegacyEntriesForMigrationAction({ loginPassword });
      if (!fetchRes.ok) {
        setError(fetchRes.error);
        setStatusText('');
        return;
      }

      const records = fetchRes.data.records;
      if (records.length === 0) {
        setStatusText('');
        onClose();
        return;
      }

      setStatusText(`Encrypting ${records.length} item(s) client-side with AES-256-GCM...`);
      const encryptedEnvelopes = [];

      for (const rec of records) {
        const payload: DecryptedVaultPayload = {
          version: 1,
          type: 'login',
          title: rec.title,
          category: rec.category || 'Work',
          username: rec.username,
          password: rec.password,
          url: rec.url,
          notes: rec.notes,
          customFields: [],
        };

        const envelope = await encryptVaultItemPayload(payload, vaultKey, vaultId, {
          legacySourceId: rec.id,
        });

        // Verify local integrity before sending encrypted envelope to the server.
        const verified = await decryptVaultItemEnvelope(envelope, vaultKey);
        if (verified.title !== payload.title || verified.password !== payload.password) {
          throw new Error(`Integrity check failed for "${rec.title}". Migration aborted.`);
        }

        encryptedEnvelopes.push({
          ...envelope,
          legacySourceId: rec.id,
        });
      }

      setStatusText('Saving encrypted envelopes and preserving legacy backup...');
      const commitRes = await commitLegacyMigrationAction({
        vaultId,
        items: encryptedEnvelopes,
      });

      if (!commitRes.ok) {
        setError(commitRes.error);
        setStatusText('');
        return;
      }

      setLoginPassword('');
      setStatusText('');
      onMigrated({
        items: commitRes.data.migratedItems,
        migratedCount: commitRes.data.migratedCount,
        expiresAt: commitRes.data.expiresAt,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Migration failed safely.');
      setStatusText('');
    } finally {
      setMigrating(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Migrate Legacy Passwords"
      subtitle="Upgrade older server-encrypted records into your client-side Zero-Knowledge Vault."
      maxWidth="540px"
      footer={
        <>
          <button
            type="button"
            disabled={migrating}
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="legacy-migration-form"
            disabled={migrating}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {migrating ? 'Migrating...' : `Migrate ${legacyCount} Item${legacyCount === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      <form id="legacy-migration-form" onSubmit={handleMigrate} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-semibold">Legacy Trust Boundary Notice</p>
            <p className="text-amber-800 leading-relaxed">
              Your {legacyCount} existing record{legacyCount === 1 ? '' : 's'} were encrypted using
              the legacy server-side key and do not have zero-knowledge protection until migrated.
              During migration, the server temporarily decrypts them after verifying your ArthoVista
              login password, then your browser re-encrypts them locally. Legacy encrypted records
              are retained as a recoverable backup.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        {statusText && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-[#5249C9]">
            {statusText}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            ArthoVista Account Login Password ({userEmail}) <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Enter your ArthoVista login password"
              autoComplete="current-password"
              className="h-9 w-full rounded-[10px] border border-slate-200 pl-3 pr-9 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
