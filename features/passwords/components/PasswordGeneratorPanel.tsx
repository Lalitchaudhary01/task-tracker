'use client';

import React, { useCallback, useState } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_RANDOM_PASSWORD_OPTIONS,
  estimatePasswordStrength,
  generatePassphrase,
  generateRandomPassword,
  type PassphraseOptions,
  type RandomPasswordOptions,
} from '../lib/password-generator';
import { cn } from '@/lib/utils';

interface PasswordGeneratorPanelProps {
  onCopySecret?: (key: string, value: string, label: string) => Promise<void> | void;
  onUsePassword?: (password: string) => void;
  compact?: boolean;
}

export function PasswordGeneratorPanel({
  onCopySecret,
  onUsePassword,
  compact = false,
}: PasswordGeneratorPanelProps) {
  const [mode, setMode] = useState<'random' | 'passphrase'>('random');
  const [randomOpts, setRandomOpts] = useState<RandomPasswordOptions>(
    DEFAULT_RANDOM_PASSWORD_OPTIONS
  );
  const [phraseOpts, setPhraseOpts] = useState<PassphraseOptions>(
    DEFAULT_PASSPHRASE_OPTIONS
  );
  const [generated, setGenerated] = useState<string>(() =>
    generateRandomPassword(DEFAULT_RANDOM_PASSWORD_OPTIONS)
  );
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const regenerate = useCallback(
    (
      nextMode: 'random' | 'passphrase',
      nextRandom: RandomPasswordOptions,
      nextPhrase: PassphraseOptions
    ) => {
      setError('');
      try {
        const value =
          nextMode === 'random'
            ? generateRandomPassword(nextRandom)
            : generatePassphrase(nextPhrase);
        setGenerated(value);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to generate password.');
      }
    },
    []
  );

  const strength = estimatePasswordStrength(generated);

  const handleCopy = async () => {
    if (!generated) return;
    if (onCopySecret) {
      await onCopySecret('generator-output', generated, 'Generated password');
    } else {
      await navigator.clipboard.writeText(generated);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200 bg-white',
        compact ? 'p-3.5 space-y-3' : 'p-5 space-y-5'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Cryptographic Password Generator
          </h3>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('random');
              regenerate('random', randomOpts, phraseOpts);
            }}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              mode === 'random'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            Random Password
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('passphrase');
              regenerate('passphrase', randomOpts, phraseOpts);
            }}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              mode === 'passphrase'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            Passphrase
          </button>
        </div>
      </div>

      {/* Generated Output + Strength */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <code className="min-w-0 flex-1 break-all font-mono text-sm font-semibold text-slate-900 select-all">
            {generated}
          </code>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => regenerate(mode, randomOpts, phraseOpts)}
              aria-label="Regenerate"
              title="Regenerate"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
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
            {onUsePassword && (
              <button
                type="button"
                onClick={() => onUsePassword(generated)}
                className="inline-flex h-8 items-center rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                Use
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className={cn('font-semibold', strength.textColor)}>
              Strength: {strength.label}
            </span>
            <span className="text-slate-400 tabular-nums">
              ~{strength.entropyBits} bits entropy (Web Crypto CSPRNG)
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {[1, 2, 3, 4, 5].map((lvl) => (
              <div
                key={lvl}
                className={cn(
                  'h-1.5 rounded-full transition-colors',
                  lvl <= strength.score ? strength.barColor : 'bg-slate-200'
                )}
              />
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {mode === 'random' ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pg-length" className="font-medium text-slate-700">
                Length (8–128 characters)
              </label>
              <input
                type="number"
                min={8}
                max={128}
                value={randomOpts.length}
                onChange={(e) => {
                  const len = Math.min(128, Math.max(8, Number(e.target.value) || 8));
                  const next = { ...randomOpts, length: len };
                  setRandomOpts(next);
                  regenerate('random', next, phraseOpts);
                }}
                className="h-7 w-16 rounded-md border border-slate-200 px-2 text-center text-xs font-semibold text-slate-800"
              />
            </div>
            <input
              id="pg-length"
              type="range"
              min={8}
              max={128}
              value={randomOpts.length}
              onChange={(e) => {
                const next = { ...randomOpts, length: Number(e.target.value) };
                setRandomOpts(next);
                regenerate('random', next, phraseOpts);
              }}
              className="w-full accent-[#635BDB]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
            {(
              [
                ['uppercase', 'Uppercase (A–Z)'],
                ['lowercase', 'Lowercase (a–z)'],
                ['numbers', 'Numbers (0–9)'],
                ['symbols', 'Symbols (!@#...)'],
                ['excludeAmbiguous', 'Exclude Ambiguous (0O1Il)'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={Boolean(randomOpts[key])}
                  onChange={(e) => {
                    const next = { ...randomOpts, [key]: e.target.checked };
                    setRandomOpts(next);
                    regenerate('random', next, phraseOpts);
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                />
                <span className="truncate">{label}</span>
              </label>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Custom Character Set (optional — overrides toggles above when non-empty)
            </label>
            <input
              type="text"
              value={randomOpts.customCharset ?? ''}
              onChange={(e) => {
                const next = { ...randomOpts, customCharset: e.target.value };
                setRandomOpts(next);
                regenerate('random', next, phraseOpts);
              }}
              placeholder="e.g., ABCDEF0123456789@#$"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label className="font-medium text-slate-700">Words (3–10)</label>
                <span className="font-semibold text-slate-900">{phraseOpts.wordCount}</span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                value={phraseOpts.wordCount}
                onChange={(e) => {
                  const next = { ...phraseOpts, wordCount: Number(e.target.value) };
                  setPhraseOpts(next);
                  regenerate('passphrase', randomOpts, next);
                }}
                className="w-full accent-[#635BDB]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Separator
              </label>
              <select
                value={phraseOpts.separator}
                onChange={(e) => {
                  const next = {
                    ...phraseOpts,
                    separator: e.target.value as PassphraseOptions['separator'],
                  };
                  setPhraseOpts(next);
                  regenerate('passphrase', randomOpts, next);
                }}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
              >
                <option value="-">Hyphen (-)</option>
                <option value="_">Underscore (_)</option>
                <option value=".">Period (.)</option>
                <option value=" ">Space</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-700">
              <input
                type="checkbox"
                checked={phraseOpts.capitalize}
                onChange={(e) => {
                  const next = { ...phraseOpts, capitalize: e.target.checked };
                  setPhraseOpts(next);
                  regenerate('passphrase', randomOpts, next);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
              />
              Capitalize Words
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-700">
              <input
                type="checkbox"
                checked={phraseOpts.includeNumber}
                onChange={(e) => {
                  const next = { ...phraseOpts, includeNumber: e.target.checked };
                  setPhraseOpts(next);
                  regenerate('passphrase', randomOpts, next);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
              />
              Include Number
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
