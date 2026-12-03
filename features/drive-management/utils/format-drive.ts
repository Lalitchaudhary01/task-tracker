import type { DriveFolderDTO } from '../types';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function extractFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function getDocumentCategoryLabel(mimeType: string): 'PDF' | 'Word' | 'Excel' | 'Image' | 'File' {
  if (mimeType === 'application/pdf') return 'PDF';
  if (
    mimeType === 'application/msword' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'Word';
  }
  if (
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'Excel';
  }
  if (mimeType.startsWith('image/')) return 'Image';
  return 'File';
}

export function buildFolderBreadcrumbs(
  folders: DriveFolderDTO[],
  activeFolderId: string | null
): DriveFolderDTO[] {
  if (!activeFolderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: DriveFolderDTO[] = [];
  const seen = new Set<string>();
  let curr = byId.get(activeFolderId) ?? null;

  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) ?? null : null;
  }

  return chain;
}

export function computeUpdatedFolderPath(parentPath: string, folderName: string): string {
  const cleanParent = parentPath.replace(/\/+$/, '');
  return `${cleanParent}/${folderName}`;
}
