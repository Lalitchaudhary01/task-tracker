'use client';

import React, { useState } from 'react';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn } from '@/lib/utils';
import {
  archiveVaultAction,
  createVaultAction,
  deleteVaultAction,
  updateVaultAction,
} from '../actions/vault.actions';
import {
  generateVaultKey,
  getVaultEnvelopeAad,
  wrapVaultKey,
} from '../lib/crypto';
import type { VaultIconName, VaultSummaryDTO } from '../types';
import { VaultIcon } from './VaultIcon';

const VAULT_ICONS: VaultIconName[] = [
  'shield',
  'briefcase',
  'code',
  'landmark',
  'folder',
  'globe',
  'server',
  'lock',
];

const VAULT_PRESETS: Array<{ name: string; icon: VaultIconName }> = [
  { name: 'Company Credentials', icon: 'briefcase' },
  { name: 'Development & Infrastructure', icon: 'code' },
  { name: 'Marketing & Advertising', icon: 'globe' },
  { name: 'Finance & Accounts', icon: 'landmark' },
  { name: 'Client Projects', icon: 'folder' },
];

interface VaultManageModalProps {
  open: boolean;
  userId: string;
  editingVault: VaultSummaryDTO | null;
  getAukKey: () => CryptoKey | null;
  onClose: () => void;
  onCreated: (vault: VaultSummaryDTO, vaultKey: CryptoKey, expiresAt: number) => void;
  onUpdated: (vaultId: string, name: string, icon: VaultIconName, expiresAt: number) => void;
  onArchived: (vaultId: string, archived: boolean, expiresAt: number) => void;
  onDeleted: (vaultId: string, expiresAt: number) => void;
  onVaultLocked: () => void;
}

function VaultManageFormBody({
  userId,
  editingVault,
  getAukKey,
  onClose,
  onCreated,
  onUpdated,
  onArchived,
  onDeleted,
  onVaultLocked,
}: Omit<VaultManageModalProps, 'open'>) {
  const [name, setName] = useState(editingVault?.name ?? '');
  const [icon, setIcon] = useState<VaultIconName>(editingVault?.icon ?? 'folder');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Vault name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      if (editingVault) {
        const res = await updateVaultAction({
          vaultId: editingVault.id,
          name: name.trim(),
          icon,
        });
        if (!res.ok) {
          if (res.error.toLowerCase().includes('locked')) {
            onClose();
            onVaultLocked();
          } else {
            setError(res.error);
          }
          return;
        }
        onUpdated(res.data.vaultId, res.data.name, res.data.icon, res.data.expiresAt);
        onClose();
        return;
      }

      const aukKey = getAukKey();
      if (!aukKey) {
        onClose();
        onVaultLocked();
        return;
      }

      // Each vault gets its own fresh independent 256-bit AES-GCM key.
      const vaultKey = await generateVaultKey();
      const aad = getVaultEnvelopeAad('A256GCM-V2', userId);
      const wrapped = await wrapVaultKey(vaultKey, aukKey, aad);

      const res = await createVaultAction({
        name: name.trim(),
        icon,
        wrappedKey: wrapped.wrappedKey,
        keyIv: wrapped.keyIv,
        keyTag: wrapped.keyTag,
        wrappingAlg: 'A256GCM-V2',
      });

      if (!res.ok) {
        if (res.error.toLowerCase().includes('locked')) {
          onClose();
          onVaultLocked();
        } else {
          setError(res.error);
        }
        return;
      }

      onCreated(res.data.vault, vaultKey, res.data.expiresAt);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save vault.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!editingVault) return;
    setSaving(true);
    const res = await archiveVaultAction({
      vaultId: editingVault.id,
      archived: !editingVault.isArchived,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onArchived(res.data.vaultId, res.data.archived, res.data.expiresAt);
    onClose();
  };

  const handleConfirmDelete = async () => {
    if (!editingVault) return;
    setConfirmDeleteOpen(false);
    setSaving(true);
    const res = await deleteVaultAction({ vaultId: editingVault.id });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDeleted(res.data.vaultId, res.data.expiresAt);
    onClose();
  };

  return (
    <>
      <form id="vault-manage-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </div>
        )}

        {!editingVault && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">Quick Templates</div>
            <div className="flex flex-wrap gap-1.5">
              {VAULT_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setName(preset.name);
                    setIcon(preset.icon);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#635BDB]/50 hover:bg-indigo-50/40"
                >
                  <VaultIcon icon={preset.icon} className="h-3 w-3 text-[#635BDB]" />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Vault Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Development & Infrastructure"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Vault Icon
          </label>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {VAULT_ICONS.map((ic) => (
              <button
                key={ic}
                type="button"
                onClick={() => setIcon(ic)}
                aria-label={`Icon ${ic}`}
                className={cn(
                  'flex h-10 items-center justify-center rounded-xl border transition-colors',
                  icon === ic
                    ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                )}
              >
                <VaultIcon icon={ic} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </div>

        {editingVault && !editingVault.isPersonal && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleToggleArchive()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {editingVault.isArchived ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                  Restore Vault
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5 text-amber-600" />
                  Archive Vault
                </>
              )}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-medium text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Vault
            </button>
          </div>
        )}

        <input type="hidden" value={saving ? '1' : '0'} />
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
        title={editingVault ? `Delete "${editingVault.name}"?` : 'Delete vault?'}
        description="This permanently removes the vault and all encrypted items inside it. This cannot be undone."
        confirmLabel="Delete Vault"
        variant="danger"
      />
    </>
  );
}

export function VaultManageModal(props: VaultManageModalProps) {
  const { open, editingVault, onClose } = props;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingVault ? `Manage ${editingVault.name}` : 'Create New Vault'}
      subtitle={
        editingVault
          ? 'Rename vault, update icon, archive, or delete.'
          : 'Creates a dedicated vault with its own independent 256-bit AES-GCM encryption key.'
      }
      maxWidth="520px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="vault-manage-form"
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            {editingVault ? 'Save Vault' : 'Create Vault'}
          </button>
        </>
      }
    >
      {open && (
        <VaultManageFormBody
          key={editingVault?.id ?? 'new-vault'}
          userId={props.userId}
          editingVault={editingVault}
          getAukKey={props.getAukKey}
          onClose={onClose}
          onCreated={props.onCreated}
          onUpdated={props.onUpdated}
          onArchived={props.onArchived}
          onDeleted={props.onDeleted}
          onVaultLocked={props.onVaultLocked}
        />
      )}
    </Modal>
  );
}
