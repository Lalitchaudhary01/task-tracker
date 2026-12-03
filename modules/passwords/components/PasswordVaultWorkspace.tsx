'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  History,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  Plus,
  RefreshCw,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  deleteVaultItemAction,
  listVaultItemsAction,
  toggleVaultItemFavoriteAction,
} from '../actions/items';
import {
  getVaultAuditEventsAction,
  getVaultBootstrapAction,
  lockVaultAction,
  updateVaultInactivityAction,
} from '../actions/vault';
import { decryptVaultItemEnvelope } from '../lib/crypto';
import {
  getItemPrimarySubtitle,
  getItemSearchableText,
  ITEM_CATEGORIES,
  ITEM_TYPE_META,
  ITEM_TYPE_ORDER,
} from '../lib/item-meta';
import type {
  DecryptedVaultItem,
  VaultAuditEventDTO,
  VaultBootstrapInfo,
  VaultIconName,
  VaultItemDTO,
  VaultItemType,
  VaultSummaryDTO,
} from '../types';
import { VaultSetupCard } from './VaultSetupCard';
import { VaultUnlockCard } from './VaultUnlockCard';
import { LegacyMigrationModal } from './LegacyMigrationModal';
import { VaultManageModal } from './VaultManageModal';
import { VaultItemFormModal } from './VaultItemFormModal';
import { VaultItemDetailsDrawer } from './VaultItemDetailsDrawer';
import { PasswordGeneratorPanel } from './PasswordGeneratorPanel';
import { WatchtowerPanel } from './WatchtowerPanel';
import { AuthenticatorPanel } from './AuthenticatorPanel';
import { SharedVaultModal } from './SharedVaultModal';
import { ShareItemModal } from './ShareItemModal';
import { SharingCenterPanel } from './SharingCenterPanel';
import { TrashPanel } from './TrashPanel';
import { BackupRecoveryPanel } from './BackupRecoveryPanel';
import { ItemTypeIcon, VaultIcon } from './VaultIcon';

type NavigationScope =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'recent' }
  | { kind: 'vault'; vaultId: string };

function getQuickCopyTarget(item: DecryptedVaultItem): { label: string; value: string } | null {
  const p = item.payload;
  switch (p.type) {
    case 'login':
    case 'database':
    case 'wifi':
      return p.password ? { label: 'Password', value: p.password } : null;
    case 'api_key':
      return p.apiSecret
        ? { label: 'API Secret', value: p.apiSecret }
        : p.apiKey
        ? { label: 'API Key', value: p.apiKey }
        : null;
    case 'card':
      return p.cardNumber ? { label: 'Card Number', value: p.cardNumber } : null;
    case 'ssh_key':
      return p.publicKey ? { label: 'Public Key', value: p.publicKey } : null;
    case 'note':
      return p.content ? { label: 'Note', value: p.content } : null;
    case 'identity':
      return p.email ? { label: 'Email', value: p.email } : null;
    default:
      return null;
  }
}

