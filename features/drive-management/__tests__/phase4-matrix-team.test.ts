import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildBulkPreviewSummary,
  computeNextCapabilitiesForMode,
} from '../services/bulk-permissions.service';
import { buildPermissionMatrixCsv, buildTeamAccessCsv } from '../services/export.service';
import {
  buildEvaluatedMatrixEntries,
  type MatrixClientInput,
  type MatrixEmployeeInput,
  type MatrixFolderInput,
  type MatrixGrantInput,
} from '../services/matrix.service';
import {
  buildTeamAccessSummary,
  type TeamEmployeeRecord,
} from '../services/team-access.service';
import {
  bulkPermissionManageSchema,
  matrixFilterSchema,
  teamAccessFilterSchema,
} from '../schemas';
import { buildCsvDocument, escapeCsvCell } from '../utils/csv-export';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const FUTURE_SOON = new Date('2026-12-06T12:00:00.000Z');
const PAST = new Date('2026-11-20T12:00:00.000Z');

const EMPLOYEES: TeamEmployeeRecord[] = [
  {
    id: 'emp-1',
    name: 'Aarav Sharma',
    email: 'aarav@arthovista.com',
    initials: 'AS',
    avatarColor: '#635BDB',
    roleTitle: 'Senior Auditor',
    systemRole: 'Finance',
    isAdmin: false,
    departmentId: 'dep-fin',
    departmentName: 'Finance',
    status: 'ACTIVE',
  },
  {
    id: 'emp-2',
    name: 'Diya Patel',
    email: 'diya@arthovista.com',
    initials: 'DP',
    avatarColor: '#0EA5E9',
    roleTitle: 'Tax Analyst',
    systemRole: 'Operation',
    isAdmin: false,
    departmentId: 'dep-ops',
    departmentName: 'Operations',
    status: 'ACTIVE',
  },
  {
    id: 'emp-3',
    name: 'Kabir Verma',
    email: 'kabir@arthovista.com',
    initials: 'KV',
    avatarColor: '#10B981',
    roleTitle: 'Junior Associate',
    systemRole: 'IT',
    isAdmin: false,
    departmentId: 'dep-it',
    departmentName: 'IT',
    status: 'ACTIVE',
  },
  {
    id: 'admin-1',
    name: 'Root Admin',
    email: 'admin@arthovista.com',
    initials: 'RA',
    avatarColor: '#111827',
    roleTitle: 'Administrator',
    systemRole: 'ADMIN',
    isAdmin: true,
    departmentId: 'dep-it',
    departmentName: 'IT',
    status: 'ACTIVE',
  },
];

const CLIENTS: MatrixClientInput[] = [
  { id: 'cli-1', name: 'Acme Corp', code: 'ACME-01', status: 'ACTIVE' },
  { id: 'cli-2', name: 'Beta Retail', code: 'BETA-02', status: 'ACTIVE' },
];

const FOLDERS: MatrixFolderInput[] = [
  {
    id: 'fol-root',
    workspaceId: 'default',
    clientId: 'cli-1',
    parentId: null,
    name: 'Acme Root',
    path: '/Acme Corp',
    isSensitive: false,
    isArchived: false,
  },
  {
    id: 'fol-tax',
    workspaceId: 'default',
    clientId: 'cli-1',
    parentId: 'fol-root',
    name: 'Tax Returns',
    path: '/Acme Corp/Tax Returns',
    isSensitive: true,
    isArchived: false,
  },
  {
    id: 'fol-beta',
    workspaceId: 'default',
    clientId: 'cli-2',
    parentId: null,
    name: 'Beta Root',
    path: '/Beta Retail',
    isSensitive: false,
    isArchived: false,
  },
];

const GRANTS: MatrixGrantInput[] = [
  {
    id: 'grant-1',
    workspaceId: 'default',
    clientId: 'cli-1',
    folderId: 'fol-root',
    userId: 'emp-1',
    canView: true,
    canUpload: true,
    canEdit: true,
    canDownload: true,
    canDelete: false,
    canShare: false,
    inheritChildren: true,
    isOverride: false,
    assignedByName: 'Root Admin',
    createdAt: PAST,
    expiresAt: FUTURE_SOON,
    revokedAt: null,
    lastAccessedAt: NOW,
  },
  {
    id: 'grant-2',
    workspaceId: 'default',
    clientId: 'cli-1',
    folderId: 'fol-tax',
    userId: 'emp-1',
    canView: true,
    canUpload: false,
    canEdit: false,
    canDownload: true,
    canDelete: true,
    canShare: false,
    inheritChildren: false,
    isOverride: true,
    assignedByName: 'Root Admin',
    createdAt: PAST,
    expiresAt: null,
    revokedAt: null,
    lastAccessedAt: null,
  },
  {
    id: 'grant-3',
    workspaceId: 'default',
    clientId: 'cli-2',
    folderId: 'fol-beta',
    userId: 'emp-2',
    canView: true,
    canUpload: true,
    canEdit: false,
    canDownload: false,
    canDelete: false,
    canShare: false,
    inheritChildren: true,
    isOverride: false,
    assignedByName: 'Root Admin',
    createdAt: PAST,
    expiresAt: PAST, // Expired!
    revokedAt: null,
    lastAccessedAt: null,
  },
];

