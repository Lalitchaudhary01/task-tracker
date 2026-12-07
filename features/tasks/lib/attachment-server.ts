import {
  formatAttachmentSize,
  inferAttachmentMimeType,
  isBlockedAttachmentExtension,
  MAX_TASK_ATTACHMENT_BYTES,
} from './attachments';

export function parseAttachmentPayloadBytes(input: {
  name: string;
  size?: string;
  mimeType?: string | null;
  dataBase64?: string | null;
}):
  | {
      ok: true;
      cleanName: string;
      resolvedSize: string;
      resolvedMime: string;
      fileData: Uint8Array<ArrayBuffer> | null;
      hasFile: boolean;
    }
  | { ok: false; error: string } {
  const cleanName = input.name.trim().replace(/[/\\]/g, '_');
  if (!cleanName || cleanName.length > 260) {
    return { ok: false, error: 'Invalid attachment file name.' };
  }
  if (isBlockedAttachmentExtension(cleanName)) {
    return {
      ok: false,
      error: `Blocked file type for security reasons: "${cleanName}".`,
    };
  }

  const resolvedMime = inferAttachmentMimeType(cleanName, input.mimeType);
  const rawBase64 = input.dataBase64?.trim();
  if (!rawBase64) {
    return {
      ok: true,
      cleanName,
      resolvedSize: input.size?.trim() || '—',
      resolvedMime,
      fileData: null,
      hasFile: false,
    };
  }

  const stripped = rawBase64.includes(',')
    ? rawBase64.slice(rawBase64.indexOf(',') + 1)
    : rawBase64;
  const decoded = Buffer.from(stripped, 'base64');
  if (!decoded || decoded.byteLength === 0) {
    return {
      ok: false,
      error: `Uploaded file "${cleanName}" appears empty or invalid.`,
    };
  }
  if (decoded.byteLength > MAX_TASK_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File "${cleanName}" exceeds the 10 MB per-attachment limit.`,
    };
  }

  return {
    ok: true,
    cleanName,
    resolvedSize: formatAttachmentSize(decoded.byteLength),
    resolvedMime,
    fileData: new Uint8Array(decoded),
    hasFile: true,
  };
}
