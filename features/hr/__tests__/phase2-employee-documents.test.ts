import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  readPrivateDriveObject,
  validateUploadFileMetadata,
  writePrivateDriveObject,
} from '../../drive-management/lib/storage';
import { MAX_DOCUMENT_SIZE_BYTES } from '../../drive-management/constants';
import {
  DEFAULT_ADMIN_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  SYSTEM_ROLE_SPECS,
} from '../../../lib/permissions-catalog';
import { hasPermission, type AuthUser } from '../../../lib/rbac';
import {
  canUserReadEmployeeDocument,
  canUserUploadSelfDocument,
  resolveHrAuthorizationForUser,
} from '../lib/authorization';
import {
  archiveEmployeeDocumentSchema,
  employeeDocumentsQuerySchema,
  updateEmployeeDocumentMetaSchema,
  uploadEmployeeDocumentMetaSchema,
  verifyEmployeeDocumentSchema,
} from '../schemas/hr.schemas';
import {
  buildEmployeeDocumentWhere,
  computeDocumentExpiryState,
  getHrPrivateStorageStatus,
  parseRequiredDocumentCategories,
  verifyStoredChecksum,
} from '../services/employee-document.service';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'emp-1',
    workspaceId: 'default',
    name: 'Employee One',
    email: 'emp1@arthovista.com',
    loginRole: 'IT',
    roleTitle: 'Software Engineer',
    roleId: 'role-emp',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-it',
    departmentName: 'IT',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-EMP-010',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'EO',
    location: 'Remote',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: ['projects.view', 'tasks.view', 'tasks.update_status'],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

test('Upload validation rejects invalid extensions, empty files, oversized files, and public storage paths', () => {
  assert.equal(
    validateUploadFileMetadata({
      fileName: '../../etc/passwd.exe',
      declaredMimeType: 'application/x-msdownload',
      sizeBytes: 1024,
    }).ok,
    false
  );
  assert.equal(
    validateUploadFileMetadata({
      fileName: 'offer.pdf',
      declaredMimeType: 'application/pdf',
      sizeBytes: 0,
    }).ok,
    false
  );
  assert.equal(
    validateUploadFileMetadata({
      fileName: 'huge.pdf',
      declaredMimeType: 'application/pdf',
      sizeBytes: MAX_DOCUMENT_SIZE_BYTES + 1,
    }).ok,
    false
  );
  assert.equal(
    validateUploadFileMetadata({
      fileName: '../Offer_Letter_2026.pdf',
      declaredMimeType: 'application/pdf',
      sizeBytes: 4096,
    }).ok,
    true
  );

  // Public web root rejected for private HR document storage
  assert.equal(
    getHrPrivateStorageStatus({
      DRIVE_PRIVATE_STORAGE_DIR: path.join(ROOT, 'public', 'uploads'),
    }).configured,
    false
  );
  assert.equal(
    getHrPrivateStorageStatus({}).configured,
    false
  );
});