test('Permission Matrix evaluates direct, inherited, override, and expired states consistently', () => {
  const result = buildEvaluatedMatrixEntries({
    employees: EMPLOYEES as MatrixEmployeeInput[],
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default', viewMode: 'employee', page: 1, pageSize: 25 },
    now: NOW,
  });

  // Admin should be excluded; emp-3 has zero grants so excluded unless status=NONE
  assert.equal(result.stats.totalEmployees, 3);
  assert.equal(result.stats.totalClientFolders, 3);
  assert.equal(result.stats.activePermissions, 2);
  assert.equal(result.stats.expiringPermissions, 1);
  assert.equal(result.stats.restrictedFolders, 1);

  const aaravOverride = result.allMatchedEntries.find(
    (e) => e.userId === 'emp-1' && e.folderId === 'fol-tax'
  );
  assert.ok(aaravOverride);
  assert.equal(aaravOverride.source, 'EXPLICIT_OVERRIDE');
  assert.equal(aaravOverride.effectiveCapabilities.canDelete, true);
  assert.equal(aaravOverride.effectiveCapabilities.canUpload, false);

  const diyaExpired = result.allMatchedEntries.find(
    (e) => e.userId === 'emp-2' && e.folderId === 'fol-beta'
  );
  assert.ok(diyaExpired);
  assert.equal(diyaExpired.status, 'EXPIRED');
  assert.equal(diyaExpired.effectiveCapabilities.canView, false);
  assert.equal(diyaExpired.effectiveCapabilities.canUpload, false);
});

test('Permission Matrix supports inheritance when no child override exists + status/capability filters', () => {
  const result = buildEvaluatedMatrixEntries({
    employees: EMPLOYEES as MatrixEmployeeInput[],
    clients: CLIENTS,
    folders: FOLDERS,
    grants: [GRANTS[0]!], // grant-1 on fol-root with inheritChildren: true, NO child override on fol-tax
    filters: {
      workspaceId: 'default',
      viewMode: 'folder',
      permissionType: 'UPLOAD',
      sourceType: 'INHERITED',
      page: 1,
      pageSize: 25,
    },
    now: NOW,
  });

  assert.equal(result.total, 1);
  assert.equal(result.pagedEntries[0]?.folderId, 'fol-tax');
  assert.equal(result.pagedEntries[0]?.source, 'INHERITED');
  assert.equal(result.pagedEntries[0]?.inheritedFromPath, '/Acme Corp');
  assert.equal(result.pagedEntries[0]?.effectiveCapabilities.canUpload, true);
});

test('Permission Matrix Client View and Folder View change sort ordering', () => {
  const clientView = buildEvaluatedMatrixEntries({
    employees: EMPLOYEES as MatrixEmployeeInput[],
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default', viewMode: 'client' },
    now: NOW,
  });

  const folderView = buildEvaluatedMatrixEntries({
    employees: EMPLOYEES as MatrixEmployeeInput[],
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default', viewMode: 'folder' },
    now: NOW,
  });

  assert.equal(clientView.pagedEntries[0]?.clientCode, 'ACME-01');
  assert.equal(folderView.pagedEntries[0]?.folderPath, '/Acme Corp');
});

test('Team Access summary calculates live counts, neutral labels, and filter slices', () => {
  const fullSummary = buildTeamAccessSummary({
    employees: EMPLOYEES,
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default' },
    now: NOW,
  });

  assert.equal(fullSummary.stats.totalTeamMembers, 3);
  assert.equal(fullSummary.stats.membersWithAccess, 1);
  assert.equal(fullSummary.stats.membersWithoutAccess, 2);
  assert.equal(fullSummary.stats.activeAssignments, 2);
  assert.equal(fullSummary.stats.expiringSoon, 1);

  const aarav = fullSummary.members.find((m) => m.userId === 'emp-1');
  assert.ok(aarav);
  assert.equal(aarav.accessStatus, 'EXPIRING_SOON');
  assert.equal(aarav.hasSensitiveAccess, true);
  assert.equal(aarav.hasBroadCapabilities, true);

  const diya = fullSummary.members.find((m) => m.userId === 'emp-2');
  assert.ok(diya);
  assert.equal(diya.accessStatus, 'REVOKED_ONLY');

  const kabir = fullSummary.members.find((m) => m.userId === 'emp-3');
  assert.ok(kabir);
  assert.equal(kabir.accessStatus, 'NO_ACCESS');

  // Verify neutral governance labels (never accusatory words)
  const serializedAnalytics = JSON.stringify(fullSummary.analytics).toLowerCase();
  assert.equal(serializedAnalytics.includes('suspicious'), false);
  assert.equal(serializedAnalytics.includes('insider'), false);
  assert.equal(serializedAnalytics.includes('threat'), false);

  const filteredByCap = buildTeamAccessSummary({
    employees: EMPLOYEES,
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default', permissionType: 'DELETE' },
    now: NOW,
  });
  assert.equal(filteredByCap.members.length, 1);
  assert.equal(filteredByCap.members[0]?.userId, 'emp-1');
});

