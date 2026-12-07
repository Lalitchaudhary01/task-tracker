'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Edit3, Plus, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/utils';
import { extractTotpConfigFromPayload, generateTotpToken } from '../lib/totp';
import type { DecryptedVaultItem, VaultSummaryDTO } from '../types';
import { VaultIcon } from './VaultIcon';

interface AuthenticatorPanelProps {
  items: DecryptedVaultItem[];
  vaultMap: Map<string, VaultSummaryDTO>;
  copiedKey: string | null;
  onCopyOtp: (key: string, code: string, itemId: string) => void;
  onAddAuthenticator: () => void;
  onEditItem: (item: DecryptedVaultItem) => void;
}

export function AuthenticatorPanel({
  items,
  vaultMap,
  copiedKey,
  onCopyOtp,
  onAddAuthenticator,
  onEditItem,
}: AuthenticatorPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const totpItems = useMemo(
    () =>
      items
        .map((item) => ({
          item,
          config: extractTotpConfigFromPayload(item.payload),
        }))
        .filter(
          (entry): entry is { item: DecryptedVaultItem; config: NonNullable<typeof entry.config> } =>
            entry.config !== null
        ),
    [items]
  );

  useEffect(() => {
    if (totpItems.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [totpItems.length]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Built-in TOTP Authenticator
            </h2>
            <p className="text-xs text-slate-500">
              Generates time-based 6/8-digit codes locally for your saved Login items. To protect
              this vault itself with 3-step Google Authenticator 2FA, open{' '}
              <span className="font-medium text-slate-700">Security &amp; 2FA</span>.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddAuthenticator}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Authenticator
        </button>
      </div>

      {totpItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="No authenticator codes configured"
          description="Add a Base32 TOTP secret or otpauth:// URI to any Login item to generate live 30-second verification codes."
          action={
            <button
              type="button"
              onClick={onAddAuthenticator}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add First Authenticator
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {totpItems.map(({ item, config }) => {
            let token;
            try {
              token = generateTotpToken(config, nowMs);
            } catch {
              return null;
            }
            const vault = vaultMap.get(item.vaultId);
            const copyId = `auth-otp-${item.id}`;
            const isCopied = copiedKey === copyId;
            const canCopy = vault?.canCopySecrets ?? true;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {token.issuer || item.payload.title}
                      </h3>
                      {vault && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          <VaultIcon icon={vault.icon} className="h-2.5 w-2.5" />
                          {vault.name}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {token.account || item.payload.title}
                    </p>
                  </div>

                  {vault?.role !== 'VIEWER' && (
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      aria-label={`Edit ${item.payload.title}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5">
                  <div className="font-mono text-xl font-bold tracking-widest text-slate-900 tabular-nums">
                    {token.formattedCode}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums',
                        token.remainingSeconds <= 5
                          ? 'border-rose-200 bg-rose-50 text-rose-600'
                          : 'border-indigo-200 bg-white text-[#5249C9]'
                      )}
                    >
                      {token.remainingSeconds}
                    </span>
                    {canCopy && (
                      <button
                        type="button"
                        onClick={() => onCopyOtp(copyId, token.code, item.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-500',
                      token.remainingSeconds <= 5 ? 'bg-rose-500' : 'bg-[#635BDB]'
                    )}
                    style={{ width: `${token.progressPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
