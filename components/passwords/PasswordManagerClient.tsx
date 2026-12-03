'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  createPasswordEntryAction,
  deletePasswordEntryAction,
  getPasswordVaultStateAction,
  lockPasswordVaultAction,
  unlockPasswordVaultAction,
  updatePasswordEntryAction,
} from '@/action/passwords';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PasswordCategory, PasswordVaultEntry } from '@/types';
import { cn, formatTimestamp } from '@/lib/utils';

const PASSWORD_CATEGORIES: PasswordCategory[] = [
  'Work',
  'Cloud & Dev',
  'Finance',
  'Social',
  'Personal',
  'Other',
];

const CATEGORY_BADGE_COLORS: Record<PasswordCategory, string> = {
  Work: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  'Cloud & Dev': 'border-sky-200 bg-sky-50 text-sky-700',
  Finance: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Social: 'border-amber-200 bg-amber-50 text-amber-700',
  Personal: 'border-purple-200 bg-purple-50 text-purple-700',
  Other: 'border-slate-200 bg-slate-100 text-slate-600',
};

function toSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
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

function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+?';
  const all = upper + lower + digits + symbols;
  const chars: string[] = [];

  const pick = (pool: string) => {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };

  chars.push(pick(upper), pick(lower), pick(digits), pick(symbols));
  for (let i = chars.length; i < length; i++) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

interface EntryFormModalProps {
  open: boolean;
  editingEntry: PasswordVaultEntry | null;
  onClose: () => void;
  onSaved: (entry: PasswordVaultEntry, expiresAt: number, isEdit: boolean) => void;
  onLocked: () => void;
}

function PasswordEntryFormBody({
  editingEntry,
  onClose,
  onSaved,
  onLocked,
}: Omit<EntryFormModalProps, 'open'>) {
  const [title, setTitle] = useState(editingEntry?.title ?? '');
  const [category, setCategory] = useState<PasswordCategory>(
    editingEntry?.category ?? 'Work'
  );
  const [url, setUrl] = useState(editingEntry?.url ?? '');
  const [username, setUsername] = useState(editingEntry?.username ?? '');
  const [password, setPassword] = useState(editingEntry?.password ?? '');
  const [notes, setNotes] = useState(editingEntry?.notes ?? '');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Service or credential title is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setError('');
    setSaving(true);
    const payload = {
      title: title.trim(),
      category,
      url: url.trim(),
      username: username.trim(),
      password,
      notes: notes.trim(),
    };

    const res = editingEntry
      ? await updatePasswordEntryAction(editingEntry.id, payload)
      : await createPasswordEntryAction(payload);
    setSaving(false);

    if (!res.ok) {
      if (res.error.toLowerCase().includes('locked')) {
        onClose();
        onLocked();
      } else {
        setError(res.error);
      }
      return;
    }

    onSaved(res.data.entry, res.data.expiresAt, Boolean(editingEntry));
    onClose();
  };

  return (
    <form id="password-entry-form" onSubmit={handleSubmit} className="space-y-3.5">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Title / Service <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., AWS Production Console"
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <div className="min-w-0">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as PasswordCategory)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          >
            {PASSWORD_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Username / Email
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="name@company.com"
            autoComplete="off"
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <div className="min-w-0">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Website / App URL
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://console.aws.amazon.com"
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label className="block text-xs font-medium text-slate-700">
            Password <span className="text-rose-500">*</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setPassword(generateStrongPassword());
              setShowPassword(true);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#635BDB] hover:bg-indigo-50"
          >
            <RefreshCw className="h-3 w-3" />
            Generate Strong Password
          </button>
        </div>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter or generate password"
            autoComplete="new-password"
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 pl-3 pr-10 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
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

      <div className="min-w-0">
        <label className="mb-1.5 block text-xs font-medium text-slate-700">
          Notes
        </label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional recovery instructions, 2FA backup notes, or environment details..."
          className="w-full min-w-0 rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
        />
      </div>

      <input type="hidden" value={saving ? '1' : '0'} />
    </form>
  );
}

