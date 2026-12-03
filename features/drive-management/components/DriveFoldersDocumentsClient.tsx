'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Info,
  Lock,
  Plus,
  ServerOff,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { cn, formatTimestamp } from '@/lib/utils';
import { useWorkspace } from '@/features/providers';
import { listDriveClientsAction } from '../actions/clients.actions';
import {
  archiveDriveDocumentAction,
  deleteDriveDocumentAction,
  listFolderDocumentsAction,
  moveDriveDocumentAction,
  renameDriveDocumentAction,
  uploadDriveDocumentAction,
} from '../actions/documents.actions';
import {
  archiveDriveFolderAction,
  createDriveFolderAction,
  deleteDriveFolderAction,
  listClientFolderTreeAction,
  moveDriveFolderAction,
  renameDriveFolderAction,
} from '../actions/folders.actions';
import { getDriveOverviewAction } from '../actions/overview.actions';
import { useFolderTree } from '../hooks';
import type {
  DriveClientDTO,
  DriveDocumentDTO,
  DriveFolderDTO,
  DriveIntegrationStatusDTO,
  DriveStorageStatusDTO,
} from '../types';
import { formatFileSize, getDocumentCategoryLabel } from '../utils';
import { DriveSectionHeader } from './DriveSectionHeader';

function DocIcon({ mimeType }: { mimeType: string }) {
  const cat = getDocumentCategoryLabel(mimeType);
  if (cat === 'Image') return <ImageIcon className="h-4 w-4 text-emerald-600" />;
  if (cat === 'Excel') return <FileSpreadsheet className="h-4 w-4 text-teal-600" />;
  return <FileText className="h-4 w-4 text-[#635BDB]" />;
}

