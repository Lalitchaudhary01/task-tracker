import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  updateMyProfileSchema,
  updateWorkspaceSettingsSchema,
} from '../schemas/workspace.schemas';
import { resolveVaultWorkspaceId } from '../../passwords/repositories/vault.repository';
import {
  driveEntityIdSchema,
  restoreDocumentVersionSchema,
} from '../../drive-management/schemas';
import { resolveDrivePortalAuthorizationForUser } from '../../drive-management/lib/authorization';

const REPO_ROOT = process.cwd();

test('updateMyProfileSchema supports Focus Mode, In Focus, and roleTitle', () => {
  const validFocus = updateMyProfileSchema.safeParse({
    name: 'Aarav Sharma',
    roleTitle: 'Senior Manager',
    availability: 'Focus Mode',
    location: 'Bengaluru',
    bio: 'Leading audit delivery',
  });
  assert.equal(validFocus.success, true);

  const validInFocus = updateMyProfileSchema.safeParse({
    availability: 'In Focus',
  });
  assert.equal(validInFocus.success, true);

  const invalidTitle = updateMyProfileSchema.safeParse({
    roleTitle: '   ',
  });
  assert.equal(invalidTitle.success, false);
});

test('workspace.actions.ts delegates settings/profile/notifications to workspace.service.ts', () => {
  const actionsSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/providers/actions/workspace.actions.ts'),
    'utf8'
  );
  const repoSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/providers/repositories/workspace.repository.ts'),
    'utf8'
  );

  assert.ok(actionsSrc.includes('updateWorkspaceSettingsService'));
  assert.ok(actionsSrc.includes('updateMyProfileService'));
  assert.ok(repoSrc.includes('id: workspaceId'));
  assert.equal(repoSrc.includes("id: 'default'"), false);

  const parsedSettings = updateWorkspaceSettingsSchema.safeParse({
    workspaceName: 'ArthoVista HQ',
    defaultTaskView: 'kanban',
    density: 'compact',
  });
  assert.equal(parsedSettings.success, true);
});

test('calendar and notifications clients avoid hardcoded today dates and unsafe links', () => {
  const calendarSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/calendar/components/CalendarClient.tsx'),
    'utf8'
  );
  const notificationsSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/components/NotificationsClient.tsx'),
    'utf8'
  );

  assert.equal(calendarSrc.includes("'2026-12-01'"), false);
  assert.ok(calendarSrc.includes('todayYmdLocal'));
  assert.equal(calendarSrc.includes('as Priority & never'), false);

  assert.ok(notificationsSrc.includes('getSafeNotificationHref'));
  assert.ok(notificationsSrc.includes("trimmed.startsWith('//')"));
});

test('vault and drive helpers enforce multi-workspace isolation and schema validation', () => {
  assert.equal(resolveVaultWorkspaceId('ws-alpha'), 'ws-alpha');
  assert.equal(resolveVaultWorkspaceId(undefined), 'default');

  assert.equal(driveEntityIdSchema.safeParse('').success, false);
  assert.equal(driveEntityIdSchema.safeParse('doc_123').success, true);
  assert.equal(
    restoreDocumentVersionSchema.safeParse({ documentId: 'd1', versionId: '' }).success,
    false
  );

  const crossWorkspaceDecision = resolveDrivePortalAuthorizationForUser(
    {
      id: 'u1',
      workspaceId: 'ws-other',
      status: 'ACTIVE',
      deletedAt: null,
      isAdmin: true,
      roleName: 'ADMIN',
      permissions: ['drive.portal.view'],
    },
    'default'
  );
  assert.equal(crossWorkspaceDecision.authorized, false);
});