export function PasswordManagerClient() {
  const { currentMember, pushToast } = useWorkspace();

  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [entryCount, setEntryCount] = useState(0);
  const [entries, setEntries] = useState<PasswordVaultEntry[]>([]);

  const [unlockPassword, setUnlockPassword] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PasswordVaultEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<PasswordVaultEntry | null>(null);

  const handleLockedState = useCallback((count?: number) => {
    setUnlocked(false);
    setExpiresAt(null);
    setEntries([]);
    setRevealedIds(new Set());
    setFormModalOpen(false);
    setEditingEntry(null);
    setDeletingEntry(null);
    if (typeof count === 'number') {
      setEntryCount(count);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getPasswordVaultStateAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setEntryCount(res.data.entryCount);
      if (res.data.unlocked) {
        setUnlocked(true);
        setExpiresAt(res.data.expiresAt);
        setEntries(res.data.entries);
      } else {
        handleLockedState(res.data.entryCount);
      }
    });
    return () => {
      active = false;
    };
  }, [handleLockedState, pushToast]);

  // Automatically lock client state when the 15-minute unlock window expires
  useEffect(() => {
    if (!unlocked || !expiresAt) return;
    const msRemaining = Math.max(0, expiresAt * 1000 - Date.now());
    const timer = window.setTimeout(() => {
      handleLockedState();
      pushToast({
        title: 'Vault auto-locked',
        description: 'Re-enter your password to continue viewing credentials.',
        variant: 'default',
      });
    }, msRemaining);
    return () => window.clearTimeout(timer);
  }, [unlocked, expiresAt, handleLockedState, pushToast]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword) {
      setUnlockError('Please enter your login password.');
      return;
    }
    setUnlockError('');
    setUnlocking(true);
    const res = await unlockPasswordVaultAction({ password: unlockPassword });
    setUnlocking(false);

    if (!res.ok) {
      setUnlockError(res.error);
      return;
    }

    setUnlockPassword('');
    setShowUnlockPassword(false);
    setUnlocked(true);
    setExpiresAt(res.data.expiresAt);
    setEntryCount(res.data.entryCount);
    setEntries(res.data.entries);
    pushToast({ title: 'Password vault unlocked', variant: 'success' });
  };

  const handleLock = async () => {
    await lockPasswordVaultAction();
    handleLockedState(entries.length);
    pushToast({ title: 'Password vault locked', variant: 'default' });
  };

  const handleCopy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      pushToast({ title: `${label} copied`, variant: 'success' });
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      pushToast({ title: `Unable to copy ${label.toLowerCase()}`, variant: 'danger' });
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSavedEntry = (
    entry: PasswordVaultEntry,
    nextExpiresAt: number,
    isEdit: boolean
  ) => {
    setExpiresAt(nextExpiresAt);
    setEntries((prev) => {
      const next = isEdit
        ? prev.map((item) => (item.id === entry.id ? entry : item))
        : [entry, ...prev];
      setEntryCount(next.length);
      return next;
    });
    pushToast({
      title: isEdit ? 'Credential updated' : 'Credential saved',
      description: entry.title,
      variant: 'success',
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingEntry) return;
    const target = deletingEntry;
    const res = await deletePasswordEntryAction(target.id);
    setDeletingEntry(null);

    if (!res.ok) {
      if (res.error.toLowerCase().includes('locked')) {
        handleLockedState();
      }
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }

    setExpiresAt(res.data.expiresAt);
    setEntries((prev) => {
      const next = prev.filter((item) => item.id !== target.id);
      setEntryCount(next.length);
      return next;
    });
    pushToast({ title: `Deleted ${target.title}`, variant: 'default' });
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.username.toLowerCase().includes(q) ||
        entry.url.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, search, categoryFilter]);

  if (!currentMember) return null;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <PageHeader
        title="Password Manager"
        subtitle="Personal encrypted credential vault — only accessible after verifying your own login password."
        badge={
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
              unlocked
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            )}
          >
            {unlocked ? (
              <>
                <Unlock className="h-3 w-3" />
                Unlocked
              </>
            ) : (
              <>
                <Lock className="h-3 w-3" />
                Locked
              </>
            )}
          </span>
        }
        actions={
          unlocked ? (
            <>
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                Lock Vault
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setFormModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Password
              </button>
            </>
          ) : undefined
        }
      />

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
            Checking vault status...
          </div>
        </div>
      ) : !unlocked ? (
        <div className="mx-auto max-w-[460px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Verify Your Credentials to Unlock
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Signed in as{' '}
                <span className="font-semibold text-slate-700">{currentMember.name}</span>{' '}
                ({currentMember.email}).
                {entryCount > 0
                  ? ` You have ${entryCount} saved credential${entryCount === 1 ? '' : 's'} encrypted in your personal vault.`
                  : ' Your personal vault is isolated to your account only.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="mt-5 space-y-4">
            <input
              type="email"
              name="email"
              value={currentMember.email}
              readOnly
              autoComplete="username"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />
            {unlockError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {unlockError}
              </div>
            )}

            <div>
              <label
                htmlFor="vault-unlock-password"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Account Login Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="vault-unlock-password"
                  type={showUnlockPassword ? 'text' : 'password'}
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="Enter your ArthoVista login password"
                  autoComplete="current-password"
                  className="h-10 w-full rounded-[10px] border border-slate-200 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPassword((v) => !v)}
                  aria-label={showUnlockPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-2 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showUnlockPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={unlocking}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
            >
              <Unlock className="h-3.5 w-3.5" />
              {unlocking ? 'Verifying credentials...' : 'Unlock My Password Vault'}
            </button>
          </form>

          <p className="mt-4 text-[11px] text-slate-400 text-center">
            Auto-locks after 15 minutes or immediately when you sign out. No other user — including admins — can view your vault.
          </p>
        </div>
      ) : (
        <>
          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search by service, username, URL, or notes..."
                className="w-full sm:w-72"
              />
              <FilterDropdown
                label="Category"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { label: 'All', value: 'all' },
                  ...PASSWORD_CATEGORIES.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
            <div className="text-[11px] text-slate-400">
              {filteredEntries.length} of {entries.length} credential
              {entries.length === 1 ? '' : 's'}
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <EmptyState
              icon={<KeyRound className="h-5 w-5" />}
              title={
                entries.length === 0
                  ? 'No saved passwords yet'
                  : 'No matching credentials found'
              }
              description={
                entries.length === 0
                  ? 'Store your work logins, API keys, or tool passwords securely inside your private encrypted vault.'
                  : 'Try adjusting your search query or category filter.'
              }
              action={
                entries.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEntry(null);
                      setFormModalOpen(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add First Password
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredEntries.map((entry) => {
                const isRevealed = revealedIds.has(entry.id);
                const safeHref = toSafeHttpUrl(entry.url);
                const userCopied = copiedKey === `user-${entry.id}`;
                const passCopied = copiedKey === `pass-${entry.id}`;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition-shadow hover:shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-sm font-semibold text-slate-900">
                              {entry.title}
                            </h3>
                            <span
                              className={cn(
                                'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                CATEGORY_BADGE_COLORS[entry.category]
                              )}
                            >
                              {entry.category}
                            </span>
                          </div>

                          {entry.url && (
                            <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                              <Globe className="h-3 w-3 shrink-0 text-slate-400" />
                              {safeHref ? (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 truncate text-[#635BDB] hover:underline"
                                >
                                  <span className="truncate">{entry.url}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              ) : (
                                <span className="truncate">{entry.url}</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEntry(entry);
                              setFormModalOpen(true);
                            }}
                            aria-label={`Edit ${entry.title}`}
                            title="Edit"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingEntry(entry)}
                            aria-label={`Delete ${entry.title}`}
                            title="Delete"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {entry.username && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                              Username
                            </div>
                            <div className="truncate text-xs font-medium text-slate-800">
                              {entry.username}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(`user-${entry.id}`, entry.username, 'Username')
                            }
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            {userCopied ? (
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
                      )}

                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                            Password
                          </div>
                          <div className="truncate font-mono text-xs text-slate-900">
                            {isRevealed ? entry.password : '••••••••••••'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleReveal(entry.id)}
                            aria-label={isRevealed ? 'Hide password' : 'Reveal password'}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(`pass-${entry.id}`, entry.password, 'Password')
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            {passCopied ? (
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
                      </div>

                      {entry.notes && (
                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 whitespace-pre-wrap">
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 border-t border-slate-100 pt-2.5 text-[10px] text-slate-400">
                      Updated {formatTimestamp(entry.updatedAt)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingEntry(null);
        }}
        title={editingEntry ? `Edit ${editingEntry.title}` : 'Add Password Credential'}
        subtitle="Encrypted with AES-256-GCM and restricted strictly to your account."
        maxWidth="560px"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setFormModalOpen(false);
                setEditingEntry(null);
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="password-entry-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              {editingEntry ? 'Save Changes' : 'Save Password'}
            </button>
          </>
        }
      >
        {formModalOpen && (
          <PasswordEntryFormBody
            key={editingEntry?.id ?? 'new-password-entry'}
            editingEntry={editingEntry}
            onClose={() => {
              setFormModalOpen(false);
              setEditingEntry(null);
            }}
            onSaved={handleSavedEntry}
            onLocked={() => handleLockedState()}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingEntry)}
        onClose={() => setDeletingEntry(null)}
        onConfirm={() => void handleConfirmDelete()}
        title={deletingEntry ? `Delete "${deletingEntry.title}"?` : 'Delete credential?'}
        description="This permanently removes the saved credential from your encrypted vault."
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