export function PasswordVaultWorkspace() {
  const { currentMember, pushToast } = useWorkspace();

  // Memory-only key stores; never persisted to localStorage, sessionStorage, or cookies.
  const aukKeyRef = useRef<CryptoKey | null>(null);
  const privateKeyRef = useRef<CryptoKey | null>(null);
  const vaultKeysRef = useRef<Map<string, CryptoKey>>(new Map());
  const rawItemDtosRef = useRef<Map<string, VaultItemDTO>>(new Map());
  const clipboardTimerRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(0);

  const [loading, setLoading] = useState(true);
  const [bootstrap, setBootstrap] = useState<VaultBootstrapInfo | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [vaults, setVaults] = useState<VaultSummaryDTO[]>([]);
  const [archivedVaults, setArchivedVaults] = useState<VaultSummaryDTO[]>([]);
  const [scope, setScope] = useState<NavigationScope>({ kind: 'all' });
  const [typeFilter, setTypeFilter] = useState<VaultItemType | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeTool, setActiveTool] = useState<
    'items' | 'generator' | 'watchtower' | 'authenticator' | 'sharing' | 'trash' | 'recovery'
  >('items');
  const [sharedVaultModalOpen, setSharedVaultModalOpen] = useState(false);
  const [managingSharedVault, setManagingSharedVault] = useState<VaultSummaryDTO | null>(null);
  const [sharingItem, setSharingItem] = useState<{
    item: DecryptedVaultItem;
    rawDto: VaultItemDTO;
  } | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [clipboardCountdown, setClipboardCountdown] = useState<number>(0);

  const [items, setItems] = useState<DecryptedVaultItem[]>([]);
  const [recentlyUsedIds, setRecentlyUsedIds] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [inactivityMinutes, setInactivityMinutes] = useState(15);
  const [lockOnTabHide, setLockOnTabHide] = useState(false);

  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DecryptedVaultItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<DecryptedVaultItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<DecryptedVaultItem | null>(null);

  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<VaultSummaryDTO | null>(null);
  const [showArchivedModal, setShowArchivedModal] = useState(false);

  const [migrationOpen, setMigrationOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [auditEvents, setAuditEvents] = useState<VaultAuditEventDTO[]>([]);
  const [auditVaultFilter, setAuditVaultFilter] = useState('all');
  const [auditEventFilter, setAuditEventFilter] = useState('all');

  const clearMemoryKeysAndLock = useCallback(
    async (notify = false) => {
      aukKeyRef.current = null;
      privateKeyRef.current = null;
      vaultKeysRef.current.clear();
      rawItemDtosRef.current.clear();
      setUnlocked(false);
      setVaults([]);
      setArchivedVaults([]);
      setItems([]);
      setRecentlyUsedIds([]);
      setNextCursor(null);
      setSelectedItem(null);
      setItemModalOpen(false);
      setEditingItem(null);
      setDeletingItem(null);
      setVaultModalOpen(false);
      setEditingVault(null);
      setSharedVaultModalOpen(false);
      setManagingSharedVault(null);
      setSharingItem(null);
      setMigrationOpen(false);
      setActiveTool('items');
      setClipboardCountdown(0);
      if (clipboardTimerRef.current) {
        window.clearTimeout(clipboardTimerRef.current);
        clipboardTimerRef.current = null;
      }
      await lockVaultAction().catch(() => {});
      if (notify) {
        pushToast({
          title: 'Vault locked',
          description: 'All encryption keys cleared from memory.',
          variant: 'default',
        });
      }
    },
    [pushToast]
  );

  useEffect(() => {
    let active = true;
    const vaultKeysMap = vaultKeysRef.current;
    const rawDtosMap = rawItemDtosRef.current;
    getVaultBootstrapAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setBootstrap(res.data);
      setInactivityMinutes(res.data.inactivityMinutes);
    });
    return () => {
      active = false;
      aukKeyRef.current = null;
      privateKeyRef.current = null;
      vaultKeysMap.clear();
      rawDtosMap.clear();
    };
  }, [pushToast]);

  const decryptAndMergeItems = useCallback(
    async (dtos: VaultItemDTO[], replace: boolean) => {
      if (replace) {
        rawItemDtosRef.current.clear();
      }
      const decrypted: DecryptedVaultItem[] = [];
      for (const dto of dtos) {
        const key = vaultKeysRef.current.get(dto.vaultId);
        if (!key) continue;
        try {
          const payload = await decryptVaultItemEnvelope(dto, key);
          rawItemDtosRef.current.set(dto.id, dto);
          decrypted.push({
            id: dto.id,
            vaultId: dto.vaultId,
            favorite: dto.favorite,
            createdAt: dto.createdAt,
            updatedAt: dto.updatedAt,
            payload,
          });
        } catch {
          pushToast({
            title: 'Integrity warning',
            description: `Could not verify encrypted item ${dto.id}.`,
            variant: 'warning',
          });
        }
      }
      setItems((prev) => (replace ? decrypted : [...prev, ...decrypted]));
    },
    [pushToast]
  );

  const loadItemsForScope = useCallback(
    async (targetVaultId: string, cursor?: string) => {
      setLoadingItems(true);
      const res = await listVaultItemsAction({
        vaultId: targetVaultId,
        ...(cursor ? { cursor } : {}),
        limit: 100,
      });
      setLoadingItems(false);

      if (!res.ok) {
        if (res.error.toLowerCase().includes('locked')) {
          void clearMemoryKeysAndLock(false);
        } else {
          pushToast({ title: res.error, variant: 'danger' });
        }
        return;
      }
      setNextCursor(res.data.nextCursor);
      await decryptAndMergeItems(res.data.items, !cursor);
    },
    [clearMemoryKeysAndLock, decryptAndMergeItems, pushToast]
  );

  // Clear memory-only keys immediately if workspace auth drops (logout)
  useEffect(() => {
    if (!currentMember) {
      aukKeyRef.current = null;
      privateKeyRef.current = null;
      vaultKeysRef.current.clear();
      rawItemDtosRef.current.clear();
    }
  }, [currentMember]);

  // Inactivity & tab-visibility auto-lock enforcement
  useEffect(() => {
    if (!unlocked) return;
    lastActivityRef.current = Date.now();

    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const ev of events) {
      window.addEventListener(ev, bump, { passive: true });
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && lockOnTabHide) {
        void clearMemoryKeysAndLock(true);
        return;
      }
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastActivityRef.current >= inactivityMinutes * 60 * 1000) {
          void clearMemoryKeysAndLock(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= inactivityMinutes * 60 * 1000) {
        void clearMemoryKeysAndLock(true);
      }
    }, 15_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bump);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [unlocked, inactivityMinutes, lockOnTabHide, clearMemoryKeysAndLock]);

  const markRecentlyUsed = useCallback((itemId: string) => {
    setRecentlyUsedIds((prev) => [itemId, ...prev.filter((id) => id !== itemId)].slice(0, 20));
  }, []);

  const handleInitialized = async (payload: {
    vault: VaultSummaryDTO;
    vaultKey: CryptoKey;
    aukKey: CryptoKey;
    privateKey: CryptoKey;
    expiresAt: number;
    inactivityMinutes: number;
  }) => {
    aukKeyRef.current = payload.aukKey;
    privateKeyRef.current = payload.privateKey;
    vaultKeysRef.current.set(payload.vault.id, payload.vaultKey);
    setVaults([payload.vault]);
    setArchivedVaults([]);
    setScope({ kind: 'vault', vaultId: payload.vault.id });
    setInactivityMinutes(payload.inactivityMinutes);
    setUnlocked(true);
    setItems([]);
    setNextCursor(null);

    const refreshedBootstrap = await getVaultBootstrapAction();
    if (refreshedBootstrap.ok) {
      setBootstrap(refreshedBootstrap.data);
    }

    pushToast({
      title: 'Zero-Knowledge Vault created',
      description: 'Client-side keys active in memory.',
      variant: 'success',
    });
  };

  const handleUnlocked = async (payload: {
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    vaultKeys: Map<string, CryptoKey>;
    aukKey: CryptoKey;
    privateKey: CryptoKey;
    expiresAt: number;
    inactivityMinutes: number;
  }) => {
    aukKeyRef.current = payload.aukKey;
    privateKeyRef.current = payload.privateKey;
    vaultKeysRef.current = payload.vaultKeys;
    setVaults(payload.vaults);
    setArchivedVaults(payload.archivedVaults);
    setScope({ kind: 'all' });
    setInactivityMinutes(payload.inactivityMinutes);
    setUnlocked(true);
    await loadItemsForScope('all');
    pushToast({ title: 'Vault unlocked', variant: 'success' });
  };

  const handleCopySecret = useCallback(
    async (key: string, value: string, label: string, itemId?: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        if (itemId) markRecentlyUsed(itemId);

        pushToast({
          title: `${label} copied`,
          description: 'Best-effort clipboard clear scheduled in 30s (OS/browser dependent).',
          variant: 'success',
        });

        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1800);

        setClipboardCountdown(30);
        if (clipboardTimerRef.current) {
          window.clearTimeout(clipboardTimerRef.current);
        }
        clipboardTimerRef.current = window.setTimeout(async () => {
          setClipboardCountdown(0);
          try {
            const current = await navigator.clipboard.readText();
            if (current === value) {
              await navigator.clipboard.writeText('');
            }
          } catch {
            // Clipboard read/write outside user gesture may be restricted by browser policy.
          }
        }, 30_000);
      } catch {
        pushToast({ title: `Unable to copy ${label.toLowerCase()}`, variant: 'danger' });
      }
    },
    [markRecentlyUsed, pushToast]
  );

  const handleSavedItem = (
    item: DecryptedVaultItem,
    rawDto: VaultItemDTO,
    _expiresAt: number,
    isEdit: boolean
  ) => {
    rawItemDtosRef.current.set(item.id, rawDto);
    setItems((prev) =>
      isEdit ? prev.map((ex) => (ex.id === item.id ? item : ex)) : [item, ...prev]
    );
    if (selectedItem?.id === item.id) {
      setSelectedItem(item);
    }
    if (!isEdit) {
      setVaults((prev) =>
        prev.map((v) =>
          v.id === item.vaultId ? { ...v, itemCount: (v.itemCount ?? 0) + 1 } : v
        )
      );
    }
    markRecentlyUsed(item.id);
    pushToast({
      title: isEdit ? 'Encrypted item updated' : 'Encrypted item saved',
      variant: 'success',
    });
  };

  const handleToggleFavorite = async (item: DecryptedVaultItem) => {
    const nextFav = !item.favorite;
    const res = await toggleVaultItemFavoriteAction({
      itemId: item.id,
      vaultId: item.vaultId,
      favorite: nextFav,
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setItems((prev) =>
      prev.map((ex) => (ex.id === item.id ? { ...ex, favorite: nextFav } : ex))
    );
    if (selectedItem?.id === item.id) {
      setSelectedItem((prev) => (prev ? { ...prev, favorite: nextFav } : null));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    const target = deletingItem;
    setDeletingItem(null);

    const res = await deleteVaultItemAction({
      itemId: target.id,
      vaultId: target.vaultId,
    });
    if (!res.ok) {
      if (res.error.toLowerCase().includes('locked')) {
        void clearMemoryKeysAndLock(false);
      } else {
        pushToast({ title: res.error, variant: 'danger' });
      }
      return;
    }

    setItems((prev) => prev.filter((i) => i.id !== target.id));
    if (selectedItem?.id === target.id) {
      setSelectedItem(null);
    }
    setVaults((prev) =>
      prev.map((v) =>
        v.id === target.vaultId
          ? { ...v, itemCount: Math.max(0, (v.itemCount ?? 1) - 1) }
          : v
      )
    );
    pushToast({ title: 'Item deleted from vault', variant: 'default' });
  };

  const handleMigrated = async (payload: {
    items: VaultItemDTO[];
    migratedCount: number;
  }) => {
    await decryptAndMergeItems(payload.items, false);
    const refreshed = await getVaultBootstrapAction();
    if (refreshed.ok) {
      setBootstrap(refreshed.data);
    }
    pushToast({
      title: 'Legacy migration completed',
      description: `${payload.migratedCount} record(s) re-encrypted client-side.`,
      variant: 'success',
    });
  };

  const handleChangeInactivity = async (minutes: number) => {
    setInactivityMinutes(minutes);
    const res = await updateVaultInactivityAction({ inactivityMinutes: minutes });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
    } else {
      pushToast({ title: `Auto-lock updated to ${minutes}m`, variant: 'success' });
    }
  };

  const handleOpenActivity = async () => {
    const res = await getVaultAuditEventsAction();
    if (res.ok) {
      setAuditEvents(res.data);
      setActivityOpen(true);
    } else {
      pushToast({ title: res.error, variant: 'danger' });
    }
  };

  // Clipboard countdown display
  useEffect(() => {
    if (clipboardCountdown <= 0) return;
    const id = window.setInterval(() => {
      setClipboardCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [clipboardCountdown]);

  const handleClearClipboardNow = async () => {
    setClipboardCountdown(0);
    if (clipboardTimerRef.current) {
      window.clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }
    try {
      await navigator.clipboard.writeText('');
      pushToast({ title: 'Clipboard cleared', variant: 'default' });
    } catch {
      pushToast({
        title: 'Browser restricted automatic clipboard clear',
        variant: 'warning',
      });
    }
  };

  const getVaultKey = useCallback(
    (vaultId: string) => vaultKeysRef.current.get(vaultId) ?? null,
    []
  );
  const getAukKey = useCallback(() => aukKeyRef.current, []);
  const getPrivateKey = useCallback(() => privateKeyRef.current, []);

  const vaultMap = useMemo(() => new Map(vaults.map((v) => [v.id, v])), [vaults]);

  const personalVault = useMemo(
    () => vaults.find((v) => v.isPersonal) ?? vaults[0] ?? null,
    [vaults]
  );

  const typeCounts = useMemo(() => {
    const counts = new Map<VaultItemType, number>();
    for (const item of items) {
      counts.set(item.payload.type, (counts.get(item.payload.type) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const recentOrder = new Map(recentlyUsedIds.map((id, idx) => [id, idx]));

    const filtered = items.filter((item) => {
      if (scope.kind === 'vault' && item.vaultId !== scope.vaultId) return false;
      if (scope.kind === 'favorites' && !item.favorite) return false;
      if (scope.kind === 'recent' && !recentOrder.has(item.id)) return false;
      if (typeFilter !== 'all' && item.payload.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.payload.category !== categoryFilter) return false;
      if (q && !getItemSearchableText(item.payload).includes(q)) return false;
      return true;
    });

    if (scope.kind === 'recent') {
      return [...filtered].sort(
        (a, b) => (recentOrder.get(a.id) ?? 999) - (recentOrder.get(b.id) ?? 999)
      );
    }
    return filtered;
  }, [items, scope, typeFilter, categoryFilter, search, recentlyUsedIds]);

  if (!currentMember) return null;

  const defaultCreateVaultId =
    scope.kind === 'vault' ? scope.vaultId : personalVault?.id ?? vaults[0]?.id ?? '';

  const currentScopeHeading =
    activeTool === 'generator'
      ? 'Password Generator'
      : activeTool === 'watchtower'
      ? 'Watchtower'
      : activeTool === 'authenticator'
      ? 'Authenticator'
      : activeTool === 'sharing'
      ? 'Sharing Center'
      : activeTool === 'trash'
      ? 'Recently Deleted'
      : activeTool === 'recovery'
      ? 'Backup, Recovery & Devices'
      : scope.kind === 'favorites'
      ? 'Favorites'
      : scope.kind === 'recent'
      ? 'Recently Used'
      : scope.kind === 'vault'
      ? vaultMap.get(scope.vaultId)?.name ?? 'Vault'
      : 'All Items';

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <PageHeader
        title="Password Manager"
        subtitle="Zero-knowledge multi-vault workspace encrypted client-side with Argon2id + AES-256-GCM."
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
                Unlocked (Memory-Only)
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
                onClick={handleOpenActivity}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <History className="h-3.5 w-3.5 text-slate-500" />
                Activity
              </button>
              <button
                type="button"
                onClick={() => void clearMemoryKeysAndLock(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                Lock Vault
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setItemModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                New Item
              </button>
            </>
          ) : undefined
        }
      />

      {loading || !bootstrap ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
            Loading vault configuration...
          </div>
        </div>
      ) : !bootstrap.initialized ? (
        <VaultSetupCard
          userId={currentMember.id}
          userName={currentMember.name}
          userEmail={currentMember.email}
          legacyUnmigratedCount={bootstrap.legacyUnmigratedCount}
          onInitialized={handleInitialized}
        />
      ) : !unlocked ? (
        bootstrap.kdfParams && (
          <VaultUnlockCard
            userId={currentMember.id}
            userName={currentMember.name}
            userEmail={currentMember.email}
            kdfParams={bootstrap.kdfParams}
            hasKeyPair={bootstrap.hasKeyPair}
            encryptedPrivateKey={bootstrap.encryptedPrivateKey}
            privateKeyIv={bootstrap.privateKeyIv}
            privateKeyTag={bootstrap.privateKeyTag}
            initialLockedUntil={bootstrap.lockedUntil}
            legacyUnmigratedCount={bootstrap.legacyUnmigratedCount}
            onUnlocked={handleUnlocked}
          />
        )
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          {/* Left Vault & Category Rail */}
          <aside className="w-full shrink-0 lg:w-64 space-y-4 rounded-2xl border border-slate-200 bg-white p-3.5">
            {/* VAULTS */}
            <div>
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Vaults
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingVault(null);
                    setVaultModalOpen(true);
                  }}
                  title="Create new vault"
                  aria-label="Create new vault"
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-[#635BDB]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-0.5">
                {[
                  {
                    key: 'all',
                    label: 'All Items',
                    icon: <KeyRound className="h-3.5 w-3.5" />,
                    count: items.length,
                    active: activeTool === 'items' && scope.kind === 'all',
                    onClick: () => {
                      setActiveTool('items');
                      setScope({ kind: 'all' });
                    },
                  },
                  {
                    key: 'favorites',
                    label: 'Favorites',
                    icon: <Star className="h-3.5 w-3.5" />,
                    count: items.filter((i) => i.favorite).length,
                    active: activeTool === 'items' && scope.kind === 'favorites',
                    onClick: () => {
                      setActiveTool('items');
                      setScope({ kind: 'favorites' });
                    },
                  },
                  {
                    key: 'recent',
                    label: 'Recently Used',
                    icon: <Clock className="h-3.5 w-3.5" />,
                    count: recentlyUsedIds.length,
                    active: activeTool === 'items' && scope.kind === 'recent',
                    onClick: () => {
                      setActiveTool('items');
                      setScope({ kind: 'recent' });
                    },
                  },
                ].map((nav) => (
                  <button
                    key={nav.key}
                    type="button"
                    onClick={nav.onClick}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                      nav.active
                        ? 'bg-indigo-50 text-[#5249C9]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {nav.icon}
                      <span className="truncate">{nav.label}</span>
                    </span>
                    <span className="text-[10px] tabular-nums text-slate-400">{nav.count}</span>
                  </button>
                ))}

                <div className="my-1.5 border-t border-slate-100" />

                {vaults.map((v) => {
                  const isActive =
                    activeTool === 'items' && scope.kind === 'vault' && scope.vaultId === v.id;
                  const count = items.filter((i) => i.vaultId === v.id).length;
                  return (
                    <div
                      key={v.id}
                      className={cn(
                        'group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                        isActive
                          ? 'bg-indigo-50 text-[#5249C9]'
                          : 'text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTool('items');
                          setScope({ kind: 'vault', vaultId: v.id });
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <VaultIcon
                          icon={v.icon}
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isActive ? 'text-[#635BDB]' : 'text-slate-400'
                          )}
                        />
                        <span className="truncate">{v.name}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] tabular-nums text-slate-400">{count}</span>
                        {v.type === 'SHARED' && v.role === 'MANAGER' && (
                          <button
                            type="button"
                            onClick={() => {
                              setManagingSharedVault(v);
                              setSharedVaultModalOpen(true);
                            }}
                            aria-label={`Members of ${v.name}`}
                            title="Team Access"
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 opacity-70 hover:bg-white hover:text-[#635BDB] group-hover:opacity-100"
                          >
                            <Users className="h-3 w-3" />
                          </button>
                        )}
                        {v.role === 'MANAGER' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVault(v);
                              setVaultModalOpen(true);
                            }}
                            aria-label={`Manage ${v.name}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 opacity-70 hover:bg-white hover:text-slate-700 group-hover:opacity-100"
                          >
                            <Settings2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {archivedVaults.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchivedModal(true)}
                    className="mt-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] text-slate-500 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-1.5">
                      <Archive className="h-3 w-3" />
                      Archived Vaults
                    </span>
                    <span className="tabular-nums">{archivedVaults.length}</span>
                  </button>
                )}
              </div>
            </div>

            {/* CATEGORIES (Item Types) */}
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Categories
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('items');
                    setTypeFilter('all');
                  }}
                  className={cn(
                    'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'items' && typeFilter === 'all'
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <span>All Item Types</span>
                  <span className="text-[10px] tabular-nums text-slate-400">{items.length}</span>
                </button>
                {ITEM_TYPE_ORDER.map((typeKey) => {
                  const meta = ITEM_TYPE_META[typeKey];
                  const active = activeTool === 'items' && typeFilter === typeKey;
                  const count = typeCounts.get(typeKey) ?? 0;
                  return (
                    <button
                      key={typeKey}
                      type="button"
                      onClick={() => {
                        setActiveTool('items');
                        setTypeFilter(typeKey);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                        active
                          ? 'bg-indigo-50 text-[#5249C9]'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      )}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <ItemTypeIcon type={typeKey} className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{meta.pluralLabel}</span>
                      </span>
                      {count > 0 && (
                        <span className="text-[10px] tabular-nums text-slate-400">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* TOOLS */}
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Security
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTool('watchtower')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'watchtower'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#635BDB]" />
                  Watchtower
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('authenticator')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'authenticator'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#635BDB]" />
                  Authenticator
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('generator')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'generator'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#635BDB]" />
                  Password Generator
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('trash')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'trash'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                  Recently Deleted
                </button>
              </div>
            </div>

            {/* MANAGEMENT */}
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Management
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setManagingSharedVault(null);
                    setSharedVaultModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <Users className="h-3.5 w-3.5 text-[#635BDB]" />
                  New Shared Vault
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('sharing')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'sharing'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <Share2 className="h-3.5 w-3.5 text-[#635BDB]" />
                  Sharing & Links
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('recovery')}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    activeTool === 'recovery'
                      ? 'bg-indigo-50 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#635BDB]" />
                  Backup & Recovery
                </button>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <div className="min-w-0 flex-1 space-y-4">
            {clipboardCountdown > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-[#5249C9]">
                <span>
                  Secret copied. Best-effort clipboard clear in{' '}
                  <strong className="tabular-nums">{clipboardCountdown}s</strong> (subject to
                  browser/OS clipboard permissions).
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearClipboardNow()}
                  className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-50"
                >
                  Clear Now
                </button>
              </div>
            )}

            {bootstrap.legacyUnmigratedCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="text-xs text-amber-900">
                    <strong>{bootstrap.legacyUnmigratedCount} legacy credential</strong>
                    {bootstrap.legacyUnmigratedCount === 1 ? '' : 's'} still encrypted with the
                    older server-side key. Migrate now to protect all metadata and secrets under
                    your Zero-Knowledge Master Password.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMigrationOpen(true)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Migrate Legacy Records
                </button>
              </div>
            )}

            {activeTool === 'generator' ? (
              <PasswordGeneratorPanel onCopySecret={handleCopySecret} />
            ) : activeTool === 'watchtower' ? (
              <WatchtowerPanel
                items={items}
                vaultMap={vaultMap}
                onFixItem={(item) => {
                  setEditingItem(item);
                  setItemModalOpen(true);
                }}
              />
            ) : activeTool === 'authenticator' ? (
              <AuthenticatorPanel
                items={items}
                vaultMap={vaultMap}
                copiedKey={copiedKey}
                onCopyOtp={(k, code, itemId) =>
                  void handleCopySecret(k, code, 'OTP code', itemId)
                }
                onAddAuthenticator={() => {
                  setEditingItem(null);
                  setTypeFilter('login');
                  setItemModalOpen(true);
                }}
                onEditItem={(item) => {
                  setEditingItem(item);
                  setItemModalOpen(true);
                }}
              />
            ) : activeTool === 'sharing' ? (
              <SharingCenterPanel
                getPrivateKey={getPrivateKey}
                copiedKey={copiedKey}
                onCopySecret={(k, v, l) => void handleCopySecret(k, v, l)}
                onNotify={(title, variant) => pushToast({ title, variant })}
                onVaultLocked={() => void clearMemoryKeysAndLock(false)}
              />
            ) : activeTool === 'trash' ? (
              <TrashPanel
                vaultMap={vaultMap}
                getVaultKey={getVaultKey}
                onRestored={(item, rawDto) => {
                  rawItemDtosRef.current.set(item.id, rawDto);
                  setItems((prev) => [item, ...prev]);
                }}
                onNotify={(title, variant) => pushToast({ title, variant })}
                onVaultLocked={() => void clearMemoryKeysAndLock(false)}
              />
            ) : activeTool === 'recovery' && bootstrap ? (
              <BackupRecoveryPanel
                userId={currentMember.id}
                userEmail={currentMember.email}
                bootstrap={bootstrap}
                vaults={vaults}
                items={items}
                inactivityMinutes={inactivityMinutes}
                onChangeInactivity={(m) => void handleChangeInactivity(m)}
                lockOnTabHide={lockOnTabHide}
                onToggleLockOnTabHide={(next) => {
                  setLockOnTabHide(next);
                  pushToast({
                    title: next
                      ? 'Tab-switch auto-lock enabled for this session'
                      : 'Tab-switch auto-lock disabled',
                    variant: 'default',
                  });
                }}
                getVaultKey={getVaultKey}
                onImportedItem={(item, rawDto) => {
                  rawItemDtosRef.current.set(item.id, rawDto);
                  setItems((prev) => [item, ...prev]);
                }}
                onNotify={(title, variant) => pushToast({ title, variant })}
                onVaultLocked={() => void clearMemoryKeysAndLock(false)}
              />
            ) : (
              <>
                {/* Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                    <span className="text-xs font-semibold text-slate-800 px-1">
                      {currentScopeHeading}
                    </span>
                    <SearchInput
                      value={search}
                      onChange={setSearch}
                      placeholder="Search decrypted items locally..."
                      className="w-full sm:w-64"
                    />
                    <FilterDropdown
                      label="Tag"
                      value={categoryFilter}
                      onChange={setCategoryFilter}
                      options={[
                        { label: 'All', value: 'all' },
                        ...ITEM_CATEGORIES.map((c) => ({ label: c, value: c })),
                      ]}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        aria-label="Grid view"
                        className={cn(
                          'inline-flex h-7 w-7 items-center justify-center rounded-md',
                          viewMode === 'grid'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-400 hover:text-slate-700'
                        )}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        aria-label="List view"
                        className={cn(
                          'inline-flex h-7 w-7 items-center justify-center rounded-md',
                          viewMode === 'list'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-400 hover:text-slate-700'
                        )}
                      >
                        <List className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      <select
                        aria-label="Inactivity auto-lock"
                        value={inactivityMinutes}
                        onChange={(e) => void handleChangeInactivity(Number(e.target.value))}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                      >
                        <option value={5}>5m</option>
                        <option value={15}>15m</option>
                        <option value={30}>30m</option>
                        <option value={60}>60m</option>
                      </select>
                    </div>
                  </div>
                </div>

                {loadingItems && items.length === 0 ? (
                  <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-14">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <RefreshCw className="h-4 w-4 animate-spin text-[#635BDB]" />
                      Decrypting vault items locally...
                    </div>
                  </div>
                ) : filteredItems.length === 0 ? (
                  <EmptyState
                    icon={<KeyRound className="h-5 w-5" />}
                    title={`No items in ${currentScopeHeading}`}
                    description="Store logins, secure notes, credit cards, identities, API keys, SSH keys, database credentials, or Wi-Fi secrets — all encrypted in your browser."
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(null);
                          setItemModalOpen(true);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Encrypted Item
                      </button>
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    <div
                      className={cn(
                        viewMode === 'grid'
                          ? 'grid grid-cols-1 gap-3.5 md:grid-cols-2'
                          : 'space-y-2.5'
                      )}
                    >
                      {filteredItems.map((item) => {
                        const meta = ITEM_TYPE_META[item.payload.type];
                        const vault = vaultMap.get(item.vaultId);
                        const subtitle = getItemPrimarySubtitle(item.payload);
                        const quickCopy = getQuickCopyTarget(item);
                        const isCopied = copiedKey === `card-${item.id}`;

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              setSelectedItem(item);
                              markRecentlyUsed(item.id);
                            }}
                            className={cn(
                              'group cursor-pointer rounded-xl border border-slate-200 bg-white transition-all hover:border-[#635BDB]/40 hover:shadow-sm',
                              viewMode === 'grid'
                                ? 'p-4 flex flex-col justify-between gap-3'
                                : 'px-4 py-3 flex items-center justify-between gap-3'
                            )}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#635BDB] group-hover:border-indigo-200 group-hover:bg-indigo-50">
                                <ItemTypeIcon type={item.payload.type} className="h-4 w-4" />
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h3 className="truncate text-sm font-semibold text-slate-900">
                                    {item.payload.title}
                                  </h3>
                                  <span
                                    className={cn(
                                      'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                      meta.badgeClass
                                    )}
                                  >
                                    {meta.label}
                                  </span>
                                  {vault && scope.kind !== 'vault' && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                      <VaultIcon icon={vault.icon} className="h-2.5 w-2.5" />
                                      {vault.name}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-xs text-slate-500">
                                  {subtitle}
                                </p>
                              </div>
                            </div>

                            <div
                              className={cn(
                                'flex items-center gap-1.5 shrink-0',
                                viewMode === 'grid' && 'justify-between border-t border-slate-100 pt-2.5'
                              )}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {viewMode === 'grid' && (
                                <span className="text-[10px] text-slate-400">
                                  Updated {formatTimestamp(item.updatedAt)}
                                </span>
                              )}

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleFavorite(item)}
                                  aria-label={
                                    item.favorite ? 'Remove favorite' : 'Favorite item'
                                  }
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-amber-500"
                                >
                                  <Star
                                    className={cn(
                                      'h-3.5 w-3.5',
                                      item.favorite && 'fill-amber-400 text-amber-500'
                                    )}
                                  />
                                </button>

                                {quickCopy && (vault?.canCopySecrets ?? true) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopySecret(
                                        `card-${item.id}`,
                                        quickCopy.value,
                                        quickCopy.label,
                                        item.id
                                      )
                                    }
                                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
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
                          </div>
                        );
                      })}
                    </div>

                    {nextCursor && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          disabled={loadingItems}
                          onClick={() => void loadItemsForScope('all', nextCursor)}
                          className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          {loadingItems ? 'Loading...' : 'Load More Items'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Item Details Drawer */}
      <VaultItemDetailsDrawer
        item={selectedItem}
        vault={selectedItem ? vaultMap.get(selectedItem.vaultId) ?? null : null}
        getVaultKey={getVaultKey}
        copiedKey={copiedKey}
        onClose={() => setSelectedItem(null)}
        onCopySecret={(k, v, l) => void handleCopySecret(k, v, l, selectedItem?.id)}
        onToggleFavorite={(it) => void handleToggleFavorite(it)}
        onShare={(it) => {
          const rawDto = rawItemDtosRef.current.get(it.id);
          if (!rawDto) {
            pushToast({ title: 'Reload items before sharing.', variant: 'warning' });
            return;
          }
          setSelectedItem(null);
          setSharingItem({ item: it, rawDto });
        }}
        onEdit={(it) => {
          setSelectedItem(null);
          setEditingItem(it);
          setItemModalOpen(true);
        }}
        onDelete={(it) => setDeletingItem(it)}
        onVersionRestored={(restoredItem, rawDto) => {
          rawItemDtosRef.current.set(restoredItem.id, rawDto);
          setItems((prev) =>
            prev.map((x) => (x.id === restoredItem.id ? restoredItem : x))
          );
          setSelectedItem(restoredItem);
          pushToast({ title: 'Restored item version', variant: 'success' });
        }}
      />

      {unlocked && (
        <>
          <SharedVaultModal
            open={sharedVaultModalOpen}
            userId={currentMember.id}
            managingVault={managingSharedVault}
            getVaultKey={getVaultKey}
            onClose={() => {
              setSharedVaultModalOpen(false);
              setManagingSharedVault(null);
            }}
            onSharedVaultCreated={(vault, vaultKey) => {
              vaultKeysRef.current.set(vault.id, vaultKey);
              setVaults((prev) => [...prev, vault]);
              setScope({ kind: 'vault', vaultId: vault.id });
              setActiveTool('items');
              pushToast({ title: `Created shared vault "${vault.name}"`, variant: 'success' });
            }}
            onVaultLocked={() => void clearMemoryKeysAndLock(false)}
          />

          <ShareItemModal
            open={Boolean(sharingItem)}
            userId={currentMember.id}
            item={sharingItem?.item ?? null}
            rawItemDto={sharingItem?.rawDto ?? null}
            getVaultKey={getVaultKey}
            onClose={() => setSharingItem(null)}
            onShared={(msg) => pushToast({ title: msg, variant: 'success' })}
            onVaultLocked={() => void clearMemoryKeysAndLock(false)}
          />
        </>
      )}

      {/* Add / Edit Item Modal */}
      {unlocked && vaults.length > 0 && (
        <VaultItemFormModal
          open={itemModalOpen}
          vaults={vaults}
          defaultVaultId={defaultCreateVaultId}
          initialItemType={typeFilter !== 'all' ? typeFilter : 'login'}
          editingItem={editingItem}
          getVaultKey={getVaultKey}
          onClose={() => {
            setItemModalOpen(false);
            setEditingItem(null);
          }}
          onSaved={handleSavedItem}
          onVaultLocked={() => void clearMemoryKeysAndLock(false)}
        />
      )}

      {/* Create / Manage Vault Modal */}
      {unlocked && (
        <VaultManageModal
          open={vaultModalOpen}
          userId={currentMember.id}
          editingVault={editingVault}
          getAukKey={getAukKey}
          onClose={() => {
            setVaultModalOpen(false);
            setEditingVault(null);
          }}
          onCreated={(vault, vaultKey) => {
            vaultKeysRef.current.set(vault.id, vaultKey);
            setVaults((prev) => [...prev, vault]);
            setScope({ kind: 'vault', vaultId: vault.id });
            setActiveTool('items');
            pushToast({ title: `Created vault "${vault.name}"`, variant: 'success' });
          }}
          onUpdated={(vaultId, name, icon) => {
            setVaults((prev) =>
              prev.map((v) => (v.id === vaultId ? { ...v, name, icon } : v))
            );
            setArchivedVaults((prev) =>
              prev.map((v) => (v.id === vaultId ? { ...v, name, icon } : v))
            );
            pushToast({ title: 'Vault updated', variant: 'success' });
          }}
          onArchived={(vaultId, archived) => {
            if (archived) {
              const target = vaults.find((v) => v.id === vaultId);
              setVaults((prev) => prev.filter((v) => v.id !== vaultId));
              if (target) {
                setArchivedVaults((prev) => [...prev, { ...target, isArchived: true }]);
              }
              setItems((prev) => prev.filter((i) => i.vaultId !== vaultId));
              if (scope.kind === 'vault' && scope.vaultId === vaultId) {
                setScope({ kind: 'all' });
              }
              pushToast({ title: 'Vault archived', variant: 'default' });
            } else {
              const target = archivedVaults.find((v) => v.id === vaultId);
              setArchivedVaults((prev) => prev.filter((v) => v.id !== vaultId));
              if (target) {
                setVaults((prev) => [...prev, { ...target, isArchived: false }]);
              }
              void loadItemsForScope('all');
              pushToast({ title: 'Vault restored', variant: 'success' });
            }
          }}
          onDeleted={(vaultId) => {
            vaultKeysRef.current.delete(vaultId);
            setVaults((prev) => prev.filter((v) => v.id !== vaultId));
            setArchivedVaults((prev) => prev.filter((v) => v.id !== vaultId));
            setItems((prev) => prev.filter((i) => i.vaultId !== vaultId));
            if (scope.kind === 'vault' && scope.vaultId === vaultId) {
              setScope({ kind: 'all' });
            }
            pushToast({ title: 'Vault permanently deleted', variant: 'default' });
          }}
          onVaultLocked={() => void clearMemoryKeysAndLock(false)}
        />
      )}

      {/* Archived Vaults Modal */}
      <Modal
        open={showArchivedModal}
        onClose={() => setShowArchivedModal(false)}
        title="Archived Vaults"
        subtitle="Manage or restore archived vaults."
        maxWidth="460px"
      >
        <div className="space-y-2">
          {archivedVaults.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No archived vaults.</p>
          ) : (
            archivedVaults.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <VaultIcon icon={v.icon as VaultIconName} className="h-4 w-4 text-slate-500" />
                  <span className="truncate text-xs font-semibold text-slate-800">{v.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowArchivedModal(false);
                    setEditingVault(v);
                    setVaultModalOpen(true);
                  }}
                  className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Manage
                </button>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Legacy Migration Modal */}
      {unlocked && personalVault && (
        <LegacyMigrationModal
          open={migrationOpen}
          vaultId={personalVault.id}
          getVaultKey={() => getVaultKey(personalVault.id)}
          legacyCount={bootstrap?.legacyUnmigratedCount ?? 0}
          userEmail={currentMember.email}
          onClose={() => setMigrationOpen(false)}
          onMigrated={handleMigrated}
        />
      )}

      {/* Delete Item Confirm */}
      <ConfirmDialog
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        onConfirm={() => void handleConfirmDelete()}
        title={deletingItem ? `Delete "${deletingItem.payload.title}"?` : 'Delete item?'}
        description="This removes the encrypted item from your active vault."
        confirmLabel="Delete"
        variant="danger"
      />

      {/* Activity Modal */}
      <Modal
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        title="Vault Activity History"
        subtitle="Zero-secret security audit events for your personal and managed shared vaults."
        maxWidth="640px"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(auditEvents, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `arthovista-vault-audit-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              disabled={auditEvents.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Activity JSON
            </button>
            <button
              type="button"
              onClick={() => setActivityOpen(false)}
              className="h-8 rounded-lg bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              Close
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={auditVaultFilter}
              onChange={(e) => setAuditVaultFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            >
              <option value="all">All Vaults</option>
              {vaults.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <select
              value={auditEventFilter}
              onChange={(e) => setAuditEventFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            >
              <option value="all">All Event Types</option>
              {Array.from(new Set(auditEvents.map((e) => e.eventType))).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
            {auditEvents.filter(
              (ev) =>
                (auditVaultFilter === 'all' || ev.vaultId === auditVaultFilter) &&
                (auditEventFilter === 'all' || ev.eventType === auditEventFilter)
            ).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No matching vault activity events recorded yet.
              </p>
            ) : (
              auditEvents
                .filter(
                  (ev) =>
                    (auditVaultFilter === 'all' || ev.vaultId === auditVaultFilter) &&
                    (auditEventFilter === 'all' || ev.eventType === auditEventFilter)
                )
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9]">
                          {ev.eventType}
                        </span>
                        {ev.vaultName && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                            {ev.vaultName}
                          </span>
                        )}
                        {ev.actorName && (
                          <span className="text-[11px] text-slate-500">by {ev.actorName}</span>
                        )}
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatTimestamp(ev.createdAt)}
                      </span>
                    </div>
                    {Object.keys(ev.metadata).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {Object.entries(ev.metadata).map(([mk, mv]) => (
                          <span
                            key={mk}
                            className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 border border-slate-100"
                          >
                            {mk}: {String(mv)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
