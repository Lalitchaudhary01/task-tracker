'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  FolderGit2,
  FolderOpen,
  History,
  Link2,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Unlink,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { cn, formatTimestamp } from '@/lib/utils';
import {
  disconnectGoogleDriveAction,
  disconnectSharedDriveMappingAction,
  getSharedDrivesDashboardAction,
  listGoogleSharedDrivesAction,
  reconcileGoogleDrivePermissionsAction,
  retryGoogleDriveSyncAction,
  startGoogleDriveOAuthAction,
  syncGoogleSharedDriveAction,
  verifyGoogleDriveHealthAction,
} from '../actions';
import type {
  DriveIntegrationStatusDTO,
  GoogleSharedDriveItemDTO,
  SharedDrivesDashboardDTO,
} from '../types';
import { formatFileSize } from '../utils';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { DriveSectionHeader } from './DriveSectionHeader';
import { GoogleConnectionCard } from './GoogleConnectionCard';

const ConflictResolutionModal = dynamic(
  () => import('./ConflictResolutionModal').then((m) => m.ConflictResolutionModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const FolderMappingModal = dynamic(
  () => import('./FolderMappingModal').then((m) => m.FolderMappingModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const SharedDriveExplorerModal = dynamic(
  () => import('./SharedDriveExplorerModal').then((m) => m.SharedDriveExplorerModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const SharedDriveMembersModal = dynamic(
  () => import('./SharedDriveMembersModal').then((m) => m.SharedDriveMembersModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

type DashboardTab = 'mappings' | 'documents' | 'history';

const SYNC_STATUS_BADGE: Record<string, string> = {
  SYNCED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  CONNECTED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  MAPPED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  SYNCING: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  CONFLICT: 'border-amber-300 bg-amber-50 text-amber-900',
  FAILED: 'border-rose-200 bg-rose-50 text-rose-700',
  REMOTE_DELETED: 'border-rose-200 bg-rose-50 text-rose-700',
  LOCAL_ONLY: 'border-slate-200 bg-slate-100 text-slate-600',
  UNMAPPED: 'border-slate-200 bg-slate-100 text-slate-600',
  NOT_CONNECTED: 'border-slate-200 bg-slate-100 text-slate-600',
};

export function SharedDrivesClient() {
  const [dashboard, setDashboard] = useState<SharedDrivesDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('mappings');
  const [selectedClientId, setSelectedClientId] = useState<string>('');

  const [explorerDrive, setExplorerDrive] = useState<GoogleSharedDriveItemDTO | null>(null);
  const [membersDrive, setMembersDrive] = useState<GoogleSharedDriveItemDTO | null>(null);
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [mappingPrefill, setMappingPrefill] = useState<{
    folderId?: string;
    googleFolderId?: string;
    driveId?: string | null;
  }>({});
  const [conflictTarget, setConflictTarget] = useState<{
    resourceType: 'FOLDER' | 'DOCUMENT';
    resourceId: string;
    label: string;
    status: string;
  } | null>(null);
  const [pendingDisconnectDrive, setPendingDisconnectDrive] =
    useState<GoogleSharedDriveItemDTO | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const res = await getSharedDrivesDashboardAction();
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDashboard(res.data);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authStatus = params.get('googleAuth');
    const authErr = params.get('googleAuthError');
    if (authStatus === 'connected') {
      window.setTimeout(() => {
        setNotice('Google Workspace account connected and encrypted securely.');
      }, 0);
    } else if (authErr) {
      window.setTimeout(() => {
        setError(authErr);
      }, 0);
    }

    const t = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadDashboard]);

  const handleStartOAuth = async () => {
    setBusy(true);
    setError(null);
    const res = await startGoogleDriveOAuthAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    window.location.assign(res.data.authorizeUrl);
  };

  const handleCheckHealth = async () => {
    setBusy(true);
    setError(null);
    const res = await verifyGoogleDriveHealthAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
    } else {
      setNotice(`Connection verified: ${res.data.status}`);
    }
    await loadDashboard();
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError(null);
    const res = await disconnectGoogleDriveAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Google Drive disconnected.');
    await loadDashboard();
  };

  const handleRefreshDrives = async () => {
    setBusy(true);
    setError(null);
    const res = await listGoogleSharedDrivesAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`Synced ${res.data.length} Google Shared Drive(s) from Workspace.`);
    await loadDashboard();
  };

  const handleSyncAll = async (mode: 'FULL' | 'INCREMENTAL') => {
    setBusy(true);
    setError(null);
    const res = await syncGoogleSharedDriveAction({ mode });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      await loadDashboard();
      return;
    }
    setNotice(
      `${mode} sync finished: ${res.data.processedFolders} folders, ${res.data.processedDocuments} documents checked (${res.data.conflictsDetected} conflicts).`
    );
    await loadDashboard();
  };

  const handleSyncSingleDrive = async (drive: GoogleSharedDriveItemDTO) => {
    if (!drive.googleDriveId) return;
    setBusy(true);
    setError(null);
    const res = await syncGoogleSharedDriveAction({
      sharedDriveId: drive.googleDriveId,
      mode: 'FULL',
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Synced Shared Drive '${drive.name}': ${res.data.processedFolders} mapped folders, ${res.data.processedDocuments} docs.`
    );
    await loadDashboard();
  };

  const handleSyncClient = async () => {
    if (!selectedClientId) return;
    setBusy(true);
    setError(null);
    const res = await syncGoogleSharedDriveAction({
      clientId: selectedClientId,
      mode: 'FULL',
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Client sync complete: ${res.data.processedFolders} folders, ${res.data.processedDocuments} documents.`
    );
    await loadDashboard();
  };

  const handleRetryFailed = async () => {
    setBusy(true);
    setError(null);
    const res = await retryGoogleDriveSyncAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Retry complete: ${res.data.retriedPermissions} permission(s) and ${res.data.retriedFolders} folder(s) re-evaluated.`
    );
    await loadDashboard();
  };

  const handleReconcileDrift = async () => {
    setBusy(true);
    setError(null);
    const res = await reconcileGoogleDrivePermissionsAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Permission drift audit complete across ${res.data.checkedFolders} mapped folders (${res.data.findingsCreatedOrUpdated} new findings recorded).`
    );
    await loadDashboard();
  };

  const conn = dashboard?.connection;
  const headerIntegration: DriveIntegrationStatusDTO | undefined = conn
    ? {
        connected: conn.connected,
        mode: conn.authMethod === 'NONE' ? 'NOT_CONNECTED' : conn.authMethod,
        providerLabel:
          conn.authMethod === 'OAUTH'
            ? 'Google Drive API (OAuth 2.0)'
            : conn.authMethod === 'SERVICE_ACCOUNT'
              ? 'Google Drive API (Service Account)'
              : 'Not Connected',
        notice: '',
      }
    : undefined;

  const isConnected = Boolean(conn?.connected);
  const summary = dashboard?.syncSummary;

  return (
    <div className="space-y-5">
      <DriveSectionHeader
        title="Shared Drives & Google Drive Sync"
        subtitle="Connect Google Workspace, browse Shared Drives, map client folder trees, synchronize documents, and reconcile live permissions."
        integration={headerIntegration}
        onRefresh={() => void loadDashboard()}
        refreshing={loading || busy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isConnected || busy}
              onClick={() => void handleReconcileDrift()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Drift Check
              {(dashboard?.openDriftCount ?? 0) > 0 && (
                <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                  {dashboard?.openDriftCount}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={!isConnected || busy}
              onClick={() => void handleRefreshDrives()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Shared Drives
            </button>

            <button
              type="button"
              disabled={!isConnected || busy}
              onClick={() => void handleSyncAll('FULL')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Sync All
            </button>
          </div>
        }
      />

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Connection Status Card */}
      {conn && (
        <GoogleConnectionCard
          connection={conn}
          busy={busy}
          onStartOAuth={handleStartOAuth}
          onCheckHealth={handleCheckHealth}
          onDisconnect={handleDisconnect}
        />
      )}

      {/* Synchronization Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Mapped Folders', value: summary?.mappedFoldersCount ?? 0 },
          { label: 'Mapped Documents', value: summary?.mappedDocumentsCount ?? 0 },
          { label: 'Synced Items', value: summary?.syncedCount ?? 0 },
          { label: 'Pending Sync', value: summary?.pendingCount ?? 0 },
          { label: 'Conflicts / Deleted', value: (summary?.conflictCount ?? 0) + (summary?.remoteDeletedCount ?? 0) },
          { label: 'Failed Syncs', value: summary?.failedCount ?? 0 },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
          >
            <span className="text-[11px] font-medium text-slate-500">{card.label}</span>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Shared Drives Table */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Google Workspace Shared Drives</h2>
            <p className="text-xs text-slate-500">
              Browse remote trees, inspect Shared Drive membership & external users, and trigger targeted sync.
            </p>
          </div>
          <Link
            href="/admin/drive-management/security"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Permission Drift Findings ({dashboard?.openDriftCount ?? 0})
          </Link>
        </div>

        {(dashboard?.sharedDrives.length ?? 0) === 0 ? (
          <EmptyState
            title="No Shared Drives synchronized yet"
            description={
              isConnected
                ? 'Click Refresh Shared Drives to list Google Workspace Shared Drives.'
                : 'Connect Google Drive above or review server credentials before listing Shared Drives.'
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Shared Drive</th>
                  <th className="px-3 py-3">Google Drive ID</th>
                  <th className="px-3 py-3">Owner</th>
                  <th className="px-3 py-3">Members</th>
                  <th className="px-3 py-3">Folders / Files</th>
                  <th className="px-3 py-3">Last Synced</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard!.sharedDrives.map((drive) => (
                  <tr key={drive.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{drive.name}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-500">
                      {drive.googleDriveId ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{drive.ownerName ?? 'Workspace'}</td>
                    <td className="px-3 py-3">
                      <span className="font-semibold text-slate-900">{drive.memberCount}</span>
                      {drive.externalMemberCount > 0 && (
                        <span className="ml-1.5 rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          {drive.externalMemberCount} ext
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {drive.folderCount} folders · {drive.fileCount} files
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-500">
                      {drive.lastSyncedAt ? formatTimestamp(drive.lastSyncedAt) : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          SYNC_STATUS_BADGE[drive.syncStatus] ?? SYNC_STATUS_BADGE.LOCAL_ONLY
                        )}
                      >
                        {drive.syncStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!isConnected || !drive.googleDriveId}
                          onClick={() => setExplorerDrive(drive)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <FolderOpen className="h-3 w-3" />
                          Browse
                        </button>
                        <button
                          type="button"
                          disabled={!isConnected || !drive.googleDriveId}
                          onClick={() => setMembersDrive(drive)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Users className="h-3 w-3" />
                          Members
                        </button>
                        <button
                          type="button"
                          disabled={!isConnected || !drive.googleDriveId || busy}
                          onClick={() => void handleSyncSingleDrive(drive)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDisconnectDrive(drive)}
                          title="Disconnect mapping"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Unlink className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sync Controls + Mappings / Document Sync / History Tabs */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[12px] border border-slate-200 bg-slate-50 p-1">
            {[
              { id: 'mappings' as const, label: 'Folder Mappings', icon: FolderGit2 },
              { id: 'documents' as const, label: 'Document Sync States', icon: CheckCircle2 },
              { id: 'history' as const, label: 'Sync History', icon: History },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-semibold cursor-pointer',
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <Icon className="h-3.5 w-3.5 text-[#635BDB]" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select client for targeted sync"
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs cursor-pointer"
            >
              <option value="">Select client to sync...</option>
              {(dashboard?.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!isConnected || !selectedClientId || busy}
              onClick={() => void handleSyncClient()}
              className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              Sync Client
            </button>
            <button
              type="button"
              disabled={!isConnected || busy}
              onClick={() => void handleRetryFailed()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
            >
              <RotateCw className="h-3 w-3" />
              Retry Failed
            </button>
            <button
              type="button"
              disabled={!isConnected || (dashboard?.folderMappings.length ?? 0) === 0}
              onClick={() => {
                setMappingPrefill({});
                setMappingModalOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-45 cursor-pointer"
            >
              <Link2 className="h-3 w-3" />
              Map Folder
            </button>
          </div>
        </div>

        {activeTab === 'mappings' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Client / ArthoVista Path</th>
                  <th className="px-3 py-2.5">Google Folder ID</th>
                  <th className="px-3 py-2.5">Mapping Status</th>
                  <th className="px-3 py-2.5">Sync Status</th>
                  <th className="px-3 py-2.5">Last Synced</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(dashboard?.folderMappings ?? []).slice(0, 40).map((row) => (
                  <tr key={row.folderId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{row.clientName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{row.folderPath}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                      {row.googleFolderId ?? 'Unmapped'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          SYNC_STATUS_BADGE[row.mappingStatus] ?? SYNC_STATUS_BADGE.UNMAPPED
                        )}
                      >
                        {row.mappingStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          SYNC_STATUS_BADGE[row.syncStatus] ?? SYNC_STATUS_BADGE.LOCAL_ONLY
                        )}
                      >
                        {row.syncStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-500">
                      {row.lastSyncedAt ? formatTimestamp(row.lastSyncedAt) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!isConnected}
                          onClick={() => {
                            setMappingPrefill({
                              folderId: row.folderId,
                              googleFolderId: row.googleFolderId ?? '',
                              driveId: row.googleDriveId,
                            });
                            setMappingModalOpen(true);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          {row.googleFolderId ? 'Remap' : 'Map'}
                        </button>
                        {(row.syncStatus === 'CONFLICT' ||
                          row.syncStatus === 'REMOTE_DELETED' ||
                          row.syncStatus === 'FAILED') && (
                          <button
                            type="button"
                            onClick={() =>
                              setConflictTarget({
                                resourceType: 'FOLDER',
                                resourceId: row.folderId,
                                label: row.folderPath,
                                status: row.syncStatus,
                              })
                            }
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'documents' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Document</th>
                  <th className="px-3 py-2.5">Folder Path</th>
                  <th className="px-3 py-2.5">Google File ID</th>
                  <th className="px-3 py-2.5">Sync Status</th>
                  <th className="px-3 py-2.5">Remote Modified</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(dashboard?.documentSyncRows ?? []).map((doc) => (
                  <tr key={doc.documentId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{doc.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {doc.clientName} · {formatFileSize(doc.sizeBytes)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {doc.folderPath}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                      {doc.googleFileId ?? 'Local only'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          SYNC_STATUS_BADGE[doc.syncStatus] ?? SYNC_STATUS_BADGE.LOCAL_ONLY
                        )}
                      >
                        {doc.syncStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-500">
                      {doc.remoteModifiedAt ? formatTimestamp(doc.remoteModifiedAt) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {(doc.syncStatus === 'CONFLICT' ||
                        doc.syncStatus === 'REMOTE_DELETED' ||
                        doc.syncStatus === 'FAILED') && (
                        <button
                          type="button"
                          onClick={() =>
                            setConflictTarget({
                              resourceType: 'DOCUMENT',
                              resourceId: doc.documentId,
                              label: doc.name,
                              status: doc.syncStatus,
                            })
                          }
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Resource</th>
                  <th className="px-3 py-2.5">Client</th>
                  <th className="px-3 py-2.5">Operation / Direction</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Error Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(dashboard?.syncHistory ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-400">
                      No synchronization jobs logged yet.
                    </td>
                  </tr>
                ) : (
                  dashboard!.syncHistory.map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {job.resourceLabel}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{job.clientName ?? 'Workspace'}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {job.operation} · <span className="text-[11px]">{job.direction}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            SYNC_STATUS_BADGE[job.status] ?? SYNC_STATUS_BADGE.LOCAL_ONLY
                          )}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-500">
                        {formatTimestamp(job.startedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-rose-600">
                        {job.errorDetails || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      <SharedDriveExplorerModal
        drive={explorerDrive}
        onClose={() => setExplorerDrive(null)}
        onMapNode={(node) => {
          setExplorerDrive(null);
          setMappingPrefill({
            googleFolderId: node.id,
            driveId: node.driveId,
          });
          setMappingModalOpen(true);
        }}
      />

      <SharedDriveMembersModal
        drive={membersDrive}
        onClose={() => setMembersDrive(null)}
        onChanged={loadDashboard}
      />

      {mappingModalOpen && dashboard && (
        <FolderMappingModal
          open={mappingModalOpen}
          onClose={() => setMappingModalOpen(false)}
          folderRows={dashboard.folderMappings}
          sharedDrives={dashboard.sharedDrives}
          initialFolderId={mappingPrefill.folderId}
          initialGoogleFolderId={mappingPrefill.googleFolderId}
          initialDriveId={mappingPrefill.driveId}
          onMapped={loadDashboard}
        />
      )}

      <ConflictResolutionModal
        target={conflictTarget}
        onClose={() => setConflictTarget(null)}
        onResolved={loadDashboard}
      />

      <ConfirmDialog
        open={Boolean(pendingDisconnectDrive)}
        onClose={() => setPendingDisconnectDrive(null)}
        variant="danger"
        title="Disconnect Shared Drive Mapping"
        description={
          pendingDisconnectDrive
            ? `Unlink Shared Drive '${pendingDisconnectDrive.name}' from ArthoVista? Remote Google Drive files will NOT be deleted.`
            : 'Disconnect Shared Drive mapping?'
        }
        confirmLabel="Disconnect Mapping"
        onConfirm={() => {
          if (pendingDisconnectDrive) {
            void disconnectSharedDriveMappingAction(pendingDisconnectDrive.id).then(loadDashboard);
          }
        }}
      />
    </div>
  );
}
