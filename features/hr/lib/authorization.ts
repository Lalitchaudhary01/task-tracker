import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { AuthError, requireAuth, type AuthUser } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '../constants/navigation';
import type { HrAccessContextDTO, HrPermissionKey } from '../types';

const HR_PERMISSION_SET = new Set<HrPermissionKey>([
  'hr.view',
  'hr.manage_employees',
  'hr.manage_departments',
  'hr.manage_teams',
  'hr.documents.view',
  'hr.documents.upload',
  'hr.documents.verify',
  'hr.documents.archive',
  'hr.documents.manage',
  'hr.offboarding.view',
  'hr.offboarding.create',
  'hr.offboarding.manage',
  'hr.offboarding.approve',
  'hr.offboarding.complete',
  'hr.onboarding.view',
  'hr.onboarding.manage',
  'hr.onboarding.assign',
  'hr.onboarding.complete',
  'hr.training.view',
  'hr.training.manage',
  'hr.training.assign',
  'hr.training.complete',
  'hr.attendance.view',
  'hr.attendance.manage',
  'hr.attendance.enroll',
  'hr.leaves.view',
  'hr.leaves.approve',
  'hr.holidays.manage',
  'hr.announcements.manage',
  'hr.reports.view',
  'hr.reports.export',
]);

export const HR_DOCUMENT_ACCESS_KEYS: HrPermissionKey[] = [
  'hr.documents.view',
  'hr.documents.upload',
  'hr.documents.verify',
  'hr.documents.archive',
  'hr.documents.manage',
];

export const HR_OFFBOARDING_ACCESS_KEYS: HrPermissionKey[] = [
  'hr.offboarding.view',
  'hr.offboarding.create',
  'hr.offboarding.manage',
  'hr.offboarding.approve',
  'hr.offboarding.complete',
];

export const HR_ONBOARDING_ACCESS_KEYS: HrPermissionKey[] = [
  'hr.onboarding.view',
  'hr.onboarding.manage',
  'hr.onboarding.assign',
  'hr.onboarding.complete',
];

export const HR_TRAINING_ACCESS_KEYS: HrPermissionKey[] = [
  'hr.training.view',
  'hr.training.manage',
  'hr.training.assign',
  'hr.training.complete',
];

export type HrAuthorizationDecision =
  | {
      authorized: true;
      grantedPermissions: HrPermissionKey[];
    }
  | {
      authorized: false;
      reason: 'ACCOUNT_INACTIVE' | 'WORKSPACE_MISMATCH' | 'NO_HR_ACCESS';
      message: string;
    };

/**
 * Resolves HR workspace authorization.
 * - Workspace ADMIN (`isAdmin` / `ADMIN`) retains full HR Portal Admin Oversight
 *   within their active workspace (matching Finance Admin Oversight).
 * - Non-Admin accounts require explicit `hr.view` + granular `hr.*` permissions.
 */
export function resolveHrAuthorizationForUser(
  user: Pick<
    AuthUser,
    'id' | 'workspaceId' | 'status' | 'deletedAt' | 'isAdmin' | 'roleName' | 'permissions'
  >,
  workspaceId = DEFAULT_HR_WORKSPACE_ID
): HrAuthorizationDecision {
  if (user.status !== 'ACTIVE' || user.deletedAt !== null) {
    return {
      authorized: false,
      reason: 'ACCOUNT_INACTIVE',
      message: 'Forbidden: Inactive or deleted accounts cannot access HR.',
    };
  }

  if (user.workspaceId !== workspaceId) {
    return {
      authorized: false,
      reason: 'WORKSPACE_MISMATCH',
      message: 'Forbidden: Account does not belong to this workspace.',
    };
  }

  if (user.isAdmin || user.roleName === 'ADMIN') {
    return {
      authorized: true,
      grantedPermissions: Array.from(HR_PERMISSION_SET),
    };
  }

  const granted = user.permissions.filter((p): p is HrPermissionKey =>
    HR_PERMISSION_SET.has(p as HrPermissionKey)
  );

  if (granted.length === 0 || !granted.includes('hr.view')) {
    return {
      authorized: false,
      reason: 'NO_HR_ACCESS',
      message:
        'Forbidden: Your role does not include HR permissions (hr.view). Request explicit HR access in Roles & Permissions.',
    };
  }

  return {
    authorized: true,
    grantedPermissions: Array.from(new Set(granted)),
  };
}

