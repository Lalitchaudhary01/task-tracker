import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import type { AuthUser } from '@/lib/rbac';
import type { EmploymentType } from '@/types';
import type { HrPermissionKey, HrSettingsDTO } from '../types';

export async function getHrSettings(workspaceId: string): Promise<HrSettingsDTO> {
  const [settingsRow, roles] = await Promise.all([
    prisma.workspaceSettings.findUnique({ where: { id: workspaceId } }),
    prisma.role.findMany({
      include: {
        _count: { select: { users: true } },
        rolePermissions: { include: { permission: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    }),
  ]);

  const rolesWithHrAccess = roles
    .map((r) => {
      const hrPermissions = r.rolePermissions
        .map((rp) => rp.permission.key)
        .filter((k): k is HrPermissionKey => k.startsWith('hr.'));
      return {
        roleId: r.id,
        roleName: r.name,
        userCount: r._count.users,
        hrPermissions,
      };
    })
    .filter((r) => r.hrPermissions.length > 0);

  return {
    workspaceId,
    workspaceName: settingsRow?.workspaceName ?? 'ArthoVista Workspace',
    hrEmployeeCodePrefix: settingsRow?.hrEmployeeCodePrefix ?? 'AV-EMP',
    hrDefaultEmploymentType: (settingsRow?.hrDefaultEmploymentType ??
      'FULL_TIME') as EmploymentType,
    hrRequireReassignmentOnDeactivate:
      settingsRow?.hrRequireReassignmentOnDeactivate ?? true,
    rolesWithHrAccess,
  };
}

export async function updateHrSettings(
  actor: AuthUser,
  workspaceId: string,
  input: {
    hrEmployeeCodePrefix: string;
    hrDefaultEmploymentType: EmploymentType;
    hrRequireReassignmentOnDeactivate: boolean;
  }
): Promise<HrSettingsDTO> {
  await prisma.workspaceSettings.upsert({
    where: { id: workspaceId },
    update: {
      hrEmployeeCodePrefix: input.hrEmployeeCodePrefix.toUpperCase(),
      hrDefaultEmploymentType: input.hrDefaultEmploymentType,
      hrRequireReassignmentOnDeactivate: input.hrRequireReassignmentOnDeactivate,
    },
    create: {
      id: workspaceId,
      hrEmployeeCodePrefix: input.hrEmployeeCodePrefix.toUpperCase(),
      hrDefaultEmploymentType: input.hrDefaultEmploymentType,
      hrRequireReassignmentOnDeactivate: input.hrRequireReassignmentOnDeactivate,
    },
  });

  await recordAuditLog({
    actor,
    action: 'HR_SETTINGS_UPDATED',
    targetType: 'HR_SETTINGS',
    targetId: workspaceId,
    targetLabel: 'HR Lifecycle Settings',
    metadata: input,
  });

  return getHrSettings(workspaceId);
}
