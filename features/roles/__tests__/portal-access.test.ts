import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ADMIN_PERMISSION_KEYS,
  HR_PERMISSION_KEYS,
  MARKETING_PERMISSION_KEYS,
  SYSTEM_ROLE_SPECS,
} from '@/lib/permissions-catalog';
import {
  HR_ACCESS_PRESETS,
  MARKETING_ACCESS_PRESETS,
} from '../services/portal-access.service';

const ROOT = path.resolve(process.cwd());

test('HR & Marketing RBAC defaults keep HR isolated from ADMIN and both isolated from default non-admin roles', () => {
  const adminDefaults = new Set<string>(DEFAULT_ADMIN_PERMISSION_KEYS);

  for (const key of HR_PERMISSION_KEYS) {
    assert.equal(adminDefaults.has(key), false, `Unexpected HR key ${key} in admin defaults`);
  }
  for (const spec of SYSTEM_ROLE_SPECS.filter((r) => !r.isAdmin)) {
    const rolePerms = new Set<string>(spec.permissions);
    for (const key of HR_PERMISSION_KEYS) {
      assert.equal(rolePerms.has(key), false, `Unexpected HR key ${key} in ${spec.name}`);
    }
    for (const key of MARKETING_PERMISSION_KEYS) {
      assert.equal(rolePerms.has(key), false, `Unexpected Marketing key ${key} in ${spec.name}`);
    }
  }

  assert.ok(HR_ACCESS_PRESETS.some((p) => p.roleName === 'HR_ADMIN'));
  assert.ok(HR_ACCESS_PRESETS.some((p) => p.roleName === 'HR_MANAGER'));
  assert.ok(HR_ACCESS_PRESETS.some((p) => p.roleName === 'HR_EXECUTIVE'));

  assert.ok(MARKETING_ACCESS_PRESETS.some((p) => p.roleName === 'MARKETING_ADMIN'));
  assert.ok(MARKETING_ACCESS_PRESETS.some((p) => p.roleName === 'MARKETING_MANAGER'));
  assert.ok(MARKETING_ACCESS_PRESETS.some((p) => p.roleName === 'MARKETING_ANALYST'));

  for (const preset of HR_ACCESS_PRESETS) {
    assert.ok(preset.permissions.includes('hr.view'));
  }
  for (const preset of MARKETING_ACCESS_PRESETS) {
    assert.ok(preset.permissions.includes('marketing.portal.view'));
  }
});

test('portal-access.actions.ts adheres to Next.js "use server" async-only export rule', () => {
  const source = fs.readFileSync(
    path.join(ROOT, 'features/roles/actions/portal-access.actions.ts'),
    'utf8'
  );
  assert.match(source, /^'use server';/);
  assert.doesNotMatch(source, /export\s+const\s+/);
  assert.doesNotMatch(source, /export\s+function\s+/);
  assert.match(source, /export\s+async\s+function\s+getPortalAccessManagementAction/);
  assert.match(source, /export\s+async\s+function\s+assignUserPortalAccessAction/);
  assert.match(source, /export\s+async\s+function\s+revokeUserPortalAccessAction/);
});

test('Sidebar cleanly groups portals under Finance, HR, Marketing, and Operations without admin duplicates', () => {
  const sidebarSource = fs.readFileSync(
    path.join(ROOT, 'components/layout/Sidebar.tsx'),
    'utf8'
  );

  // Extract the ADMIN adminItems block to ensure portal links are NOT duplicated inside Governance & Admin
  const adminBlockMatch = sidebarSource.match(
    /if\s*\(role === 'ADMIN'[\s\S]*?adminItems:\s*\[([\s\S]*?)\]\s*as NavItem\[\]/
  );
  assert.ok(adminBlockMatch, 'Expected ADMIN adminItems block in Sidebar.tsx');
  const adminItemsSource = adminBlockMatch[1];

  assert.ok(adminItemsSource.includes('/dashboard/users'));
  assert.ok(adminItemsSource.includes('/dashboard/roles'));
  assert.ok(adminItemsSource.includes('/dashboard/audit-logs'));
  assert.ok(adminItemsSource.includes('/dashboard/settings'));

  // Ensure Finance / HR / Marketing / Drive / Analytics portal links were removed from Governance & Admin
  assert.equal(adminItemsSource.includes('/admin/finance-access'), false);
  assert.equal(adminItemsSource.includes('/finance/overview'), false);
  assert.equal(adminItemsSource.includes("href: '/hr'"), false);
  assert.equal(adminItemsSource.includes('/admin/drive-management'), false);
  assert.equal(adminItemsSource.includes("href: '/analytics'"), false);
  assert.equal(adminItemsSource.includes("href: '/marketing'"), false);

  // Ensure domain sections and new access routes exist in Sidebar navigation
  assert.ok(sidebarSource.includes("'/admin/finance-access'"));
  assert.ok(sidebarSource.includes("'/admin/hr-access'"));
  assert.ok(sidebarSource.includes("'/admin/marketing-access'"));
  assert.ok(sidebarSource.includes("'/admin/drive-management/access'"));
  assert.ok(sidebarSource.includes('Operations'));
  assert.ok(sidebarSource.includes('HR Access'));
  assert.ok(sidebarSource.includes('Marketing Access'));
  assert.ok(sidebarSource.includes('Drive Access'));
  assert.ok(sidebarSource.includes("hasClientPermission(currentMember, 'drive.access.manage')"));
});

test('Admin HR Access and Marketing Access routes exist with thin page wrappers', () => {
  const routes = [
    'app/admin/hr-access/layout.tsx',
    'app/admin/hr-access/page.tsx',
    'app/admin/marketing-access/layout.tsx',
    'app/admin/marketing-access/page.tsx',
    'app/admin/_components/AdminDashboardShellLayout.tsx',
  ];
  for (const relPath of routes) {
    assert.equal(
      fs.existsSync(path.join(ROOT, relPath)),
      true,
      `Expected route file ${relPath} to exist`
    );
  }

  const hrLayout = fs.readFileSync(path.join(ROOT, 'app/hr/layout.tsx'), 'utf8');
  assert.ok(hrLayout.includes('/admin/hr-access'));

  const mktLayout = fs.readFileSync(
    path.join(ROOT, 'features/marketing/components/MarketingPortalLayout.tsx'),
    'utf8'
  );
  assert.ok(mktLayout.includes('/admin/marketing-access'));

  const portalClient = fs.readFileSync(
    path.join(ROOT, 'features/roles/components/PortalRoleAccessAdminClient.tsx'),
    'utf8'
  );
  assert.ok(portalClient.includes('Module Access Governance'));
  assert.ok(portalClient.includes('Governance Note (Optional)'));
  assert.ok(portalClient.includes('Access History'));
  assert.ok(portalClient.includes('ConfirmDialog'));
  assert.ok(portalClient.includes('Role Access Matrix'));
});
