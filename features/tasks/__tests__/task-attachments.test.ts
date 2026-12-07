import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContentDispositionHeader,
  extractAttachmentExtension,
  formatAttachmentSize,
  getTaskAttachmentContentUrl,
  inferAttachmentMimeType,
  isBlockedAttachmentExtension,
  isPreviewableAttachmentMime,
  MAX_TASK_ATTACHMENT_BYTES,
  TASK_ATTACHMENT_METADATA_SELECT,
} from '../lib/attachments';
import { parseAttachmentPayloadBytes } from '../lib/attachment-server';

test('Task attachment helpers infer MIME types and enforce safe inline previews', () => {
  assert.equal(extractAttachmentExtension('Cover Letter.PDF'), 'pdf');
  assert.equal(inferAttachmentMimeType('Cover Letter.pdf'), 'application/pdf');
  assert.equal(
    inferAttachmentMimeType('spec.docx', 'application/octet-stream'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  // Active web content types are never treated as safe inline previews
  assert.equal(inferAttachmentMimeType('note.html', 'text/html'), 'application/octet-stream');
  assert.equal(inferAttachmentMimeType('diagram.svg', 'image/svg+xml'), 'application/octet-stream');

  assert.equal(isPreviewableAttachmentMime('application/pdf', 'file.pdf'), true);
  assert.equal(isPreviewableAttachmentMime('image/png', 'shot.png'), true);
  assert.equal(isPreviewableAttachmentMime('text/csv', 'export.csv'), true);
  assert.equal(
    isPreviewableAttachmentMime(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'spec.docx'
    ),
    false
  );
  assert.equal(isBlockedAttachmentExtension('installer.exe'), true);
  assert.equal(isBlockedAttachmentExtension('resume.pdf'), false);
});

test('parseAttachmentPayloadBytes decodes binary uploads cleanly and enforces size and extension limits', () => {
  const samplePdfBytes = Buffer.from('%PDF-1.4\n%ArthoVistaTest\n', 'utf8');
  const parsed = parseAttachmentPayloadBytes({
    name: 'Cover Letter - Lalit Chaudhar.pdf',
    size: '46 KB',
    mimeType: 'application/pdf',
    dataBase64: samplePdfBytes.toString('base64'),
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.cleanName, 'Cover Letter - Lalit Chaudhar.pdf');
    assert.equal(parsed.resolvedMime, 'application/pdf');
    assert.equal(parsed.hasFile, true);
    assert.ok(parsed.fileData);
    assert.equal(
      Buffer.from(parsed.fileData).toString('utf8'),
      '%PDF-1.4\n%ArthoVistaTest\n'
    );
    assert.equal(parsed.resolvedSize, formatAttachmentSize(samplePdfBytes.byteLength));
  }

  const metadataOnly = parseAttachmentPayloadBytes({
    name: 'legacy.pdf',
    size: '46 KB',
  });
  assert.equal(metadataOnly.ok, true);
  if (metadataOnly.ok) {
    assert.equal(metadataOnly.hasFile, false);
    assert.equal(metadataOnly.fileData, null);
  }

  const blocked = parseAttachmentPayloadBytes({
    name: 'payload.bat',
    dataBase64: Buffer.from('echo hi').toString('base64'),
  });
  assert.equal(blocked.ok, false);

  const oversizedBuffer = Buffer.alloc(MAX_TASK_ATTACHMENT_BYTES + 16, 1);
  const tooBig = parseAttachmentPayloadBytes({
    name: 'huge.pdf',
    dataBase64: oversizedBuffer.toString('base64'),
  });
  assert.equal(tooBig.ok, false);
});

test('Workspace metadata select excludes binary fileData and generates clean URLs', () => {
  assert.equal('fileData' in TASK_ATTACHMENT_METADATA_SELECT, false);
  assert.equal(TASK_ATTACHMENT_METADATA_SELECT.hasFile, true);
  assert.equal(
    getTaskAttachmentContentUrl('task-1', 'att-2', 'preview'),
    '/api/tasks/task-1/attachments/att-2?mode=preview'
  );
  assert.equal(
    getTaskAttachmentContentUrl('task-1', 'att-2', 'download'),
    '/api/tasks/task-1/attachments/att-2?mode=download'
  );

  // Unicode filenames like en-dash must produce strict ByteString-safe HTTP headers
  const cd = buildContentDispositionHeader(
    'inline',
    'Cover Letter \u2013 Lalit Chaudhar.pdf'
  );
  const headers = new Headers({ 'Content-Disposition': cd });
  assert.ok(headers.get('Content-Disposition')?.includes('filename="Cover Letter _ Lalit Chaudhar.pdf"'));
  assert.ok(headers.get('Content-Disposition')?.includes("filename*=UTF-8''Cover%20Letter%20%E2%80%93%20Lalit%20Chaudhar.pdf"));
});
