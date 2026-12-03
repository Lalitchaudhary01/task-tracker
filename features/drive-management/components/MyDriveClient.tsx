'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Lock,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { cn, formatTimestamp } from '@/lib/utils';
import { useWorkspace } from '@/features/providers';
import {
  deleteDriveDocumentAction,
  renameDriveDocumentAction,
  uploadDriveDocumentAction,
} from '../actions/documents.actions';
import { getMyDriveWorkspaceAction } from '../actions/my-drive.actions';
import type {
  DriveDocumentDTO,
  MyDriveFolderNodeDTO,
  MyDriveWorkspaceDataDTO,
} from '../types';
import {
  buildFolderBreadcrumbs,
  formatFileSize,
  getDocumentCategoryLabel,
} from '../utils';
import { CapabilityBadges, PermissionSourceBadge } from './PermissionBadges';

export function MyDriveClient() {
  const { pushToast } = useWorkspace();
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [data, setData] = useState<MyDriveWorkspaceDataDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<DriveDocumentDTO | null>(null);
  const [renamingDoc, setRenamingDoc] = useState<DriveDocumentDTO | null>(null);
  const [renameDocValue, setRenameDocValue] = useState('');
  const [deletingDoc, setDeletingDoc] = useState<DriveDocumentDTO | null>(null);

  const loadWorkspace = useCallback(
    async (params?: { clientId?: string; folderId?: string; searchQuery?: string }) => {
      const res = await getMyDriveWorkspaceAction({
        ...(params?.clientId ? { clientId: params.clientId } : {}),
        ...(params?.folderId ? { folderId: params.folderId } : {}),
        search: params?.searchQuery ?? '',
      });
      setLoading(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setData(res.data);

      const nextClient =
        params?.clientId && res.data.clients.some((c) => c.id === params.clientId)
          ? params.clientId
          : res.data.clients[0]?.id ?? '';
      setSelectedClientId(nextClient);

      if (params?.folderId && res.data.folders.some((f) => f.id === params.folderId)) {
        setSelectedFolderId(params.folderId);
      } else {
        const firstForClient =
          res.data.folders.find((f) => f.clientId === nextClient)?.id ?? '';
        setSelectedFolderId(firstForClient);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  const authorizedClientFolders = useMemo(() => {
    if (!data) return [];
    return data.folders.filter((f) => !selectedClientId || f.clientId === selectedClientId);
  }, [data, selectedClientId]);

  const activeFolder: MyDriveFolderNodeDTO | null = useMemo(
    () => authorizedClientFolders.find((f) => f.id === selectedFolderId) ?? null,
    [authorizedClientFolders, selectedFolderId]
  );

  const breadcrumbs = useMemo(
    () => buildFolderBreadcrumbs(authorizedClientFolders, selectedFolderId || null),
    [authorizedClientFolders, selectedFolderId]
  );

  const visibleDocuments = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.documents.filter((d) => {
      if (selectedFolderId && d.folderId !== selectedFolderId) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, selectedFolderId, search]);

  const handleSelectFolder = async (folder: MyDriveFolderNodeDTO) => {
    setSelectedFolderId(folder.id);
    await loadWorkspace({
      clientId: folder.clientId,
      folderId: folder.id,
      searchQuery: search,
    });
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeFolder) return;

    const fd = new FormData();
    fd.append('clientId', activeFolder.clientId);
    fd.append('folderId', activeFolder.id);
    fd.append('file', file);

    setUploading(true);
    const res = await uploadDriveDocumentAction(fd);
    setUploading(false);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: `Uploaded "${res.data.document.name}"`, variant: 'success' });
    void loadWorkspace({ clientId: activeFolder.clientId, folderId: activeFolder.id });
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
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
    if (activeFolder) {
      void loadWorkspace({ clientId: activeFolder.clientId, folderId: activeFolder.id });
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!deletingDoc) return;
    const res = await deleteDriveDocumentAction({ documentId: deletingDoc.id });
    setDeletingDoc(null);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Document deleted', variant: 'default' });
    if (activeFolder) {
      void loadWorkspace({ clientId: activeFolder.clientId, folderId: activeFolder.id });
    }
  };

  const eff = activeFolder?.effectivePermission;
  const isReadOnly =
    eff &&
    eff.canView &&
    !eff.canUpload &&
    !eff.canEdit &&
    !eff.canDelete &&
    !eff.canShare;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="My Drive"
        subtitle="Client folders and documents explicitly assigned to your account."
        badge={
          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]">
            <HardDrive className="h-3 w-3" />
            Default-Deny Scoped
          </span>
        }
        actions={
          <Link
            href="/dashboard/my-drive/requests"
            className="inline-flex h-9 items-center rounded-[10px] border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
          >
            Request Folder Access
          </Link>
        }
      />

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 space-y-3">
          <div className="h-8 w-64 animate-pulse rounded bg-slate-100" />
          <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : !data || data.clients.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <EmptyState
            title="No client folders assigned yet"
            description="Only folders explicitly granted to you by an administrator appear here. Contact your manager or administrator if you require access to a client folder."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left: Assigned Clients + Folders */}
          <aside className="lg:col-span-4 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Assigned Clients ({data.clients.length})
              </label>
              <select
                value={selectedClientId}
                onChange={(e) => {
                  const nextCid = e.target.value;
                  setSelectedClientId(nextCid);
                  const firstFolder =
                    data.folders.find((f) => f.clientId === nextCid)?.id ?? '';
                  setSelectedFolderId(firstFolder);
                  if (firstFolder) {
                    void loadWorkspace({ clientId: nextCid, folderId: firstFolder });
                  }
                }}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
              >
                {data.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code}) · {c.folderCount} folders
                  </option>
                ))}
              </select>
            </div>

            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search assigned folders & files..."
              className="w-full"
            />

            <div className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
              {authorizedClientFolders.map((folder) => {
                const selected = folder.id === selectedFolderId;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => void handleSelectFolder(folder)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                      selected
                        ? 'bg-indigo-50 text-[#5249C9] font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {selected ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#635BDB]" />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate font-mono text-[11px]">{folder.path}</span>
                      {folder.isSensitive && <Lock className="h-3 w-3 shrink-0 text-rose-500" />}
                    </span>
                    <span className="text-[10px] tabular-nums text-slate-400 shrink-0">
                      {folder.documentCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right: Active Folder Permissions, Breadcrumbs & Documents */}
          <div className="lg:col-span-8 space-y-4">
            {/* Breadcrumbs */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
              {breadcrumbs.length === 0 ? (
                <span className="text-slate-600 font-mono text-[11px]">
                  {activeFolder?.path ?? 'Select an authorized folder'}
                </span>
              ) : (
                breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                    <button
                      type="button"
                      onClick={() =>
                        void handleSelectFolder(crumb as MyDriveFolderNodeDTO)
                      }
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

            {/* Effective Permissions & Expiry Banner */}
            {activeFolder && eff && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">Effective Access:</span>
                    <PermissionSourceBadge source={eff.source} />
                    {isReadOnly && (
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        Read-only
                      </span>
                    )}
                    {eff.expiresAt && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        <Clock className="h-3 w-3" />
                        Expires {formatTimestamp(eff.expiresAt)}
                      </span>
                    )}
                  </div>
                  <CapabilityBadges capabilities={eff} />
                </div>

                {eff.canUpload && (
                  <div>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                      onChange={handleUploadFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploading ? 'Uploading...' : 'Upload Document'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Documents Table */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              {visibleDocuments.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    title="No documents in this folder"
                    description="No documents are currently visible in this authorized folder."
                  />
                </div>
              ) : (
                <div className="table-scroll-region">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-4 py-3">Document</th>
                        <th className="px-3 py-3">Type / Size</th>
                        <th className="px-3 py-3">Uploaded</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleDocuments.map((doc) => (
                        <tr key={doc.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 font-semibold text-slate-900">
                              <FileText className="h-4 w-4 text-[#635BDB]" />
                              <span className="truncate max-w-xs">{doc.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {getDocumentCategoryLabel(doc.mimeType)}
                            </span>
                            <span className="ml-2 text-[11px] text-slate-500">
                              {formatFileSize(doc.sizeBytes)}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-[11px] text-slate-500">
                            {formatTimestamp(doc.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {eff?.canView && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc(doc)}
                                  title="Preview"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {eff?.canDownload && (
                                <a
                                  href={`${doc.accessUrl}?mode=download`}
                                  title="Download"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {eff?.canEdit && (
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
                              )}
                              {eff?.canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingDoc(doc)}
                                  title="Delete"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-rose-500 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.name ?? 'Document Preview'}
        maxWidth="760px"
      >
        {previewDoc && (
          previewDoc.storageProvider !== 'LOCAL_PRIVATE' ? (
            <EmptyState
              title="Binary preview unavailable"
              description="No local private file is attached to this metadata record."
            />
          ) : previewDoc.mimeType.startsWith('image/') ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`${previewDoc.accessUrl}?mode=preview`}
              alt={previewDoc.name}
              className="mx-auto max-h-[65vh] rounded-lg object-contain"
            />
          ) : previewDoc.mimeType === 'application/pdf' ? (
            <iframe
              src={`${previewDoc.accessUrl}?mode=preview`}
              title={previewDoc.name}
              className="h-[68vh] w-full rounded-xl border border-slate-200"
            />
          ) : (
            <EmptyState
              title="Inline preview unsupported for this file type"
              description={
                eff?.canDownload
                  ? 'Use the Download action to open this file.'
                  : 'Your current permission does not include Download.'
              }
            />
          )
        )}
      </Modal>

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
              form="mydrive-rename-doc"
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Save
            </button>
          </>
        }
      >
        <form id="mydrive-rename-doc" onSubmit={handleRenameSubmit}>
          <input
            type="text"
            required
            value={renameDocValue}
            onChange={(e) => setRenameDocValue(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => void handleConfirmDeleteDoc()}
        title={deletingDoc ? `Delete "${deletingDoc.name}"?` : 'Delete document?'}
        description="This permanently removes the document."
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
