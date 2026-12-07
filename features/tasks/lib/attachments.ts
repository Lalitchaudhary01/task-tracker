export const MAX_TASK_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per task file

export const SAFE_INLINE_PREVIEW_MIMES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
]);

const EXT_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  txt: 'text/plain',
  md: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
};

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'sh',
  'msi',
  'dll',
  'scr',
  'js',
  'mjs',
  'cjs',
  'vbs',
  'ps1',
]);

export function extractAttachmentExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

export function isBlockedAttachmentExtension(fileName: string): boolean {
  const ext = extractAttachmentExtension(fileName);
  return BLOCKED_EXTENSIONS.has(ext);
}

export function inferAttachmentMimeType(
  fileName: string,
  declaredMime?: string | null
): string {
  const ext = extractAttachmentExtension(fileName);
  const byExt = EXT_MIME_MAP[ext];
  const normalizedDeclared = declaredMime?.trim().toLowerCase() ?? '';
  if (
    normalizedDeclared &&
    normalizedDeclared !== 'application/octet-stream' &&
    normalizedDeclared !== 'text/html' &&
    normalizedDeclared !== 'image/svg+xml'
  ) {
    return normalizedDeclared;
  }
  return byExt ?? 'application/octet-stream';
}

export function isPreviewableAttachmentMime(
  mimeType?: string | null,
  fileName?: string
): boolean {
  const resolved = inferAttachmentMimeType(fileName ?? '', mimeType);
  return SAFE_INLINE_PREVIEW_MIMES.has(resolved);
}

export function formatAttachmentSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return '1 KB';
  if (sizeBytes > 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

export function getTaskAttachmentContentUrl(
  taskId: string,
  attachmentId: string,
  mode: 'preview' | 'download'
): string {
  return `/api/tasks/${encodeURIComponent(taskId)}/attachments/${encodeURIComponent(attachmentId)}?mode=${mode}`;
}

export function buildContentDispositionHeader(
  disposition: 'inline' | 'attachment',
  fileName: string
): string {
  const asciiFallback = fileName
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\r\n\\;]/g, '_')
    .trim();
  const encodedUtf8 = encodeURIComponent(fileName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${asciiFallback || 'attachment'}"; filename*=UTF-8''${encodedUtf8}`;
}

export const TASK_ATTACHMENT_METADATA_SELECT = {
  id: true,
  name: true,
  size: true,
  type: true,
  mimeType: true,
  hasFile: true,
  uploadedAt: true,
} as const;
