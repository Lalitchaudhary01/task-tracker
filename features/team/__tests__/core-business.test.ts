import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PERMISSION_CATALOG } from '@/lib/permissions-catalog';
import { resolveFinanceAuthorizationForUser } from '@/features/finance/lib/authorization';
import {
  deleteTeamMemberOptionsSchema,
  usersDirectoryQuerySchema,
} from '../schemas/team.schemas';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Batch 1 Roles & Team modular architecture isolates actions/services/repositories and validates options', () => {
  for (const rel of [
    'features/roles/services/role.service.ts',
    'features/roles/repositories/role.repository.ts',
    'features/team/services/team.service.ts',
    'features/team/repositories/team.repository.ts',
    'features/hr/repositories/hr.repository.ts',
    'features/finance/repositories/finance.repository.ts',
  ]) {
    const src = read(rel);
    assert.equal(src.includes("'use server'"), false, `${rel} must not declare 'use server'`);
    assert.equal(src.includes('"use server"'), false, `${rel} must not declare "use server"`);
  }

  // Team & Roles actions delegate cleanly with zero direct Prisma imports
  const rolesAction = read('features/roles/actions/roles.actions.ts');
  assert.equal(rolesAction.includes('@/lib/prisma'), false);
  const teamAction = read('features/team/actions/team.actions.ts');
  assert.equal(teamAction.includes('@/lib/prisma'), false);

  // Finance & HR actions have zero direct Prisma imports after repository migration
  const finSettingsAction = read('features/finance/actions/finance-settings.actions.ts');
  assert.equal(finSettingsAction.includes('@/lib/prisma'), false);
  const hrDocAction = read('features/hr/actions/employee-document.actions.ts');
  assert.equal(hrDocAction.includes('@/lib/prisma'), false);

  assert.equal(
    deleteTeamMemberOptionsSchema.safeParse({
      reassignToUserId: 'u-2',
      acknowledgeOutstanding: true,
    }).success,
    true
  );
  assert.equal(
    usersDirectoryQuerySchema.safeParse({
      page: 1,
      pageSize: 20,
      status: 'ACTIVE',
    }).success,
    true
  );
});

test('Batch 1 Finance authorization rejects soft-deleted users and enforces cross-workspace boundaries', () => {
  const decision = resolveFinanceAuthorizationForUser(
    {
      id: 'u-del',
      isAdmin: true,
      roleName: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: new Date('2026-01-01T00:00:00Z'),
    },
    { financeRole: 'FINANCE_ADMIN', isActive: true }
  );
  assert.equal(decision.authorized, false);
  if (!decision.authorized) {
    assert.equal(decision.reason, 'ACCOUNT_INACTIVE');
  }

  const finAuthSrc = read('features/finance/lib/authorization.ts');
  assert.ok(finAuthSrc.includes('workspaceId !== resolvedWorkspaceId'));
  const finAccessActionSrc = read('features/finance/actions/finance-access.actions.ts');
  assert.ok(finAccessActionSrc.includes('cross-workspace Finance access denied'));
});

test('Batch 1 UI optimizations: UserDetailsDrawer uses canonical catalog, TeamClient uses PaginationBar & dynamic overlays, ProgressBar shared across HR/Finance', () => {
  const userDrawer = read('features/users/components/UserDetailsDrawer.tsx');
  assert.ok(userDrawer.includes('PERMISSION_CATALOG'));
  assert.ok(PERMISSION_CATALOG.some((p) => p.key === 'analytics.portal.view'));

  const teamClient = read('features/team/components/TeamClient.tsx');
  assert.ok(teamClient.includes("from 'next/dynamic'"));
  assert.ok(teamClient.includes('useDeferredValue('));
  assert.ok(teamClient.includes('PaginationBar'));

  const rolesClient = read('features/roles/components/RolesClient.tsx');
  assert.ok(rolesClient.includes("from 'next/dynamic'"));
  assert.ok(rolesClient.includes("import('./RoleFormModal')"));

  for (const rel of [
    'features/finance/components/reports/FinanceReportsClient.tsx',
    'features/hr/components/HrOnboardingDetailClient.tsx',
    'features/hr/components/MyOnboardingClient.tsx',
    'features/hr/components/MyTrainingClient.tsx',
  ]) {
    assert.ok(read(rel).includes("from '@/components/common/ProgressBar'"), `Expected shared ProgressBar in ${rel}`);
  }
});
