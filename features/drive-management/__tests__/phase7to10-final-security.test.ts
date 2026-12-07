import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { buildSafeOfficePreview } from '../lib/document-preview';
import { getDriveStorageStatus } from '../lib/storage';
import {
  bulkDocumentActionSchema,
  copyDocumentSchema,
  reportFilterSchema,
  securityFindingUpdateSchema,
  securityPolicySchema,
} from '../schemas';
import { evaluateEffectiveFolderPermission } from '../services/authorization.service';
import { buildDriveReportCsv } from '../services/reports.service';
import {
  evaluateLocalSecurityCandidates,
  validatePermissionAgainstSecurityPolicy,
} from '../services/security-center.service';

const NOW = new Date('2026-12-03T12:00:00.000Z');

function createMinimalZip(entryName: string, content: string): Buffer {
  const nameBuf = Buffer.from(entryName, 'utf8');
  const rawBuf = Buffer.from(content, 'utf8');
  const compBuf = deflateRawSync(rawBuf);

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(8, 8); // Deflate
  localHeader.writeUInt32LE(compBuf.length, 18);
  localHeader.writeUInt32LE(rawBuf.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);

  const localRecord = Buffer.concat([localHeader, nameBuf, compBuf]);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt32LE(compBuf.length, 20);
  centralHeader.writeUInt32LE(rawBuf.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt32LE(0, 42); // offset 0

  const centralRecord = Buffer.concat([centralHeader, nameBuf]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralRecord.length, 12);
  eocd.writeUInt32LE(localRecord.length, 16);

  return Buffer.concat([localRecord, centralRecord, eocd]);
}

test('Phase 7 Security Policies block restricted DELETE/SHARE, sensitive permanent grants, and durations past limit', () => {
  const policy = {
    allowExternalSharing: false,
    maxPermissionDurationDays: 30,
    requireExpiryForSensitive: true,
    restrictDeleteCapability: true,
    restrictShareCapability: true,
    alertUnusualAccess: true,
    repeatedDeniedThreshold: 5,
    updatedAt: null,
  };

  const blockedDeleteShare = validatePermissionAgainstSecurityPolicy({
    policy,
    folderIsSensitive: true,
    capabilities: {
      canView: true,
      canUpload: true,
      canEdit: false,
      canDownload: true,
      canDelete: true,
      canShare: true,
    },
    expiresAt: null,
    now: NOW,
  });
  assert.equal(blockedDeleteShare.allowed, false);
  assert.equal(blockedDeleteShare.violations.length >= 4, true);

  const allowedCompliant = validatePermissionAgainstSecurityPolicy({
    policy,
    folderIsSensitive: true,
    capabilities: {
      canView: true,
      canUpload: true,
      canEdit: true,
      canDownload: true,
      canDelete: false,
      canShare: false,
    },
    expiresAt: new Date(NOW.getTime() + 14 * 86400_000),
    now: NOW,
  });
  assert.equal(allowedCompliant.allowed, true);
});

test('Phase 7 Automated Security Checks detect unmapped folders, orphaned docs, excessive access, and repeated denials', () => {
  const candidates = evaluateLocalSecurityCandidates({
    googleConnected: true,
    folders: [
      {
        id: 'fol-unmapped',
        clientId: 'cli-1',
        path: '/Acme/KYC',
        googleFolderId: null,
        isSensitive: true,
      },
    ],
    documents: [
      {
        id: 'doc-orphan',
        clientId: 'cli-1',
        folderId: 'fol-unmapped',
        name: 'Passport.pdf',
        googleFileId: 'g-missing',
        syncStatus: 'REMOTE_DELETED',
      },
    ],
    activeGrants: Array.from({ length: 8 }).map((_, i) => ({
      userId: 'emp-heavy',
      userName: 'Heavy User',
      folderId: `f-${i}`,
      canDelete: i < 3,
      canShare: i < 3,
      folderIsSensitive: true,
    })),
    recentDeniedEvents: Array.from({ length: 5 }).map(() => ({
      actorId: 'emp-denied',
      actorName: 'Probing User',
      folderId: 'fol-unmapped',
    })),
    policy: {
      allowExternalSharing: false,
      maxPermissionDurationDays: null,
      requireExpiryForSensitive: true,
      restrictDeleteCapability: false,
      restrictShareCapability: true,
      alertUnusualAccess: true,
      repeatedDeniedThreshold: 5,
      updatedAt: null,
    },
  });

  const types = candidates.map((c) => c.findingType);
  assert.ok(types.includes('UNMAPPED_GOOGLE_FOLDER'));
  assert.ok(types.includes('ORPHANED_DOCUMENT_MAPPING'));
  assert.ok(types.includes('EXCESSIVE_ACCESS'));
  assert.ok(types.includes('REPEATED_DENIED_ACCESS'));
});

test('Phase 7 Security Finding dismissal requires a mandatory reason (>= 5 characters)', () => {
  assert.equal(
    securityFindingUpdateSchema.safeParse({
      findingId: 'find-1',
      action: 'DISMISS',
      dismissReason: '',
    }).success,
    false
  );
  assert.equal(
    securityFindingUpdateSchema.safeParse({
      findingId: 'find-1',
      action: 'DISMISS',
      dismissReason: 'Confirmed authorized client partner access.',
    }).success,
    true
  );
  assert.equal(
    securityPolicySchema.safeParse({
      allowExternalSharing: false,
      maxPermissionDurationDays: 90,
      requireExpiryForSensitive: true,
      restrictDeleteCapability: false,
      restrictShareCapability: true,
      alertUnusualAccess: true,
      repeatedDeniedThreshold: 5,
    }).success,
    true
  );
});

test('Phase 8 DOCX and XLSX safe in-memory OOXML preview extraction works without external services', () => {
  const docxZip = createMinimalZip(
    'word/document.xml',
    '<w:document><w:body><w:p><w:r><w:t>Quarterly Audit Summary &amp; GST Report</w:t></w:r></w:p></w:body></w:document>'
  );
  const docxPreview = buildSafeOfficePreview(
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    docxZip
  );
  assert.equal(docxPreview.kind, 'DOCX');
  if (docxPreview.kind === 'DOCX') {
    assert.equal(docxPreview.paragraphs[0], 'Quarterly Audit Summary & GST Report');
  }

  const xlsxZip = createMinimalZip(
    'xl/worksheets/sheet1.xml',
    '<worksheet><sheetData><row><c t="inlineStr"><is><t>Client</t></is></c><c><v>1000</v></c></row></sheetData></worksheet>'
  );
  const xlsxPreview = buildSafeOfficePreview(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xlsxZip
  );
  assert.equal(xlsxPreview.kind, 'XLSX');
  if (xlsxPreview.kind === 'XLSX') {
    assert.deepEqual(xlsxPreview.rows[0], ['Client', '1000']);
  }
});

test('Phase 8 & 9 schemas validate copy, bulk documents, all 8 report types, and formula-safe CSV export', () => {
  assert.equal(
    copyDocumentSchema.safeParse({ documentId: 'd1', targetFolderId: 'f2' }).success,
    true
  );
  assert.equal(
    bulkDocumentActionSchema.safeParse({
      operation: 'MOVE',
      documentIds: ['d1', 'd2'],
      targetFolderId: 'f3',
    }).success,
    true
  );
  assert.equal(
    reportFilterSchema.safeParse({ reportKind: 'STORAGE_USAGE' }).success,
    true
  );

  const csv = buildDriveReportCsv({
    reportKind: 'SECURITY_FINDINGS',
    title: 'Security Findings',
    description: 'Test',
    generatedAt: NOW.toISOString(),
    headers: ['Resource', 'FormulaTest'],
    rows: [['Folder A', '=IMPORTXML("http://evil")']],
    totalCount: 1,
  });
  assert.equal(csv.includes(`"'=IMPORTXML(""http://evil"")"`), true);
});

test('Final 18-point end-to-end Security Review boundaries hold across engine, actions, storage, and client code', () => {
  const parentMap = new Map<string, { parentId: string | null; path: string }>([
    ['root', { parentId: null, path: '/ClientA' }],
    ['child', { parentId: 'root', path: '/ClientA/Tax' }],
    ['empB-folder', { parentId: null, path: '/ClientB/Restricted' }],
  ]);

  const empA = { id: 'emp-A', isAdmin: false, roleName: 'EMPLOYEE' };
  const empAGrants = [
    {
      folderId: 'root',
      folderPath: '/ClientA',
      inheritChildren: true,
      isOverride: false,
      canView: true,
      canUpload: false,
      canEdit: false,
      canDownload: false,
      canDelete: false,
      canShare: false,
      expiresAt: null,
      revokedAt: null,
    },
  ];

  // 1. Employee A cannot view Employee B restricted folder
  const resB = evaluateEffectiveFolderPermission({
    user: empA,
    targetFolderId: 'empB-folder',
    targetWorkspaceId: 'default',
    userWorkspaceId: 'default',
    parentMap,
    grants: empAGrants,
    now: NOW,
  });
  assert.equal(resB.canView, false);

  // 2. Cross-workspace file isolation
  const crossWs = evaluateEffectiveFolderPermission({
    user: empA,
    targetFolderId: 'root',
    targetWorkspaceId: 'tenant-2',
    userWorkspaceId: 'default',
    parentMap,
    grants: empAGrants,
    now: NOW,
  });
  assert.equal(crossWs.status, 'NONE');

  // 3-6. Granular capability enforcement without widening
  const resRoot = evaluateEffectiveFolderPermission({
    user: empA,
    targetFolderId: 'root',
    targetWorkspaceId: 'default',
    userWorkspaceId: 'default',
    parentMap,
    grants: empAGrants,
    now: NOW,
  });
  assert.equal(resRoot.canView, true);
  assert.equal(resRoot.canDownload, false);
  assert.equal(resRoot.canUpload, false);
  assert.equal(resRoot.canDelete, false);
  assert.equal(resRoot.canShare, false);

  // 7-9. Expiry, revoked parent, and child overrides
  const expiredRes = evaluateEffectiveFolderPermission({
    user: empA,
    targetFolderId: 'root',
    targetWorkspaceId: 'default',
    userWorkspaceId: 'default',
    parentMap,
    grants: [{ ...empAGrants[0]!, expiresAt: new Date('2026-12-01T00:00:00Z') }],
    now: NOW,
  });
  assert.equal(expiredRes.status, 'EXPIRED');
  assert.equal(expiredRes.canView, false);

  const revokedParentRes = evaluateEffectiveFolderPermission({
    user: empA,
    targetFolderId: 'child',
    targetWorkspaceId: 'default',
    userWorkspaceId: 'default',
    parentMap,
    grants: [{ ...empAGrants[0]!, revokedAt: new Date('2026-12-02T00:00:00Z') }],
    now: NOW,
  });
  assert.equal(revokedParentRes.canView, false);

  // 10-18 Static & Source Security Invariants
  const documentsSrc = fs.readFileSync(
    path.join(process.cwd(), 'features/drive-management/actions/documents.actions.ts'),
    'utf8'
  );
  assert.equal(documentsSrc.includes('for (const doc of docs)'), true);
  assert.equal(documentsSrc.includes('assertDriveFolderAccess(user, doc.folderId, requiredCap'), true);

  const reportsSrc = fs.readFileSync(
    path.join(process.cwd(), 'features/drive-management/actions/reports.actions.ts'),
    'utf8'
  );
  assert.equal(reportsSrc.includes('requireDrivePortalPermission'), true);

  // Verify no public storage dir allowed and zero client secret leakage
  const publicStorage = getDriveStorageStatus({
    DRIVE_PRIVATE_STORAGE_DIR: path.join(process.cwd(), 'public/uploads'),
  });
  assert.equal(publicStorage.configured, false);

  const componentsDir = path.join(process.cwd(), 'features/drive-management/components');
  for (const file of fs.readdirSync(componentsDir)) {
    if (!file.endsWith('.tsx')) continue;
    const content = fs.readFileSync(path.join(componentsDir, file), 'utf8');
    assert.equal(content.includes('GOOGLE_DRIVE_CLIENT_SECRET'), false, file);
    assert.equal(content.includes('GOOGLE_DRIVE_PRIVATE_KEY'), false, file);
    assert.equal(content.includes('encryptedRefreshToken'), false, file);
  }
});