test('Private storage writes opaque UUID objects outside public/ and verifies SHA-256 checksums', async () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-vault-test-'));
  try {
    const status = getHrPrivateStorageStatus({
      DRIVE_PRIVATE_STORAGE_DIR: tmpVault,
    });
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'LOCAL_PRIVATE');

    const payload = Buffer.from('CONFIDENTIAL_OFFER_LETTER_BYTES_v1', 'utf8');
    const written = await writePrivateDriveObject({
      workspaceId: 'default',
      clientId: 'hr_emp_emp1',
      buffer: new Uint8Array(payload),
      env: { DRIVE_PRIVATE_STORAGE_DIR: tmpVault },
    });

    assert.equal(written.provider, 'LOCAL_PRIVATE');
    assert.equal(written.storageKey.endsWith('.bin'), true);
    assert.equal(written.storageKey.includes('OFFER_LETTER'), false);
    assert.equal(verifyStoredChecksum(new Uint8Array(payload), written.checksumSha256), true);

    const readBack = await readPrivateDriveObject(written.storageKey, {
      DRIVE_PRIVATE_STORAGE_DIR: tmpVault,
    });
    assert.equal(readBack.toString('utf8'), payload.toString('utf8'));
    assert.equal(verifyStoredChecksum(new Uint8Array(readBack), written.checksumSha256), true);

    // Tampered file bytes fail checksum verification
    const tampered = Buffer.from('TAMPERED_BYTES', 'utf8');
    assert.equal(verifyStoredChecksum(new Uint8Array(tampered), written.checksumSha256), false);

    // Path traversal keys are rejected
    await assert.rejects(() =>
      readPrivateDriveObject('../../etc/passwd', {
        DRIVE_PRIVATE_STORAGE_DIR: tmpVault,
      })
    );
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test('Employee ownership, HR_ONLY visibility, workspace isolation, and RBAC permission boundaries hold', () => {
  const emp1 = makeUser({ id: 'emp-1', workspaceId: 'default' });
  const emp2 = makeUser({ id: 'emp-2', workspaceId: 'default' });
  const emp1UploadAllowed = makeUser({
    id: 'emp-1',
    permissions: ['hr.documents.upload'],
  });
  const adminWithoutHr = makeUser({
    id: 'admin-1',
    isAdmin: true,
    roleName: 'ADMIN',
    permissions: DEFAULT_ADMIN_PERMISSION_KEYS,
  });
  const hrDocOfficer = makeUser({
    id: 'hr-1',
    roleName: 'HR_DOC_OFFICER',
    permissions: ['hr.view', 'hr.documents.view', 'hr.documents.verify'],
  });

  const ownSharedDoc = {
    workspaceId: 'default',
    employeeId: 'emp-1',
    visibility: 'HR_AND_EMPLOYEE',
  };
  const ownHrOnlyDoc = {
    workspaceId: 'default',
    employeeId: 'emp-1',
    visibility: 'HR_ONLY',
  };
  const otherEmpDoc = {
    workspaceId: 'default',
    employeeId: 'emp-2',
    visibility: 'HR_AND_EMPLOYEE',
  };
  const crossWsDoc = {
    workspaceId: 'other-ws',
    employeeId: 'emp-1',
    visibility: 'HR_AND_EMPLOYEE',
  };

  // Ownership + visibility enforcement
  assert.equal(canUserReadEmployeeDocument(emp1, ownSharedDoc), true);
  assert.equal(canUserReadEmployeeDocument(emp1, ownHrOnlyDoc), false);
  assert.equal(canUserReadEmployeeDocument(emp1, otherEmpDoc), false);
  assert.equal(canUserReadEmployeeDocument(emp2, ownSharedDoc), false);
  assert.equal(canUserReadEmployeeDocument(emp1, crossWsDoc), false);

  // Self-upload requires explicit permission
  assert.equal(canUserUploadSelfDocument(emp1), false);
  assert.equal(canUserUploadSelfDocument(emp1UploadAllowed), true);

  // Inactive employee denied
  const inactiveEmp = makeUser({ id: 'emp-1', status: 'INACTIVE' });
  assert.equal(canUserReadEmployeeDocument(inactiveEmp, ownSharedDoc), false);

  // Workspace ADMIN retains oversight across employee documents in own workspace (blocked across workspaces)
  assert.equal(hasPermission(adminWithoutHr, 'hr.documents.view'), false);
  assert.equal(canUserReadEmployeeDocument(adminWithoutHr, otherEmpDoc), true);
  assert.equal(canUserReadEmployeeDocument(adminWithoutHr, crossWsDoc), false);

  // Explicitly granted HR officer can access cross-employee docs inside same workspace only
  assert.equal(canUserReadEmployeeDocument(hrDocOfficer, ownHrOnlyDoc), true);
  assert.equal(canUserReadEmployeeDocument(hrDocOfficer, otherEmpDoc), true);
  assert.equal(canUserReadEmployeeDocument(hrDocOfficer, crossWsDoc), false);

  const auth = resolveHrAuthorizationForUser(hrDocOfficer, 'default');
  assert.equal(auth.authorized, true);

  // Verify no HR doc permissions auto-granted on system role specs
  const hrDocKeys = PERMISSION_CATALOG.filter((p) =>
    p.key.startsWith('hr.documents.')
  ).map((p) => p.key);
  assert.equal(hrDocKeys.length, 5);
  for (const spec of SYSTEM_ROLE_SPECS) {
    for (const key of hrDocKeys) {
      assert.equal(spec.permissions.includes(key), false);
    }
  }
});

test('Expiry calculations, expiry/archive filters, schemas, and required categories work accurately', () => {
  const refNow = new Date('2026-12-04T12:00:00.000Z');

  assert.equal(
    computeDocumentExpiryState(new Date('2026-12-03T00:00:00.000Z'), refNow).expiryState,
    'EXPIRED'
  );
  assert.equal(
    computeDocumentExpiryState(new Date('2026-12-08T00:00:00.000Z'), refNow).expiryState,
    'EXPIRING_7D'
  );
  assert.equal(
    computeDocumentExpiryState(new Date('2026-12-24T00:00:00.000Z'), refNow).expiryState,
    'EXPIRING_30D'
  );
  assert.equal(
    computeDocumentExpiryState(new Date('2027-06-01T00:00:00.000Z'), refNow).expiryState,
    'VALID'
  );
  assert.equal(computeDocumentExpiryState(null, refNow).expiryState, 'NO_EXPIRY');

  // Default excludes archived records
  const activeQuery = employeeDocumentsQuerySchema.parse({
    expiryStatus: 'EXPIRING_7D',
    category: 'PAN_CARD',
  });
  const whereActive = buildEmployeeDocumentWhere('default', activeQuery, refNow);
  assert.equal(whereActive.archivedAt, null);
  assert.equal(whereActive.category, 'PAN_CARD');
  assert.ok(whereActive.expiryDate);

  // Archived included when explicitly requested
  const archivedQuery = employeeDocumentsQuerySchema.parse({
    includeArchived: true,
    expiryStatus: 'RENEWAL_NEEDED',
  });
  const whereArchived = buildEmployeeDocumentWhere('default', archivedQuery, refNow);
  assert.equal('archivedAt' in whereArchived, false);
  assert.ok(Array.isArray(whereArchived.AND));

  assert.deepEqual(
    parseRequiredDocumentCategories('PAN_CARD, IDENTITY_PROOF, INVALID_CAT'),
    ['PAN_CARD', 'IDENTITY_PROOF']
  );

  // Schemas validate document lifecycle payloads cleanly
  assert.equal(
    uploadEmployeeDocumentMetaSchema.safeParse({
      employeeId: 'emp-1',
      category: 'OFFER_LETTER',
      title: 'Signed Offer Letter',
      expiryDate: '2027-12-31',
    }).success,
    true
  );
  assert.equal(
    uploadEmployeeDocumentMetaSchema.safeParse({
      employeeId: 'emp-1',
      category: 'OFFER_LETTER',
      title: 'Bad Date',
      expiryDate: '12/31/2027',
    }).success,
    false
  );
  assert.equal(
    verifyEmployeeDocumentSchema.safeParse({
      documentId: 'doc-1',
      verificationStatus: 'RENEWAL_REQUIRED',
      verificationNotes: 'Passport expires soon',
    }).success,
    true
  );
  assert.equal(
    archiveEmployeeDocumentSchema.safeParse({ documentId: 'doc-1', archive: true })
      .success,
    true
  );
  assert.equal(
    updateEmployeeDocumentMetaSchema.safeParse({
      documentId: 'doc-1',
      visibility: 'HR_ONLY',
    }).success,
    true
  );
});

test('Document versioning preserves history, avoids DriveClient coupling, and audits securely', () => {
  const serviceSrc = fs.readFileSync(
    path.join(ROOT, 'features/hr/services/employee-document.service.ts'),
    'utf8'
  );
  const actionsSrc = fs.readFileSync(
    path.join(ROOT, 'features/hr/actions/employee-document.actions.ts'),
    'utf8'
  );
  const routeSrc = fs.readFileSync(
    path.join(ROOT, 'app/api/hr/documents/[id]/route.ts'),
    'utf8'
  );

  // Independence from DriveClient/DriveDocument tables
  assert.equal(serviceSrc.includes('driveClient'), false);
  assert.equal(serviceSrc.includes('driveFolder'), false);
  assert.equal(serviceSrc.includes('driveDocument.'), false);

  // Versioning preserves prior version objects instead of overwriting
  assert.equal(serviceSrc.includes('employeeDocumentVersion.create'), true);
  assert.equal(serviceSrc.includes('existing.currentVersion + 1'), true);

  // Streaming route verifies checksum and sets strict security headers
  assert.equal(routeSrc.includes('readVerifiedEmployeeDocumentBytes'), true);
  assert.equal(routeSrc.includes("X-Content-Type-Options': 'nosniff'"), true);
  assert.equal(routeSrc.includes("Cache-Control': 'private, no-store, max-age=0'"), true);

  // Audit actions exist across service, actions, and streaming route
  const combined = `${serviceSrc}\n${actionsSrc}\n${routeSrc}`;
  for (const auditAction of [
    'EMPLOYEE_DOC_UPLOADED',
    'EMPLOYEE_DOC_VIEWED',
    'EMPLOYEE_DOC_PREVIEWED',
    'EMPLOYEE_DOC_DOWNLOADED',
    'EMPLOYEE_DOC_VERIFIED',
    'EMPLOYEE_DOC_REJECTED',
    'EMPLOYEE_DOC_RENEWAL_FLAGGED',
    'EMPLOYEE_DOC_REPLACED',
    'EMPLOYEE_DOC_ARCHIVED',
    'EMPLOYEE_DOC_RESTORED',
    'EMPLOYEE_DOC_UPDATED',
    'EMPLOYEE_DOC_REMINDER_SENT',
  ]) {
    assert.equal(
      combined.includes(auditAction),
      true,
      `Missing audit log event ${auditAction}`
    );
  }
});