export function buildHrAccessContext(
  user: AuthUser,
  grantedPermissions: HrPermissionKey[],
  workspaceId: string,
  workspaceName: string
): HrAccessContextDTO {
  const permSet = new Set(grantedPermissions);
  const canManageDocuments = permSet.has('hr.documents.manage');
  return {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    userInitials: user.initials,
    avatarColor: user.avatarColor,
    systemRole: user.roleName,
    isMainAdmin: Boolean(user.isAdmin || user.roleName === 'ADMIN'),
    workspaceId,
    workspaceName,
    grantedPermissions,
    canViewHr: permSet.has('hr.view'),
    canManageEmployees: permSet.has('hr.manage_employees'),
    canManageDepartments: permSet.has('hr.manage_departments'),
    canManageTeams: permSet.has('hr.manage_teams'),
    canViewDocuments:
      canManageDocuments ||
      permSet.has('hr.documents.view') ||
      permSet.has('hr.documents.verify') ||
      permSet.has('hr.documents.archive') ||
      permSet.has('hr.documents.upload'),
    canUploadDocuments: canManageDocuments || permSet.has('hr.documents.upload'),
    canVerifyDocuments: canManageDocuments || permSet.has('hr.documents.verify'),
    canArchiveDocuments: canManageDocuments || permSet.has('hr.documents.archive'),
    canManageDocuments,
    canViewOffboarding: HR_OFFBOARDING_ACCESS_KEYS.some((k) => permSet.has(k)),
    canCreateOffboarding:
      permSet.has('hr.offboarding.create') || permSet.has('hr.offboarding.manage'),
    canManageOffboarding: permSet.has('hr.offboarding.manage'),
    canApproveOffboarding: permSet.has('hr.offboarding.approve'),
    canCompleteOffboarding: permSet.has('hr.offboarding.complete'),
    canViewOnboarding: HR_ONBOARDING_ACCESS_KEYS.some((k) => permSet.has(k)),
    canManageOnboarding: permSet.has('hr.onboarding.manage'),
    canAssignOnboarding:
      permSet.has('hr.onboarding.assign') || permSet.has('hr.onboarding.manage'),
    canCompleteOnboarding: permSet.has('hr.onboarding.complete'),
    canViewTraining: HR_TRAINING_ACCESS_KEYS.some((k) => permSet.has(k)),
    canManageTraining: permSet.has('hr.training.manage'),
    canAssignTraining:
      permSet.has('hr.training.assign') || permSet.has('hr.training.manage'),
    canCompleteTraining: permSet.has('hr.training.complete'),
  };
}

/**
 * Self-service security invariant:
 * Employees may update ONLY EMPLOYEE-owned onboarding checklist tasks
 * on their own onboarding record. They can NEVER modify HR/MANAGER/IT tasks
 * or touch another employee's onboarding record.
 */
export function assertSelfOnboardingItemEditable(
  actorId: string,
  onboardingEmployeeId: string,
  ownerType: string
): void {
  if (actorId !== onboardingEmployeeId) {
    throw new AuthError(
      'Forbidden: you cannot modify another employee’s onboarding checklist.',
      403
    );
  }
  if (ownerType !== 'EMPLOYEE') {
    throw new AuthError(
      `Forbidden: ${ownerType}-owned onboarding tasks cannot be marked completed by employees.`,
      403
    );
  }
}

export function assertSelfTrainingAccess(
  actorId: string,
  assignmentEmployeeId: string
): void {
  if (actorId !== assignmentEmployeeId) {
    throw new AuthError(
      'Forbidden: you cannot modify another employee’s training assignment.',
      403
    );
  }
}

/** Separation of duties: an employee cannot approve or complete their own offboarding. */
export function assertNotSelfOffboardingAction(
  actorId: string,
  targetEmployeeId: string,
  actionLabel = 'approve or finalize'
): void {
  if (actorId === targetEmployeeId) {
    throw new AuthError(
      `Forbidden: employees cannot ${actionLabel} their own offboarding case.`,
      403
    );
  }
}

const loadWorkspaceNameCached = cache(async (workspaceId: string) => {
  const ws = await prisma.workspaceSettings.findUnique({
    where: { id: workspaceId },
    select: { workspaceName: true },
  });
  return ws?.workspaceName || 'ArthoVista Workspace';
});

