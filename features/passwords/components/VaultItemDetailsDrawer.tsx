'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  RotateCcw,
  Share2,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn, formatTimestamp } from '@/lib/utils';
import { listItemVersionsAction, restoreItemVersionAction } from '../actions/history.actions';
import { decryptVaultItemEnvelope } from '../lib/crypto';
import { ITEM_TYPE_META } from '../lib/item-meta';
import { extractTotpConfigFromPayload, generateTotpToken } from '../lib/totp';
import type {
  DecryptedVaultItem,
  DecryptedVaultPayload,
  VaultItemDTO,
  VaultSummaryDTO,
} from '../types';
import { ItemTypeIcon, VaultIcon } from './VaultIcon';

function toSafeHttpUrl(rawUrl?: string): string | null {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface FieldRowProps {
  label: string;
  value?: string;
  secret?: boolean;
  multiline?: boolean;
  isUrl?: boolean;
  canCopy: boolean;
  copiedKey: string | null;
  fieldKey: string;
  onCopy: (key: string, value: string, label: string) => void;
}

function DetailFieldRow({
  label,
  value,
  secret = false,
  multiline = false,
  isUrl = false,
  canCopy,
  copiedKey,
  fieldKey,
  onCopy,
}: FieldRowProps) {
  const [revealed, setRevealed] = useState(false);
  if (!value) return null;

  const isCopied = copiedKey === fieldKey;
  const safeHref = isUrl ? toSafeHttpUrl(value) : null;

  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <div className="flex items-center gap-1">
          {secret && (
            <button
              type="button"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            </button>
          )}
          {canCopy && (
            <button
              type="button"
              onClick={() => onCopy(fieldKey, value, label)}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {isCopied ? (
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
          )}
        </div>
      </div>

      <div className="mt-1">
        {isUrl && safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#635BDB] hover:underline break-all"
          >
            <span>{value}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        ) : (
          <div
            className={cn(
              'text-xs text-slate-900 break-all',
              (secret || multiline) && 'font-mono',
              multiline && 'whitespace-pre-wrap'
            )}
          >
            {secret && !revealed ? '••••••••••••' : value}
          </div>
        )}
      </div>
    </div>
  );
}

interface VaultItemDetailsDrawerProps {
  item: DecryptedVaultItem | null;
  vault: VaultSummaryDTO | null;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  copiedKey: string | null;
  onClose: () => void;
  onCopySecret: (key: string, value: string, label: string) => void;
  onToggleFavorite: (item: DecryptedVaultItem) => void;
  onShare: (item: DecryptedVaultItem) => void;
  onEdit: (item: DecryptedVaultItem) => void;
  onDelete: (item: DecryptedVaultItem) => void;
  onVersionRestored: (item: DecryptedVaultItem, rawDto: VaultItemDTO) => void;
}

export function VaultItemDetailsDrawer({
  item,
  vault,
  getVaultKey,
  copiedKey,
  onClose,
  onCopySecret,
  onToggleFavorite,
  onShare,
  onEdit,
  onDelete,
  onVersionRestored,
}: VaultItemDetailsDrawerProps) {
  const p = item?.payload;
  const meta = p ? ITEM_TYPE_META[p.type] : null;
  const totpConfig = p ? extractTotpConfigFromPayload(p) : null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [versionsState, setVersionsState] = useState<{
    itemId: string;
    open: boolean;
    items: Array<{ id: string; versionNumber: number; createdAt: string; payload: DecryptedVaultPayload }>;
  }>({ itemId: '', open: false, items: [] });
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const versionsOpen = Boolean(item && versionsState.itemId === item.id && versionsState.open);
  const versions = item && versionsState.itemId === item.id ? versionsState.items : [];

  useEffect(() => {
    if (!item || !totpConfig) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [item, totpConfig]);

  const handleLoadVersions = async () => {
    if (!item) return;
    if (versionsOpen) {
      setVersionsState((prev) => ({ ...prev, open: false }));
      return;
    }
    const targetItemId = item.id;
    setVersionsState({ itemId: targetItemId, open: true, items: [] });
    setLoadingVersions(true);
    const res = await listItemVersionsAction({ vaultId: item.vaultId, itemId: item.id });
    setLoadingVersions(false);
    if (!res.ok) return;

    const vKey = getVaultKey(item.vaultId);
    if (!vKey) return;
    const decryptedMaybe = await Promise.all(
      res.data.versions.map(async (v) => {
        try {
          const vp = await decryptVaultItemEnvelope(v, vKey);
          return {
            id: v.id,
            versionNumber: v.versionNumber,
            createdAt: v.createdAt,
            payload: vp,
          };
        } catch {
          return null;
        }
      })
    );
    const decrypted = decryptedMaybe.filter(
      (
        entry
      ): entry is {
        id: string;
        versionNumber: number;
        createdAt: string;
        payload: DecryptedVaultPayload;
      } => entry !== null
    );
    setVersionsState({ itemId: targetItemId, open: true, items: decrypted });
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!item) return;
    const vKey = getVaultKey(item.vaultId);
    if (!vKey) return;
    setRestoringId(versionId);
    const res = await restoreItemVersionAction({
      vaultId: item.vaultId,
      itemId: item.id,
      versionId,
    });
    setRestoringId(null);
    if (!res.ok) return;

    const decrypted = await decryptVaultItemEnvelope(res.data.item, vKey);
    onVersionRestored(
      {
        id: res.data.item.id,
        vaultId: res.data.item.vaultId,
        favorite: res.data.item.favorite,
        createdAt: res.data.item.createdAt,
        updatedAt: res.data.item.updatedAt,
        payload: decrypted,
      },
      res.data.item
    );
    setVersionsState((prev) => ({ ...prev, open: false }));
  };

  let totpState = null;
  if (totpConfig) {
    try {
      totpState = generateTotpToken(totpConfig, nowMs);
    } catch {
      totpState = null;
    }
  }

  const canCopy = vault?.canCopySecrets ?? true;
  const canEdit = vault ? vault.role !== 'VIEWER' : true;
  const canDelete = vault ? vault.canDeleteItems && vault.role !== 'VIEWER' : true;

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      title={p?.title ?? 'Item Details'}
      subtitle={meta ? `${meta.label} · ${p?.category ?? 'Work'}` : undefined}
      variant="drawer"
      maxWidth="540px"
      footer={
        item ? (
          <div className="flex w-full items-center justify-between gap-2">
            {canDelete ? (
              <button
                type="button"
                onClick={() => onDelete(item)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-white px-3 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => onShare(item)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                Done
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {item && p && meta && (
        <div className="space-y-5">
          {/* Overview */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
                <ItemTypeIcon type={p.type} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                      meta.badgeClass
                    )}
                  >
                    {meta.label}
                  </span>
                  {vault && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      <VaultIcon icon={vault.icon} className="h-2.5 w-2.5" />
                      {vault.name}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => onToggleFavorite(item)}
                aria-label={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                className={cn(
                  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
                  item.favorite
                    ? 'border-amber-200 bg-amber-50 text-amber-500'
                    : 'border-slate-200 bg-white text-slate-400 hover:text-amber-500'
                )}
              >
                <Star className={cn('h-4 w-4', item.favorite && 'fill-amber-400')} />
              </button>
            )}
          </div>

          {/* Credentials / Fields */}
          <div className="space-y-2.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Credentials & Details
            </h4>
            <DetailFieldRow label="Username" value={p.username} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-user" onCopy={onCopySecret} />
            <DetailFieldRow label="Email" value={p.email} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-email" onCopy={onCopySecret} />
            <DetailFieldRow label="Password" value={p.password} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-pass" onCopy={onCopySecret} />
            {totpState && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#5249C9]">
                    <ShieldCheck className="h-3 w-3" />
                    One-Time Password ({totpState.algorithm})
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold tabular-nums text-[#5249C9]">
                      {totpState.remainingSeconds}s
                    </span>
                    {canCopy && (
                      <button
                        type="button"
                        onClick={() => onCopySecret('d-totp', totpState.code, 'OTP code')}
                        className="inline-flex h-6 items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 text-[10px] font-medium text-[#5249C9] hover:bg-indigo-50"
                      >
                        {copiedKey === 'd-totp' ? (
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
                    )}
                  </div>
                </div>
                <div className="font-mono text-lg font-bold tracking-widest text-slate-900">
                  {totpState.formattedCode}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-500',
                      totpState.remainingSeconds <= 5 ? 'bg-rose-500' : 'bg-[#635BDB]'
                    )}
                    style={{ width: `${totpState.progressPct}%` }}
                  />
                </div>
              </div>
            )}
            <DetailFieldRow label="Website URL" value={p.url} isUrl canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-url" onCopy={onCopySecret} />

            {/* Note */}
            <DetailFieldRow label="Secure Note Content" value={p.content} multiline canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-content" onCopy={onCopySecret} />
            {p.tags && p.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {p.tags.map((tag) => (
                  <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {/* Credit Card */}
            <DetailFieldRow label="Cardholder Name" value={p.cardholderName} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-ch" onCopy={onCopySecret} />
            <DetailFieldRow label="Card Number" value={p.cardNumber} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-cn" onCopy={onCopySecret} />
            <DetailFieldRow label="Expiration Date" value={p.expiryDate} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-exp" onCopy={onCopySecret} />
            <DetailFieldRow label="CVV" value={p.cvv} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-cvv" onCopy={onCopySecret} />
            <DetailFieldRow label="Billing Address" value={p.billingAddress} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-bill" onCopy={onCopySecret} />

            {/* Identity */}
            <DetailFieldRow label="Full Name" value={p.fullName} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-fn" onCopy={onCopySecret} />
            <DetailFieldRow label="Phone" value={p.phone} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-ph" onCopy={onCopySecret} />
            <DetailFieldRow label="Date of Birth" value={p.dateOfBirth} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-dob" onCopy={onCopySecret} />
            <DetailFieldRow label="Address" value={p.address} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-addr" onCopy={onCopySecret} />

            {/* API Key */}
            <DetailFieldRow label="Service / Provider" value={p.serviceProvider} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-svc" onCopy={onCopySecret} />
            <DetailFieldRow label="Environment" value={p.environment} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-env" onCopy={onCopySecret} />
            <DetailFieldRow label="API Key" value={p.apiKey} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-ak" onCopy={onCopySecret} />
            <DetailFieldRow label="API Secret" value={p.apiSecret} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-as" onCopy={onCopySecret} />
            <DetailFieldRow label="Expiration Date" value={p.expirationDate} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-aexp" onCopy={onCopySecret} />

            {/* SSH Key */}
            <DetailFieldRow label="Fingerprint" value={p.fingerprint} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-fp" onCopy={onCopySecret} />
            <DetailFieldRow label="Public Key" value={p.publicKey} multiline canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-pub" onCopy={onCopySecret} />
            <DetailFieldRow label="Private Key" value={p.privateKey} secret multiline canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-priv" onCopy={onCopySecret} />
            <DetailFieldRow label="Passphrase" value={p.passphrase} secret canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-pp" onCopy={onCopySecret} />

            {/* Database */}
            <DetailFieldRow label="Database Type" value={p.databaseType} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-dbt" onCopy={onCopySecret} />
            <DetailFieldRow label="Host" value={p.host} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-host" onCopy={onCopySecret} />
            <DetailFieldRow label="Port" value={p.port} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-port" onCopy={onCopySecret} />
            <DetailFieldRow label="Database Name" value={p.databaseName} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-dbn" onCopy={onCopySecret} />
            <DetailFieldRow label="Connection String" value={p.connectionInfo} secret multiline canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-conn" onCopy={onCopySecret} />

            {/* Wi-Fi */}
            <DetailFieldRow label="Network Name (SSID)" value={p.networkName} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-ssid" onCopy={onCopySecret} />
            <DetailFieldRow label="Security Protocol" value={p.securityType} canCopy={canCopy} copiedKey={copiedKey} fieldKey="d-sec" onCopy={onCopySecret} />
          </div>

          {/* Custom Fields */}
          {p.customFields && p.customFields.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Custom Fields
              </h4>
              {p.customFields.map((cf) => (
                <DetailFieldRow
                  key={cf.id}
                  label={cf.label}
                  value={cf.value}
                  secret={cf.type === 'password'}
                  isUrl={cf.type === 'url'}
                  canCopy={canCopy}
                  copiedKey={copiedKey}
                  fieldKey={`d-cf-${cf.id}`}
                  onCopy={onCopySecret}
                />
              ))}
            </div>
          )}

          {/* Notes */}
          {p.notes && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Notes
              </h4>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs text-slate-700 whitespace-pre-wrap">
                {p.notes}
              </div>
            </div>
          )}

          {/* Version History */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <History className="h-3.5 w-3.5 text-[#635BDB]" />
                Password & Version History
              </div>
              <button
                type="button"
                onClick={() => void handleLoadVersions()}
                className="text-[11px] font-medium text-[#635BDB] hover:underline"
              >
                {versionsOpen ? 'Hide' : 'View History'}
              </button>
            </div>

            {versionsOpen && (
              <div className="space-y-2 pt-1">
                {loadingVersions ? (
                  <p className="text-[11px] text-slate-400">Decrypting history...</p>
                ) : versions.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No previous versions recorded yet.
                  </p>
                ) : (
                  versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800">
                          v{ver.versionNumber} · {ver.payload.title}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatTimestamp(ver.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canCopy && (ver.payload.password || ver.payload.apiSecret) && (
                          <button
                            type="button"
                            onClick={() =>
                              onCopySecret(
                                `ver-${ver.id}`,
                                ver.payload.password || ver.payload.apiSecret || '',
                                'Previous secret'
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600"
                          >
                            Copy
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            disabled={restoringId === ver.id}
                            onClick={() => void handleRestoreVersion(ver.id)}
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-[#5249C9]"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Restore
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Metadata */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-[11px] text-slate-500 space-y-1">
            <div className="flex justify-between">
              <span>Encryption</span>
              <span className="font-mono text-slate-700">AES-256-GCM Envelope</span>
            </div>
            <div className="flex justify-between">
              <span>Created</span>
              <span>{formatTimestamp(item.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Last Updated</span>
              <span>{formatTimestamp(item.updatedAt)}</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
