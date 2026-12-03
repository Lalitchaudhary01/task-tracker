import { inflateRawSync } from 'node:zlib';

export type StructuredPreviewPayload =
  | {
      kind: 'DOCX';
      paragraphs: string[];
    }
  | {
      kind: 'XLSX';
      sheetName: string;
      rows: string[][];
    }
  | {
      kind: 'UNSUPPORTED';
      message: string;
    };

const MAX_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB cap against zip bombs
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_CEN_SIG = 0x02014b50;
const ZIP_LOC_SIG = 0x04034b50;

function extractZipEntries(
  zipBuffer: Buffer,
  wantedNames: Set<string>
): Map<string, Buffer> {
  const result = new Map<string, Buffer>();
  if (zipBuffer.length < 22) return result;

  // Locate End of Central Directory (scan backwards from end up to 64 KB comment)
  const searchStart = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= searchStart; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return result;

  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (centralDirOffset + centralDirSize > eocdOffset) return result;

  let cursor = centralDirOffset;
  while (cursor + 46 <= centralDirOffset + centralDirSize) {
    if (zipBuffer.readUInt32LE(cursor) !== ZIP_CEN_SIG) break;
    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileName = zipBuffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!wantedNames.has(fileName)) continue;
    if (uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== ZIP_LOC_SIG) continue;

    const locNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const locExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + locNameLen + locExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const slice = zipBuffer.subarray(dataStart, dataEnd);
    if (compressionMethod === 0) {
      result.set(fileName, slice);
    } else if (compressionMethod === 8) {
      const inflated = inflateRawSync(slice, { maxOutputLength: MAX_ENTRY_BYTES });
      result.set(fileName, inflated);
    }
  }

  return result;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'");
}

function extractDocxParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) ?? [];
  for (const pBlock of pMatches) {
    const tMatches = pBlock.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) ?? [];
    const text = tMatches
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join('')
      .trim();
    if (text) paragraphs.push(text);
    if (paragraphs.length >= 250) break;
  }
  return paragraphs;
}

function extractXlsxPreview(
  sharedStringsXml: string,
  sheetXml: string
): { sheetName: string; rows: string[][] } {
  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const siMatches = sharedStringsXml.match(/<si>[\s\S]*?<\/si>/g) ?? [];
    for (const si of siMatches) {
      const texts = si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? [];
      sharedStrings.push(
        texts.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ''))).join('')
      );
    }
  }

  const rows: string[][] = [];
  const rowMatches = sheetXml.match(/<row[\s>][\s\S]*?<\/row>/g) ?? [];
  for (const rowBlock of rowMatches.slice(0, 80)) {
    const cells: string[] = [];
    const cellMatches = rowBlock.match(/<c[\s>][\s\S]*?<\/c>/g) ?? [];
    for (const cell of cellMatches.slice(0, 20)) {
      const typeMatch = cell.match(/\st="([^"]+)"/);
      const cellType = typeMatch?.[1] ?? '';
      const valMatch = cell.match(/<v>([\s\S]*?)<\/v>/);
      const inlineMatch = cell.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);

      let value = '';
      if (inlineMatch?.[1] !== undefined) {
        value = decodeXmlEntities(inlineMatch[1]);
      } else if (valMatch?.[1] !== undefined) {
        const rawVal = valMatch[1];
        if (cellType === 's') {
          const idx = Number(rawVal);
          value = Number.isInteger(idx) ? (sharedStrings[idx] ?? rawVal) : rawVal;
        } else {
          value = decodeXmlEntities(rawVal);
        }
      }
      cells.push(value);
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return { sheetName: 'Sheet1', rows };
}

/**
 * Extracts a safe, script-free in-app preview for DOCX and XLSX files in memory.
 */
export function buildSafeOfficePreview(
  mimeType: string,
  fileBytes: Buffer
): StructuredPreviewPayload {
  try {
    if (
      mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const entries = extractZipEntries(fileBytes, new Set(['word/document.xml']));
      const docXml = entries.get('word/document.xml')?.toString('utf8');
      if (!docXml) {
        return { kind: 'UNSUPPORTED', message: 'DOCX structure could not be parsed cleanly.' };
      }
      const paragraphs = extractDocxParagraphs(docXml);
      return {
        kind: 'DOCX',
        paragraphs: paragraphs.length > 0 ? paragraphs : ['(Document contains no extractable text paragraphs)'],
      };
    }

    if (
      mimeType ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      const entries = extractZipEntries(
        fileBytes,
        new Set(['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml'])
      );
      const sheetXml = entries.get('xl/worksheets/sheet1.xml')?.toString('utf8');
      if (!sheetXml) {
        return { kind: 'UNSUPPORTED', message: 'Worksheet preview unavailable.' };
      }
      const sharedXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
      const parsed = extractXlsxPreview(sharedXml, sheetXml);
      return { kind: 'XLSX', ...parsed };
    }

    return {
      kind: 'UNSUPPORTED',
      message: 'In-browser preview is unavailable for this legacy binary format. Use secure download instead.',
    };
  } catch {
    return {
      kind: 'UNSUPPORTED',
      message: 'Unable to parse file for preview safely. Use Download when permitted.',
    };
  }
}
