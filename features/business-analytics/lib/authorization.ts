import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { AuthError, requireAuth, type AuthUser } from '@/lib/rbac';
import { ANALYTICS_PORTAL_PERMISSION_KEYS } from '../constants';
import type {
  AnalyticsConfidentialBoundaries,
  AnalyticsPortalAccessContextDTO,
  AnalyticsPortalPermissionKey,
} from '../types';

const ANALYTICS_PERMISSION_SET = new Set<AnalyticsPortalPermissionKey>(
  ANALYTICS_PORTAL_PERMISSION_KEYS
);

export type AnalyticsPortalAuthorizationDecision =
  | {
      authorized: true;
      grantedPermissions: AnalyticsPortalPermissionKey[];
    }
  | {
      authorized: false;
      reason: 'ACCOUNT_INACTIVE' | 'WORKSPACE_MISMATCH' | 'NO_ANALYTICS_ACCESS';
      message: string;
    };

/**
 * Resolves Business Analytics & MIS Portal authorization:
 * - Only ACTIVE, non-deleted users within the matching workspace are eligible.
 * - Workspace ADMIN (`isAdmin` / `roleName === 'ADMIN'`) retains Admin Oversight
 *   for analytics.* routes inside their workspace (while still honoring explicit HR/Vault boundaries).
 * - Non-Admin accounts require explicit `analytics.portal.view` + section `analytics.*`
 *   permissions assigned via Roles & Permissions. Legacy `analytics.view` / `analytics.team_view`
 *   alone do NOT grant access to the standalone MIS portal.
 */
export function resolveAnalyticsPortalAuthorizationForUser(
  user: Pick<
    AuthUser,
    'id' | 'workspaceId' | 'status' | 'deletedAt' | 'isAdmin' | 'roleName' | 'permissions'
  >,
  workspaceId = user.workspaceId
): AnalyticsPortalAuthorizationDecision {
  if (user.status !== 'ACTIVE' || user.deletedAt !== null) {
    return {
      authorized: false,
      reason: 'ACCOUNT_INACTIVE',
      message:
        'Forbidden: Inactive or deleted accounts cannot access Business Analytics & MIS.',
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
      grantedPermissions: [...ANALYTICS_PORTAL_PERMISSION_KEYS],
    };
  }

  const granted = user.permissions.filter(
    (p): p is AnalyticsPortalPermissionKey =>
      ANALYTICS_PERMISSION_SET.has(p as AnalyticsPortalPermissionKey)
  );

  if (!granted.includes('analytics.portal.view')) {
    return {
      authorized: false,
      reason: 'NO_ANALYTICS_ACCESS',
      message:
        'Forbidden: Your role does not include Business Analytics & MIS Portal access (analytics.portal.view).',
    };
  }

  return {
    authorized: true,
    grantedPermissions: Array.from(new Set(granted)),
  };
}

export function resolveConfidentialBoundaries(
  user: Pick<AuthUser, 'permissions'>,
  grantedPermissions: AnalyticsPortalPermissionKey[]
): AnalyticsConfidentialBoundaries {
  const hrPerms = new Set(user.permissions);
  return {
    canReadSalaryDocuments:
      hrPerms.has('hr.documents.view') || hrPerms.has('hr.documents.manage'),
    canReadOffboardingReasons:
      hrPerms.has('hr.offboarding.view') || hrPerms.has('hr.offboarding.manage'),
    canReadVaultSecrets: false,
    canExportReports: grantedPermissions.includes('analytics.reports.export'),
  };
}

export function buildAnalyticsPortalAccessContext(
  user: AuthUser,
  grantedPermissions: AnalyticsPortalPermissionKey[],
  workspaceId: string,
  workspaceName: string
): AnalyticsPortalAccessContextDTO {
  return {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    userInitials: user.initials,
    avatarColor: user.avatarColor,
    workspaceId,
    workspaceName,
    systemRole: user.roleName,
    roleTitle: user.roleTitle,
    isMainAdmin: Boolean(user.isAdmin || user.roleName === 'ADMIN'),
    grantedPermissions,
    confidentialBoundaries: resolveConfidentialBoundaries(user, grantedPermissions),
  };
}

