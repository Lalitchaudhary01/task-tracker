'use client';

import { useCallback, useMemo, useState } from 'react';
import type { DriveFolderDTO } from '../types';
import { buildFolderBreadcrumbs } from '../utils';

/**
 * Manages client folder tree selection, expansion state, search filtering, and breadcrumb resolution.
 */
export function useFolderTree(folders: DriveFolderDTO[]) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [folderSearch, setFolderSearch] = useState('');

  const toggleExpand = useCallback((folderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }, []);

  const expandIds = useCallback((ids: string[]) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  }, []);

  const breadcrumbs = useMemo(
    () => buildFolderBreadcrumbs(folders, selectedFolderId),
    [folders, selectedFolderId]
  );

  const visibleFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        f.serviceName.toLowerCase().includes(q)
    );
  }, [folders, folderSearch]);

  return {
    selectedFolderId,
    setSelectedFolderId,
    expandedIds,
    toggleExpand,
    expandIds,
    folderSearch,
    setFolderSearch,
    breadcrumbs,
    visibleFolders,
  };
}