test('Bulk Permission diff calculation accurately handles SET, GRANT, REMOVE, SET_EXPIRY, REVOKE', () => {
  const current = {
    canView: true,
    canUpload: true,
    canEdit: false,
    canDownload: true,
    canDelete: false,
    canShare: false,
  };

  const granted = computeNextCapabilitiesForMode({
    mode: 'GRANT',
    current,
    requested: {
      canView: false,
      canUpload: false,
      canEdit: true,
      canDownload: false,
      canDelete: false,
      canShare: false,
    },
  });
  assert.equal(granted.skipReason, null);
  assert.equal(granted.next?.canEdit, true);
  assert.equal(granted.next?.canUpload, true);

  const removed = computeNextCapabilitiesForMode({
    mode: 'REMOVE',
    current,
    requested: {
      canView: false,
      canUpload: true,
      canEdit: false,
      canDownload: false,
      canDelete: false,
      canShare: false,
    },
  });
  assert.equal(removed.next?.canUpload, false);
  assert.equal(removed.next?.canView, true);

  const missingRevoke = computeNextCapabilitiesForMode({
    mode: 'REVOKE',
    current: null,
  });
  assert.ok(missingRevoke.skipReason);

  const preview = buildBulkPreviewSummary({
    mode: 'GRANT',
    users: [{ id: 'emp-1', name: 'Aarav' }],
    folders: [{ id: 'fol-root', clientId: 'cli-1', path: '/Acme Corp' }],
    activeGrantMap: new Map([['emp-1::fol-root', { capabilities: current, expiresAt: null }]]),
    requestedCapabilities: {
      canView: false,
      canUpload: false,
      canEdit: true,
      canDownload: false,
      canDelete: false,
      canShare: true,
    },
    requestedExpiresAt: null,
  });
  assert.equal(preview.totalPairs, 1);
  assert.equal(preview.expandCount, 1);
  assert.equal(preview.pairs[0]?.changeSummary, 'EXPANDED');
});

test('CSV export neutralizes Excel/Sheets formula injection and preserves RFC 4180 quoting', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+2+5'), `"'+2+5"`);
  assert.equal(escapeCsvCell('-2+5'), `"'-2+5"`);
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(escapeCsvCell('  =1+1'), `"'  =1+1"`);
  assert.equal(escapeCsvCell('Normal, Text'), `"Normal, Text"`);

  const doc = buildCsvDocument(['Name', 'Formula'], [['Alice', '=HYPERLINK("http://evil")']]);
  assert.equal(doc.startsWith('"Name","Formula"\r\n'), true);
  assert.equal(doc.includes(`"'=HYPERLINK(""http://evil"")"`), true);

  const matrix = buildEvaluatedMatrixEntries({
    employees: EMPLOYEES as MatrixEmployeeInput[],
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default' },
    now: NOW,
  });
  const matrixCsv = buildPermissionMatrixCsv(matrix.allMatchedEntries);
  assert.equal(matrixCsv.includes('"Employee Name","Email","Department"'), true);
  assert.equal(matrixCsv.includes('Aarav Sharma'), true);

  const team = buildTeamAccessSummary({
    employees: EMPLOYEES,
    clients: CLIENTS,
    folders: FOLDERS,
    grants: GRANTS,
    filters: { workspaceId: 'default' },
    now: NOW,
  });
  const teamCsv = buildTeamAccessCsv(team.members);
  assert.equal(teamCsv.includes('"Employee Name","Email","Department"'), true);
  assert.equal(teamCsv.includes('EXPIRING_SOON'), true);
});

test('Phase 4 Zod schemas and Server Action admin guards enforce strict security boundaries', () => {
  assert.equal(matrixFilterSchema.safeParse({ viewMode: 'folder', pageSize: 50 }).success, true);
  assert.equal(matrixFilterSchema.safeParse({ pageSize: 5000 }).success, false);
  assert.equal(teamAccessFilterSchema.safeParse({ accessStatus: 'EXPIRING_SOON' }).success, true);
  assert.equal(
    bulkPermissionManageSchema.safeParse({ mode: 'SET', userIds: [], folderIds: ['f1'] }).success,
    false
  );

  const actionFiles = [
    'features/drive-management/actions/matrix.actions.ts',
    'features/drive-management/actions/team.actions.ts',
    'features/drive-management/actions/bulk-permissions.actions.ts',
    'features/drive-management/actions/export.actions.ts',
  ];
  for (const relPath of actionFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
    assert.equal(
      src.includes('requireDrivePortalPermission'),
      true,
      `${relPath} must call requireDrivePortalPermission()`
    );
    assert.equal(src.includes(`'use server'`), true, `${relPath} must declare 'use server'`);
  }
});