export function DriveFoldersDocumentsClient() {
  const searchParams = useSearchParams();
  const initialClientParam = searchParams.get('clientId') ?? '';
  const { pushToast } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [clients, setClients] = useState<DriveClientDTO[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(initialClientParam);
  const [folders, setFolders] = useState<DriveFolderDTO[]>([]);
  const [documents, setDocuments] = useState<DriveDocumentDTO[]>([]);
  const [integration, setIntegration] = useState<DriveIntegrationStatusDTO | undefined>();
  const [storageStatus, setStorageStatus] = useState<DriveStorageStatusDTO | null>(null);

  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [includeArchived, setIncludeArchived] = useState(false);
  const [docSearch, setDocSearch] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState<'all' | 'pdf' | 'word' | 'excel' | 'image'>('all');
  const [dateRangeFilter, setDateRangeFilter] = useState<'all' | '7d' | '30d' | '90d'>('all');

  const {
    selectedFolderId,
    setSelectedFolderId,
    expandedIds,
    toggleExpand,
    expandIds,
    folderSearch,
    setFolderSearch,
    breadcrumbs,
    visibleFolders,
  } = useFolderTree(folders);

  // Modals / Drawers state
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderSensitive, setNewFolderSensitive] = useState(false);

  const [renamingFolder, setRenamingFolder] = useState<DriveFolderDTO | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState('');
  const [movingFolder, setMovingFolder] = useState<DriveFolderDTO | null>(null);
  const [moveFolderTargetId, setMoveFolderTargetId] = useState('');
  const [deletingFolder, setDeletingFolder] = useState<DriveFolderDTO | null>(null);

  const [previewDoc, setPreviewDoc] = useState<DriveDocumentDTO | null>(null);
  const [metadataDoc, setMetadataDoc] = useState<DriveDocumentDTO | null>(null);
  const [renamingDoc, setRenamingDoc] = useState<DriveDocumentDTO | null>(null);
  const [renameDocValue, setRenameDocValue] = useState('');
  const [movingDoc, setMovingDoc] = useState<DriveDocumentDTO | null>(null);
  const [moveDocTargetFolderId, setMoveDocTargetFolderId] = useState('');
  const [deletingDoc, setDeletingDoc] = useState<DriveDocumentDTO | null>(null);

  const loadBootstrap = useCallback(async () => {
    const [clientsRes, overviewRes] = await Promise.all([
      listDriveClientsAction({ status: 'ALL', page: 1, pageSize: 100 }),
      getDriveOverviewAction(),
    ]);
    setLoadingClients(false);
    if (overviewRes.ok) {
      setIntegration(overviewRes.data.integration);
    }
    if (!clientsRes.ok) {
      pushToast({ title: clientsRes.error, variant: 'danger' });
      return;
    }
    setClients(clientsRes.data.clients);
    setSelectedClientId((prev) => {
      if (prev && clientsRes.data.clients.some((c) => c.id === prev)) return prev;
      return clientsRes.data.clients[0]?.id ?? '';
    });
  }, [pushToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadBootstrap();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadBootstrap]);

  const loadFolderTree = useCallback(
    async (clientId: string) => {
      if (!clientId) {
        setFolders([]);
        setSelectedFolderId(null);
        return;
      }
      setLoadingFolders(true);
      const res = await listClientFolderTreeAction({ clientId, includeArchived });
      setLoadingFolders(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setFolders(res.data.folders);
      setStorageStatus(res.data.storageStatus);
      expandIds(res.data.folders.slice(0, 5).map((f) => f.id));
      setSelectedFolderId((prev) => {
        if (prev && res.data.folders.some((f) => f.id === prev)) return prev;
        return res.data.rootFolderId ?? res.data.folders[0]?.id ?? null;
      });
    },
    [includeArchived, expandIds, setSelectedFolderId, pushToast]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (selectedClientId) {
        void loadFolderTree(selectedClientId);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedClientId, loadFolderTree]);

  const loadDocuments = useCallback(async () => {
    if (!selectedClientId || !selectedFolderId) {
      setDocuments([]);
      return;
    }
    setLoadingDocs(true);
    const res = await listFolderDocumentsAction({
      clientId: selectedClientId,
      folderId: selectedFolderId,
      search: docSearch,
      fileType: fileTypeFilter,
      dateRange: dateRangeFilter,
      includeArchived,
    });
    setLoadingDocs(false);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setDocuments(res.data.documents);
  }, [
    selectedClientId,
    selectedFolderId,
    docSearch,
    fileTypeFilter,
    dateRangeFilter,
    includeArchived,
    pushToast,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDocuments();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDocuments]);

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) ?? null,
    [folders, selectedFolderId]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, DriveFolderDTO[]>();
    for (const f of visibleFolders) {
      const key = folderSearch.trim() ? '__search__' : f.parentId;
      const arr = map.get(key) ?? [];
      arr.push(f);
      map.set(key, arr);
    }
    return map;
  }, [visibleFolders, folderSearch]);

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedClientId || !selectedFolderId) return;

    const fd = new FormData();
    fd.append('clientId', selectedClientId);
    fd.append('folderId', selectedFolderId);
    fd.append('file', file);

    setUploading(true);
    const res = await uploadDriveDocumentAction(fd);
    setUploading(false);

    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: `Uploaded "${res.data.document.name}"`, variant: 'success' });
    void loadFolderTree(selectedClientId);
    void loadDocuments();
  };

  const handleCreateSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId || !newFolderName.trim()) return;
    const res = await createDriveFolderAction({
      clientId: selectedClientId,
      parentId: selectedFolderId,
      name: newFolderName.trim(),
      isSensitive: newFolderSensitive,
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setNewFolderOpen(false);
    setNewFolderName('');
    setNewFolderSensitive(false);
    if (selectedFolderId) expandIds([selectedFolderId]);
    pushToast({ title: `Created folder "${res.data.folder.name}"`, variant: 'success' });
    void loadFolderTree(selectedClientId);
  };

  const handleRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || !renameFolderValue.trim()) return;
    const res = await renameDriveFolderAction({
      folderId: renamingFolder.id,
      name: renameFolderValue.trim(),
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setRenamingFolder(null);
    setFolders(res.data.folders);
    pushToast({ title: 'Folder renamed', variant: 'success' });
    void loadDocuments();
  };

  const handleMoveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingFolder || !moveFolderTargetId) return;
    const res = await moveDriveFolderAction({
      folderId: movingFolder.id,
      targetParentId: moveFolderTargetId,
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setMovingFolder(null);
    setFolders(res.data.folders);
    pushToast({ title: 'Folder moved', variant: 'success' });
    void loadDocuments();
  };

  const handleDeleteFolder = async () => {
    if (!deletingFolder) return;
    const res = await deleteDriveFolderAction({ folderId: deletingFolder.id });
    setDeletingFolder(null);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Empty folder deleted', variant: 'default' });
    if (selectedFolderId === res.data.deletedFolderId) {
      setSelectedFolderId(folders[0]?.id ?? null);
    }
    void loadFolderTree(selectedClientId);
  };

  const handleRenameDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingDoc || !renameDocValue.trim()) return;
    const res = await renameDriveDocumentAction({
      documentId: renamingDoc.id,
      name: renameDocValue.trim(),
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setRenamingDoc(null);
    pushToast({ title: 'Document renamed', variant: 'success' });
    void loadDocuments();
  };

  const handleMoveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingDoc || !moveDocTargetFolderId) return;
    const res = await moveDriveDocumentAction({
      documentId: movingDoc.id,
      targetFolderId: moveDocTargetFolderId,
    });
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    setMovingDoc(null);
    pushToast({ title: 'Document moved', variant: 'success' });
    void loadFolderTree(selectedClientId);
    void loadDocuments();
  };

  const handleDeleteDoc = async () => {
    if (!deletingDoc) return;
    const res = await deleteDriveDocumentAction({ documentId: deletingDoc.id });
    setDeletingDoc(null);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Document permanently deleted', variant: 'default' });
    void loadFolderTree(selectedClientId);
    void loadDocuments();
  };

  const renderTreeNodes = (parentId: string | null, depth = 0): React.ReactNode => {
    const nodes = childrenByParent.get(parentId) ?? [];
    return nodes.map((folder) => {
      const hasChildren = (childrenByParent.get(folder.id) ?? []).length > 0;
      const expanded = expandedIds.has(folder.id);
      const selected = folder.id === selectedFolderId;

      return (
        <div key={folder.id}>
          <div
            className={cn(
              'group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors',
              selected
                ? 'bg-indigo-50 text-[#5249C9] font-medium'
                : 'text-slate-700 hover:bg-slate-50',
              folder.isArchived && 'opacity-60'
            )}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleExpand(folder.id)}
                  aria-label={expanded ? 'Collapse folder' : 'Expand folder'}
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-white"
                >
                  {expanded ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedFolderId(folder.id);
                  if (hasChildren && !expanded) toggleExpand(folder.id);
                }}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {selected ? (
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#635BDB]" />
                ) : (
                  <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
                <span className="truncate">{folder.name}</span>
                {folder.isSensitive && (
                  <Lock className="h-3 w-3 shrink-0 text-rose-500" aria-label="Sensitive folder" />
                )}
              </button>
            </div>

            <span className="text-[10px] tabular-nums text-slate-400 shrink-0">
              {folder.documentCount}
            </span>
          </div>

          {hasChildren && expanded && renderTreeNodes(folder.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <DriveSectionHeader
        title="Folders & Documents"
        subtitle="Navigate client service hierarchies, manage nested subfolders, upload validated files, and inspect metadata."
        integration={integration}
        onRefresh={() => {
          if (selectedClientId) {
            void loadFolderTree(selectedClientId);
            void loadDocuments();
          }
        }}
        refreshing={loadingFolders || loadingDocs}
      />

      {/* Client Selector & Storage Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Client</span>
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              disabled={loadingClients || clients.length === 0}
              className="h-9 min-w-[240px] rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
            >
              {clients.length === 0 ? (
                <option value="">No clients available</option>
              ) : (
                clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
            />
            <span>Include archived</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
            onChange={handleUploadChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={!selectedFolderId}
            onClick={() => setNewFolderOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#635BDB]" />
            New Subfolder
          </button>
          <button
            type="button"
            disabled={!selectedFolderId || !storageStatus?.configured || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </div>

      {/* Honest Storage Configuration Banner */}
      {storageStatus && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs',
            storageStatus.configured
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : 'border-amber-200 bg-amber-50/80 text-amber-900'
          )}
        >
          <div className="flex items-center gap-2">
            {storageStatus.configured ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <ServerOff className="h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span>
              <strong>{storageStatus.label}:</strong> {storageStatus.notice}
            </span>
          </div>
          <span className="text-[11px] font-medium opacity-80">
            Supported: PDF, DOC/DOCX, XLS/XLSX, JPG, PNG, WebP (max 25 MB)
          </span>
        </div>
      )}

      {!loadingClients && clients.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <EmptyState
            title="Create a client first"
            description="No Drive clients exist yet. Create a client on the Clients page to initialize folders and upload documents."
            action={
              <Link
                href="/admin/drive-management/clients"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Go to Clients
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left: Folder Tree */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Folder Hierarchy</span>
              {activeFolder && activeFolder.parentId && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingFolder(activeFolder);
                      setRenameFolderValue(activeFolder.name);
                    }}
                    title="Rename selected folder"
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMovingFolder(activeFolder);
                      setMoveFolderTargetId(
                        folders.find((f) => f.id !== activeFolder.id)?.id ?? ''
                      );
                    }}
                    title="Move selected folder"
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await archiveDriveFolderAction({
                        folderId: activeFolder.id,
                        archived: !activeFolder.isArchived,
                      });
                      if (!res.ok) {
                        pushToast({ title: res.error, variant: 'danger' });
                        return;
                      }
                      pushToast({
                        title: activeFolder.isArchived ? 'Folder restored' : 'Folder archived',
                        variant: 'default',
                      });
                      void loadFolderTree(selectedClientId);
                    }}
                    title={activeFolder.isArchived ? 'Restore folder' : 'Archive folder'}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-600"
                  >
                    {activeFolder.isArchived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" />
                    ) : (
                      <Archive className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingFolder(activeFolder)}
                    title="Delete empty folder"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <SearchInput
              value={folderSearch}
              onChange={setFolderSearch}
              placeholder="Search folders..."
              className="w-full"
            />

            {loadingFolders ? (
              <div className="space-y-2 py-2">
                <div className="h-6 animate-pulse rounded bg-slate-100" />
                <div className="h-6 animate-pulse rounded bg-slate-100" />
                <div className="h-6 animate-pulse rounded bg-slate-100" />
              </div>
            ) : folders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No folders visible.</p>
            ) : (
              <div className="max-h-[460px] space-y-0.5 overflow-y-auto pr-1">
                {folderSearch.trim()
                  ? renderTreeNodes('__search__', 0)
                  : renderTreeNodes(null, 0)}
              </div>
            )}

            {activeFolder && (
              <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500 space-y-1">
                <div>
                  Owner:{' '}
                  <strong className="text-slate-700">
                    {activeFolder.ownerName ?? 'System'}
                  </strong>
                </div>
                <div>Created {formatTimestamp(activeFolder.createdAt)}</div>
              </div>
            )}
          </aside>

          {/* Right: Breadcrumbs + Documents Listing */}
          <div className="lg:col-span-8 space-y-4">
            {/* Breadcrumbs */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
              {breadcrumbs.length === 0 ? (
                <span className="text-slate-400">Select a folder</span>
              ) : (
                breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(crumb.id)}
                      className={cn(
                        'rounded px-1.5 py-0.5 hover:bg-slate-100',
                        idx === breadcrumbs.length - 1
                          ? 'font-semibold text-[#5249C9]'
                          : 'text-slate-600'
                      )}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))
              )}
            </div>

            {/* Document Search & Filters */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
              <SearchInput
                value={docSearch}
                onChange={setDocSearch}
                placeholder="Search document name..."
                className="w-full sm:w-64"
              />
              <FilterDropdown
                label="Type"
                value={fileTypeFilter}
                onChange={(v) =>
                  setFileTypeFilter(v as 'all' | 'pdf' | 'word' | 'excel' | 'image')
                }
                options={[
                  { label: 'All Types', value: 'all' },
                  { label: 'PDF', value: 'pdf' },
                  { label: 'Word (DOC/DOCX)', value: 'word' },
                  { label: 'Excel (XLS/XLSX)', value: 'excel' },
                  { label: 'Images', value: 'image' },
                ]}
              />
              <FilterDropdown
                label="Uploaded"
                value={dateRangeFilter}
                onChange={(v) => setDateRangeFilter(v as 'all' | '7d' | '30d' | '90d')}
                options={[
                  { label: 'All Time', value: 'all' },
                  { label: 'Last 7 Days', value: '7d' },
                  { label: 'Last 30 Days', value: '30d' },
                  { label: 'Last 90 Days', value: '90d' },
                ]}
              />
            </div>

            {/* Document Table */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              {loadingDocs ? (
                <div className="p-6 space-y-2.5">
                  <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                  <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                </div>
              ) : documents.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    title="No documents in this folder"
                    description={
                      storageStatus?.configured
                        ? 'Upload PDF, Word, Excel, or image documents to store them privately inside this folder.'
                        : 'Configure DRIVE_PRIVATE_STORAGE_DIR on the server to enable private document uploads.'
                    }
                  />
                </div>
              ) : (
                <div className="table-scroll-region">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-4 py-3">Document</th>
                        <th className="px-3 py-3">Type / Size</th>
                        <th className="px-3 py-3">Uploader</th>
                        <th className="px-3 py-3">Uploaded</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {documents.map((doc) => (
                        <tr
                          key={doc.id}
                          className={cn(
                            'hover:bg-slate-50/70',
                            doc.isArchived && 'opacity-60'
                          )}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <DocIcon mimeType={doc.mimeType} />
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-slate-900 max-w-xs">
                                  {doc.name}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Owner: {doc.ownerName ?? '—'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {getDocumentCategoryLabel(doc.mimeType)}
                            </span>
                            <div className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                              {formatFileSize(doc.sizeBytes)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {doc.uploaderName ?? '—'}
                          </td>
                          <td className="px-3 py-3 text-[11px] text-slate-500">
                            {formatTimestamp(doc.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                title="Preview document"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={`${doc.accessUrl}?mode=download`}
                                title="Download document"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setMetadataDoc(doc)}
                                title="Metadata"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Info className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingDoc(doc);
                                  setRenameDocValue(doc.name);
                                }}
                                title="Rename"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMovingDoc(doc);
                                  setMoveDocTargetFolderId(
                                    folders.find((f) => f.id !== doc.folderId && !f.isArchived)
                                      ?.id ?? doc.folderId
                                  );
                                }}
                                title="Move document"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <FolderInput className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await archiveDriveDocumentAction({
                                    documentId: doc.id,
                                    archived: !doc.isArchived,
                                  });
                                  if (!res.ok) {
                                    pushToast({ title: res.error, variant: 'danger' });
                                    return;
                                  }
                                  pushToast({
                                    title: doc.isArchived
                                      ? 'Document restored'
                                      : 'Document archived',
                                    variant: 'default',
                                  });
                                  void loadFolderTree(selectedClientId);
                                  void loadDocuments();
                                }}
                                title={doc.isArchived ? 'Restore document' : 'Archive document'}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                {doc.isArchived ? (
                                  <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Archive className="h-3.5 w-3.5 text-amber-600" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingDoc(doc)}
                                title="Delete document"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-rose-500 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="Create Subfolder"
        subtitle={activeFolder ? `Inside ${activeFolder.path}` : undefined}
        maxWidth="420px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewFolderOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-folder-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              Create
            </button>
          </>
        }
      >
        <form id="new-folder-form" onSubmit={handleCreateSubfolder} className="space-y-3">
          <input
            type="text"
            required
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Subfolder name (e.g. FY 2026-27)"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={newFolderSensitive}
              onChange={(e) => setNewFolderSensitive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
            />
            <span>Mark as sensitive client folder (highlighted in audits)</span>
          </label>
        </form>
      </Modal>

      {/* Rename Folder Modal */}
      <Modal
        open={Boolean(renamingFolder)}
        onClose={() => setRenamingFolder(null)}
        title="Rename Folder"
        maxWidth="400px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenamingFolder(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-folder-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Rename
            </button>
          </>
        }
      >
        <form id="rename-folder-form" onSubmit={handleRenameFolder}>
          <input
            type="text"
            required
            value={renameFolderValue}
            onChange={(e) => setRenameFolderValue(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
        </form>
      </Modal>

      {/* Move Folder Modal */}
      <Modal
        open={Boolean(movingFolder)}
        onClose={() => setMovingFolder(null)}
        title={`Move "${movingFolder?.name}"`}
        maxWidth="440px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMovingFolder(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="move-folder-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Move Folder
            </button>
          </>
        }
      >
        <form id="move-folder-form" onSubmit={handleMoveFolder}>
          <select
            value={moveFolderTargetId}
            onChange={(e) => setMoveFolderTargetId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs"
          >
            {folders
              .filter(
                (f) =>
                  movingFolder &&
                  f.id !== movingFolder.id &&
                  !f.path.startsWith(`${movingFolder.path}/`) &&
                  !f.isArchived
              )
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
          </select>
        </form>
      </Modal>

      {/* Rename Document Modal */}
      <Modal
        open={Boolean(renamingDoc)}
        onClose={() => setRenamingDoc(null)}
        title="Rename Document"
        maxWidth="400px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenamingDoc(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-doc-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Save Name
            </button>
          </>
        }
      >
        <form id="rename-doc-form" onSubmit={handleRenameDoc}>
          <input
            type="text"
            required
            value={renameDocValue}
            onChange={(e) => setRenameDocValue(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
        </form>
      </Modal>

      {/* Move Document Modal */}
      <Modal
        open={Boolean(movingDoc)}
        onClose={() => setMovingDoc(null)}
        title={`Move "${movingDoc?.name}"`}
        maxWidth="440px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMovingDoc(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="move-doc-form"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Move Document
            </button>
          </>
        }
      >
        <form id="move-doc-form" onSubmit={handleMoveDoc}>
          <select
            value={moveDocTargetFolderId}
            onChange={(e) => setMoveDocTargetFolderId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs"
          >
            {folders
              .filter((f) => !f.isArchived && f.id !== movingDoc?.folderId)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
          </select>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.name ?? 'Document Preview'}
        subtitle={
          previewDoc
            ? `${getDocumentCategoryLabel(previewDoc.mimeType)} · ${formatFileSize(previewDoc.sizeBytes)}`
            : undefined
        }
        maxWidth="780px"
        footer={
          previewDoc && (
            <div className="flex w-full items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Streamed via permission-checked server endpoint
              </span>
              <a
                href={`${previewDoc.accessUrl}?mode=download`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          )
        }
      >
        {previewDoc && (
          previewDoc.storageProvider !== 'LOCAL_PRIVATE' ? (
            <EmptyState
              title="Binary preview unavailable"
              description="This record does not have a local private vault file attached."
            />
          ) : previewDoc.mimeType.startsWith('image/') ? (
            <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${previewDoc.accessUrl}?mode=preview`}
                alt={previewDoc.name}
                className="max-h-[65vh] rounded-lg object-contain"
              />
            </div>
          ) : previewDoc.mimeType === 'application/pdf' ? (
            <iframe
              src={`${previewDoc.accessUrl}?mode=preview`}
              title={previewDoc.name}
              className="h-[68vh] w-full rounded-xl border border-slate-200"
            />
          ) : (
            <EmptyState
              title={`Inline preview is not supported for ${getDocumentCategoryLabel(previewDoc.mimeType)} files`}
              description="Use the Download button below to inspect this file securely on your workstation."
            />
          )
        )}
      </Modal>

      {/* Metadata Drawer */}
      <Modal
        open={Boolean(metadataDoc)}
        onClose={() => setMetadataDoc(null)}
        title={metadataDoc?.name ?? 'Document Metadata'}
        variant="drawer"
        maxWidth="420px"
      >
        {metadataDoc && (
          <div className="space-y-3 text-xs">
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Client</span>
                <span className="font-medium text-slate-900">{metadataDoc.clientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Folder Path</span>
                <span className="font-mono text-[11px] text-slate-800">{metadataDoc.folderPath}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Format</span>
                <span className="font-medium text-slate-900">{metadataDoc.mimeType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Size</span>
                <span className="font-medium text-slate-900">
                  {formatFileSize(metadataDoc.sizeBytes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Owner</span>
                <span className="font-medium text-slate-900">
                  {metadataDoc.ownerName ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Uploaded By</span>
                <span className="font-medium text-slate-900">
                  {metadataDoc.uploaderName ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Storage Backend</span>
                <span className="font-mono text-[11px] text-slate-800">
                  {metadataDoc.storageProvider}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">{formatTimestamp(metadataDoc.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Updated</span>
                <span className="text-slate-700">{formatTimestamp(metadataDoc.updatedAt)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingFolder)}
        onClose={() => setDeletingFolder(null)}
        onConfirm={() => void handleDeleteFolder()}
        title={deletingFolder ? `Delete folder "${deletingFolder.name}"?` : 'Delete folder?'}
        description="Only empty subfolders can be deleted permanently."
        confirmLabel="Delete Folder"
        variant="danger"
      />

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => void handleDeleteDoc()}
        title={deletingDoc ? `Delete "${deletingDoc.name}"?` : 'Delete document?'}
        description="This permanently removes the document record and its private storage object."
        confirmLabel="Delete Forever"
        variant="danger"
      />
    </div>
  );
}
