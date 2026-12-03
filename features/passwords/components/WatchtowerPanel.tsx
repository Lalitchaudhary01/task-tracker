'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CopyCheck,
  Edit3,
  FileWarning,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  analyzeVaultHealth,
  checkPasswordBreachesKAnonymity,
  type WatchtowerIssueItem,
} from '../lib/watchtower';
import type { DecryptedVaultItem, VaultSummaryDTO } from '../types';
import { VaultIcon } from './VaultIcon';

interface WatchtowerPanelProps {
  items: DecryptedVaultItem[];
  vaultMap: Map<string, VaultSummaryDTO>;
  onFixItem: (item: DecryptedVaultItem) => void;
}

export function WatchtowerPanel({
  items,
  vaultMap,
  onFixItem,
}: WatchtowerPanelProps) {
  const [breachMap, setBreachMap] = useState<Map<string, number> | undefined>(undefined);
  const [checkingBreaches, setCheckingBreaches] = useState(false);
  const [breachSummary, setBreachSummary] = useState<string>('');
  const [activeBucket, setActiveBucket] = useState<
    | 'compromised'
    | 'weak'
    | 'reused'
    | 'missing2fa'
    | 'old'
    | 'expiring'
    | 'incomplete'
  >('weak');

  const report = useMemo(
    () => analyzeVaultHealth(items, undefined, breachMap),
    [items, breachMap]
  );

  const handleRunBreachCheck = async () => {
    setCheckingBreaches(true);
    setBreachSummary('');
    try {
      const res = await checkPasswordBreachesKAnonymity(items);
      setBreachMap(res.breachMap);
      if (res.breachMap.size > 0) {
        setActiveBucket('compromised');
      }
      setBreachSummary(
        res.failedPrefixes > 0
          ? `Checked ${res.checkedCount} credential(s) via 5-char SHA-1 prefixes (${res.failedPrefixes} prefix lookup(s) failed).`
          : `Checked ${res.checkedCount} credential(s) locally via k-anonymity (${res.prefixesSent.length} unique 5-char prefix queries).`
      );
    } finally {
      setCheckingBreaches(false);
    }
  };

  const scoreTone =
    report.securityScore >= 85
      ? 'text-emerald-600 bg-emerald-50 border-emerald-200'
      : report.securityScore >= 60
      ? 'text-amber-600 bg-amber-50 border-amber-200'
      : 'text-rose-600 bg-rose-50 border-rose-200';

  const summaryCards = [
    {
      key: 'compromised' as const,
      label: 'Compromised',
      count: report.compromisedPasswords.length,
      icon: <ShieldAlert className="h-4 w-4 text-rose-600" />,
      tone: 'border-rose-200 bg-rose-50/50',
    },
    {
      key: 'weak' as const,
      label: 'Weak Passwords',
      count: report.weakPasswords.length,
      icon: <AlertTriangle className="h-4 w-4 text-amber-600" />,
      tone: 'border-amber-200 bg-amber-50/50',
    },
    {
      key: 'reused' as const,
      label: 'Reused Passwords',
      count: report.reusedItemCount,
      icon: <CopyCheck className="h-4 w-4 text-orange-600" />,
      tone: 'border-orange-200 bg-orange-50/50',
    },
    {
      key: 'missing2fa' as const,
      label: 'Missing 2FA',
      count: report.missing2FA.length,
      icon: <KeyRound className="h-4 w-4 text-[#635BDB]" />,
      tone: 'border-indigo-200 bg-indigo-50/50',
    },
    {
      key: 'old' as const,
      label: 'Old (>180d)',
      count: report.oldPasswords.length,
      icon: <CalendarClock className="h-4 w-4 text-sky-600" />,
      tone: 'border-sky-200 bg-sky-50/50',
    },
    {
      key: 'expiring' as const,
      label: 'Expiring / Expired',
      count: report.expiringCredentials.length,
      icon: <CalendarClock className="h-4 w-4 text-purple-600" />,
      tone: 'border-purple-200 bg-purple-50/50',
    },
    {
      key: 'incomplete' as const,
      label: 'Incomplete',
      count: report.incompleteCredentials.length,
      icon: <FileWarning className="h-4 w-4 text-slate-600" />,
      tone: 'border-slate-200 bg-slate-50/70',
    },
  ];

  const renderIssueList = (issues: WatchtowerIssueItem[], emptyLabel: string) => {
    if (issues.length === 0) {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-xs text-slate-500 justify-center">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <span>{emptyLabel}</span>
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
        {issues.map(({ item, reason }) => {
          const vault = vaultMap.get(item.vaultId);
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-xs font-semibold text-slate-900">
                    {item.payload.title}
                  </span>
                  {vault && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-500">
                      <VaultIcon icon={vault.icon} className="h-2.5 w-2.5" />
                      {vault.name}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">{reason}</p>
              </div>
              {vault?.role !== 'VIEWER' && (
                <button
                  type="button"
                  onClick={() => onFixItem(item)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3 w-3" />
                  Fix Item
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Score */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-4">
          <div
            className={cn(
              'flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border',
              scoreTone
            )}
          >
            <span className="text-xl font-bold tabular-nums leading-none">
              {report.securityScore}
            </span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase">Score</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Watchtower — Password Health
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Analyzed {report.totalAnalyzed} decrypted item(s) locally in browser memory.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {report.recommendations.slice(0, 2).map((rec, i) => (
                <span
                  key={i}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                >
                  {rec}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            disabled={checkingBreaches || items.length === 0}
            onClick={() => void handleRunBreachCheck()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', checkingBreaches && 'animate-spin')} />
            {checkingBreaches
              ? 'Checking k-Anonymity...'
              : 'Check Breached Passwords'}
          </button>
          <span className="text-[10px] text-slate-400">
            Sends only 5-char SHA-1 prefixes to Have I Been Pwned (never full passwords).
          </span>
        </div>
      </div>

      {breachSummary && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2 text-xs text-[#5249C9]">
          {breachSummary}
        </div>
      )}

      {/* Metric Filter Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        {summaryCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setActiveBucket(card.key)}
            className={cn(
              'rounded-xl border p-3 text-left transition-all',
              activeBucket === card.key
                ? 'border-[#635BDB] ring-2 ring-[#635BDB]/15 bg-white'
                : `${card.tone} hover:border-slate-300`
            )}
          >
            <div className="flex items-center justify-between">
              {card.icon}
              <span className="text-base font-bold tabular-nums text-slate-900">
                {card.count}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] font-medium text-slate-700 truncate">
              {card.label}
            </div>
          </button>
        ))}
      </div>

      {/* Selected Bucket Details */}
      {activeBucket === 'compromised' &&
        renderIssueList(
          report.compromisedPasswords,
          breachMap
            ? 'No compromised passwords detected via HIBP k-anonymity check.'
            : 'Click "Check Breached Passwords" above to run a k-anonymity breach check.'
        )}

      {activeBucket === 'weak' &&
        renderIssueList(report.weakPasswords, 'No weak passwords found.')}

      {activeBucket === 'reused' &&
        (report.reusedGroups.length === 0 ? (
          renderIssueList([], 'No reused passwords detected across your vault.')
        ) : (
          <div className="space-y-3">
            {report.reusedGroups.map((group, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="text-[11px] font-semibold text-orange-700 px-1">
                  Reuse Group #{idx + 1} — {group.items.length} items share the same secret
                </div>
                {renderIssueList(
                  group.items.map((item) => ({
                    item,
                    reason: 'Shares a password with other items in this group',
                  })),
                  ''
                )}
              </div>
            ))}
          </div>
        ))}

      {activeBucket === 'missing2fa' &&
        renderIssueList(report.missing2FA, 'All login items have TOTP 2FA configured.')}

      {activeBucket === 'old' &&
        renderIssueList(report.oldPasswords, 'No passwords older than 180 days.')}

      {activeBucket === 'expiring' &&
        renderIssueList(
          report.expiringCredentials,
          'No cards or API keys expiring within 30 days.'
        )}

      {activeBucket === 'incomplete' &&
        renderIssueList(
          report.incompleteCredentials,
          'All analyzed credentials have their core fields filled.'
        )}
    </div>
  );
}
