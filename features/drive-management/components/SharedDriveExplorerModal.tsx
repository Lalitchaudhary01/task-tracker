'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  FileText,
  Folder,
  FolderCheck,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { formatTimestamp } from '@/lib/utils';
import { getGoogleSharedDriveDetailsAction } from '../actions';
import type { GoogleDriveBrowserNodeDTO, GoogleSharedDriveItemDTO } from '../types';
import { formatFileSize } from '../utils';

interface SharedDriveExplorerModalProps {
  drive: GoogleSharedDriveItemDTO | null;
  onClose: () => void;
  onMapNode: (node: GoogleDriveBrowserNodeDTO) => void;
}

export function SharedDriveExplorerModal({
  drive,
  onClose,
  onMapNode,
}: SharedDriveExplorerModalProps) {
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState('');
  const [mimeCategory, setMimeCategory] = useState<
    'ALL' | 'FOLDER' | 'DOCUMENT' | 'IMAGE' | 'SPREADSHEET'
  >('ALL');
  const [items, setItems] = useState<GoogleDriveBrowserNodeDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const driveId = drive?.googleDriveId;
  const currentParentId =
    breadcrumbs.length > 0
      ? breadcrumbs[breadcrumbs.length - 1]!.id
      : driveId ?? undefined;

  const loadFolderContents = useCallback(async () => {
    if (!driveId) return;
    setLoading(true);
    setError(null);
    const res = await getGoogleSharedDriveDetailsAction({
      driveId,
      parentId: currentParentId,
      search,
      mimeCategory,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      setItems([]);
      return;
    }
    setItems(res.data.items);
  }, [currentParentId, driveId, mimeCategory, search]);

  useEffect(() => {
    if (!driveId) return;
    const t = window.setTimeout(() => {
      void loadFolderContents();
    }, 0);
    return () => window.clearTimeout(t);
  }, [driveId, loadFolderContents]);

  return (
    <Modal
      open={Boolean(drive)}
      onClose={() => {
        setBreadcrumbs([]);
        setSearch('');
        onClose();
      }}
      maxWidth="820px"
      title={drive ? `Shared Drive Explorer · ${drive.name}` : 'Shared Drive Explorer'}
      subtitle={drive?.googleDriveId ? `Google Drive ID: ${drive.googleDriveId}` : ''}
      footer={
        <div className="flex w-full items-center justify-between">
          <span className="text-[11px] text-slate-500">
            Live Google Drive v3 API tree (`supportsAllDrives=true`)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Breadcrumbs + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setBreadcrumbs([])}
              className="font-semibold text-[#635BDB] hover:underline cursor-pointer"
            >
              {drive?.name ?? 'Drive Root'}
            </button>
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.id}>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                  className="font-medium text-slate-700 hover:text-[#635BDB] cursor-pointer"
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFolderContents()}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Search & File-type Filters */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search remote folders & files..."
            className="sm:col-span-2"
          />
          <FilterDropdown
            label="Resource Type"
            value={mimeCategory}
            onChange={(v) =>
              setMimeCategory(v as 'ALL' | 'FOLDER' | 'DOCUMENT' | 'IMAGE' | 'SPREADSHEET')
            }
            options={[
              { label: 'All Types', value: 'ALL' },
              { label: 'Folders Only', value: 'FOLDER' },
              { label: 'Files / Docs', value: 'DOCUMENT' },
              { label: 'Spreadsheets', value: 'SPREADSHEET' },
              { label: 'Images', value: 'IMAGE' },
            ]}
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="space-y-2 py-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No remote items found"
            description="No files or folders matched this Shared Drive path."
          />
        ) : (
          <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {items.map((node) => (
              <div
                key={node.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {node.isFolder ? (
                    <Folder className="h-4 w-4 shrink-0 text-amber-500" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-sky-500" />
                  )}
                  <div className="min-w-0">
                    {node.isFolder ? (
                      <button
                        type="button"
                        onClick={() =>
                          setBreadcrumbs((prev) => [...prev, { id: node.id, name: node.name }])
                        }
                        className="truncate font-semibold text-slate-900 hover:text-[#635BDB] cursor-pointer"
                      >
                        {node.name}
                      </button>
                    ) : (
                      <p className="truncate font-medium text-slate-900">{node.name}</p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      ID: <span className="font-mono">{node.id}</span>
                      {!node.isFolder && node.sizeBytes > 0
                        ? ` · ${formatFileSize(node.sizeBytes)}`
                        : ''}
                      {node.modifiedTime ? ` · Updated ${formatTimestamp(node.modifiedTime)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {node.mappedLocalFolderPath ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <FolderCheck className="h-3 w-3" />
                      Mapped: {node.mappedLocalFolderPath}
                    </span>
                  ) : node.mappedLocalDocumentId ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Mapped Document
                    </span>
                  ) : node.isFolder ? (
                    <button
                      type="button"
                      onClick={() => onMapNode(node)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-100 cursor-pointer"
                    >
                      <Link2 className="h-3 w-3" />
                      Map Folder
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