export async function requireHrContext(
  requiredPermission?: HrPermissionKey | HrPermissionKey[],
  workspaceId = DEFAULT_HR_WORKSPACE_ID
): Promise<{
  user: AuthUser;
  context: HrAccessContextDTO;
}> {
  const user = await requireAuth();
  const decision = resolveHrAuthorizationForUser(user, workspaceId);
  if (!decision.authorized) {
    throw new AuthError(decision.message, 403);
  }

  if (requiredPermission) {
    const allowedList = Array.isArray(requiredPermission)
      ? requiredPermission
      : [requiredPermission];
    const hasMatch = allowedList.some(
      (reqPerm) =>
        decision.grantedPermissions.includes(reqPerm) ||
        (reqPerm.startsWith('hr.documents.') &&
          decision.grantedPermissions.includes('hr.documents.manage'))
    );
    if (!hasMatch) {
      throw new AuthError(
        `Forbidden: missing required HR permission (${allowedList.join(' or ')}).`,
        403
      );
    }
  }

  const workspaceName = await loadWorkspaceNameCached(workspaceId);

  return {
    user,
    context: buildHrAccessContext(
      user,
      decision.grantedPermissions,
      workspaceId,
      workspaceName
    ),
  };
}

/**
 * Pure authorization check for employee self-service vs. HR document access.
 * - Employees may ONLY view/download their own HR_AND_EMPLOYEE documents.
 * - HR document readers require explicit `hr.view` + document permissions.
 */
export function canUserReadEmployeeDocument(
  user: Pick<
    AuthUser,
    'id' | 'workspaceId' | 'status' | 'deletedAt' | 'isAdmin' | 'roleName' | 'permissions'
  >,
  doc: {
    workspaceId: string;
    employeeId: string;
    visibility: 'HR_AND_EMPLOYEE' | 'HR_ONLY' | string;
  }
): boolean {
  if (user.status !== 'ACTIVE' || user.deletedAt !== null) return false;
  if (doc.workspaceId !== user.workspaceId) return false;

  if (user.isAdmin || user.roleName === 'ADMIN') return true;

  const hasHrRead =
    user.permissions.includes('hr.view') &&
    HR_DOCUMENT_ACCESS_KEYS.some((k) => user.permissions.includes(k));

  if (hasHrRead) return true;

  return doc.employeeId === user.id && doc.visibility === 'HR_AND_EMPLOYEE';
}

export function canUserUploadSelfDocument(
  user: Pick<
    AuthUser,
    'id' | 'workspaceId' | 'status' | 'deletedAt' | 'permissions'
  >
): boolean {
  if (user.status !== 'ACTIVE' || user.deletedAt !== null) return false;
  return (
    user.permissions.includes('hr.documents.upload') ||
    user.permissions.includes('hr.documents.manage')
  );
}

export const resolveOptionalHrContextForCurrentUser = cache(
  async (
    workspaceId = DEFAULT_HR_WORKSPACE_ID
  ): Promise<{
    user: AuthUser | null;
    context: HrAccessContextDTO | null;
    deniedReason: string | null;
    isMainAdmin: boolean;
  }> => {
    try {
      const user = await requireAuth();
      const decision = resolveHrAuthorizationForUser(user, workspaceId);
      if (!decision.authorized) {
        return {
          user,
          context: null,
          deniedReason: decision.message,
          isMainAdmin: Boolean(user.isAdmin || user.roleName === 'ADMIN'),
        };
      }

      const workspaceSettings = await prisma.workspaceSettings.findUnique({
        where: { id: workspaceId },
        select: { workspaceName: true },
      });

      return {
        user,
        context: buildHrAccessContext(
          user,
          decision.grantedPermissions,
          workspaceId,
          workspaceSettings?.workspaceName || 'ArthoVista Workspace'
        ),
        deniedReason: null,
        isMainAdmin: Boolean(user.isAdmin || user.roleName === 'ADMIN'),
      };
    } catch (err) {
      if (err instanceof AuthError && err.status === 401) {
        return {
          user: null,
          context: null,
          deniedReason: 'UNAUTHENTICATED',
          isMainAdmin: false,
        };
      }
      throw err;
    }
  }
);