export async function requireAnalyticsPortalPermission(
  requiredPermission?: AnalyticsPortalPermissionKey | AnalyticsPortalPermissionKey[],
  requestedWorkspaceId?: string
): Promise<{
  user: AuthUser;
  grantedPermissions: AnalyticsPortalPermissionKey[];
}> {
  const user = await requireAuth();
  const targetWorkspaceId = requestedWorkspaceId ?? user.workspaceId;
  const decision = resolveAnalyticsPortalAuthorizationForUser(user, targetWorkspaceId);

  if (!decision.authorized) {
    throw new AuthError(decision.message, 403);
  }

  if (requiredPermission) {
    const allowedList = Array.isArray(requiredPermission)
      ? requiredPermission
      : [requiredPermission];
    const hasMatch = allowedList.some((perm) =>
      decision.grantedPermissions.includes(perm)
    );
    if (!hasMatch) {
      throw new AuthError(
        `Forbidden: missing Business Analytics permission (${allowedList.join(' or ')}).`,
        403
      );
    }
  }

  return {
    user,
    grantedPermissions: decision.grantedPermissions,
  };
}

export const resolveOptionalAnalyticsContextForCurrentUser = cache(
  async (): Promise<{
    user: AuthUser | null;
    context: AnalyticsPortalAccessContextDTO | null;
    deniedReason: string | null;
    isMainAdmin: boolean;
  }> => {
    let user: AuthUser;
    try {
      user = await requireAuth();
    } catch {
      return {
        user: null,
        context: null,
        deniedReason: null,
        isMainAdmin: false,
      };
    }

    const isMainAdmin = Boolean(user.isAdmin || user.roleName === 'ADMIN');
    const decision = resolveAnalyticsPortalAuthorizationForUser(
      user,
      user.workspaceId
    );
    if (!decision.authorized) {
      return {
        user,
        context: null,
        deniedReason: decision.message,
        isMainAdmin,
      };
    }

    const ws = await prisma.workspaceSettings.findUnique({
      where: { id: user.workspaceId },
      select: { workspaceName: true },
    });

    return {
      user,
      context: buildAnalyticsPortalAccessContext(
        user,
        decision.grantedPermissions,
        user.workspaceId,
        ws?.workspaceName || 'ArthoVista Workspace'
      ),
      deniedReason: null,
      isMainAdmin,
    };
  }
);

export type AnalyticsSectionPageAuthResult =
  | {
      status: 'UNAUTHENTICATED';
    }
  | {
      status: 'FORBIDDEN_PORTAL';
      deniedReason: string;
      isMainAdmin: boolean;
    }
  | {
      status: 'FORBIDDEN_SECTION';
      context: AnalyticsPortalAccessContextDTO;
      requiredPermission: AnalyticsPortalPermissionKey;
      message: string;
    }
  | {
      status: 'AUTHORIZED';
      user: AuthUser;
      context: AnalyticsPortalAccessContextDTO;
    };

/**
 * Pure decision helper testable without Next.js cookies/redirect runtime.
 */
export function evaluateSectionAuthorizationDecision(
  portalState: {
    user: AuthUser | null;
    context: AnalyticsPortalAccessContextDTO | null;
    deniedReason: string | null;
    isMainAdmin: boolean;
  },
  requiredPermission: AnalyticsPortalPermissionKey
): AnalyticsSectionPageAuthResult {
  if (!portalState.user) {
    return { status: 'UNAUTHENTICATED' };
  }

  if (!portalState.context) {
    return {
      status: 'FORBIDDEN_PORTAL',
      deniedReason:
        portalState.deniedReason ||
        'Forbidden: Business Analytics & MIS Portal access is restricted.',
      isMainAdmin: portalState.isMainAdmin,
    };
  }

  if (!portalState.context.grantedPermissions.includes(requiredPermission)) {
    return {
      status: 'FORBIDDEN_SECTION',
      context: portalState.context,
      requiredPermission,
      message: `Forbidden: Your role does not include "${requiredPermission}" required for this Business Analytics section.`,
    };
  }

  return {
    status: 'AUTHORIZED',
    user: portalState.user,
    context: portalState.context,
  };
}

export async function authorizeAnalyticsPageSection(
  requiredPermission: AnalyticsPortalPermissionKey
): Promise<AnalyticsSectionPageAuthResult> {
  const portalState = await resolveOptionalAnalyticsContextForCurrentUser();
  return evaluateSectionAuthorizationDecision(portalState, requiredPermission);
}
