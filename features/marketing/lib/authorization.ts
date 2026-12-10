import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { AuthError, requireAuth, type AuthUser } from '@/lib/rbac';
import { MARKETING_PERMISSION_KEYS } from '@/lib/permissions-catalog';
import type {
  MarketingPermissionKey,
  MarketingPortalContextDTO,
} from '../types';
import { hasMarketingPermission } from './permissions-client';

export { hasMarketingPermission };

export const MARKETING_PORTAL_PERMISSION_LIST =
  MARKETING_PERMISSION_KEYS as MarketingPermissionKey[];

const MARKETING_PERMISSION_SET = new Set<MarketingPermissionKey>(
  MARKETING_PORTAL_PERMISSION_LIST
);

export type MarketingAuthDecision =
  | {
      authorized: true;
      grantedPermissions: MarketingPermissionKey[];
    }
  | {
      authorized: false;
      reason: 'ACCOUNT_INACTIVE' | 'WORKSPACE_MISMATCH' | 'NO_MARKETING_ACCESS';
      message: string;
    };

export function resolveMarketingAuthorizationForUser(
  user: Pick<
    AuthUser,
    | 'id'
    | 'workspaceId'
    | 'status'
    | 'deletedAt'
    | 'isAdmin'
    | 'roleName'
    | 'permissions'
  >,
  workspaceId = user.workspaceId
): MarketingAuthDecision {
  if (user.status !== 'ACTIVE' || user.deletedAt !== null) {
    return {
      authorized: false,
      reason: 'ACCOUNT_INACTIVE',
      message: 'Forbidden: Inactive or deleted accounts cannot access the Marketing Portal.',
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
      grantedPermissions: [...MARKETING_PORTAL_PERMISSION_LIST],
    };
  }

  const granted = user.permissions.filter((p): p is MarketingPermissionKey =>
    MARKETING_PERMISSION_SET.has(p as MarketingPermissionKey)
  );

  if (!granted.includes('marketing.portal.view')) {
    return {
      authorized: false,
      reason: 'NO_MARKETING_ACCESS',
      message:
        'Forbidden: Your role does not include Marketing Portal access (marketing.portal.view). Ask a Workspace Admin to assign Marketing permissions.',
    };
  }

  return {
    authorized: true,
    grantedPermissions: Array.from(new Set(granted)),
  };
}

export const resolveOptionalMarketingContextForCurrentUser = cache(
  async (): Promise<{
    user: AuthUser | null;
    context: MarketingPortalContextDTO | null;
    deniedReason: string | null;
  }> => {
    const user = await requireAuth();
    if (!user) {
      return { user: null, context: null, deniedReason: null };
    }

    const decision = resolveMarketingAuthorizationForUser(user, user.workspaceId);
    if (!decision.authorized) {
      return {
        user,
        context: null,
        deniedReason: decision.message,
      };
    }

    const ws = await prisma.workspaceSettings.findUnique({
      where: { id: user.workspaceId },
      select: { workspaceName: true },
    });

    return {
      user,
      context: {
        workspaceId: user.workspaceId,
        workspaceName: ws?.workspaceName ?? 'ArthoVista Workspace',
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        userInitials: user.initials,
        avatarColor: user.avatarColor,
        roleName: user.roleName,
        isAdmin: Boolean(user.isAdmin || user.roleName === 'ADMIN'),
        grantedPermissions: decision.grantedPermissions,
        currency: 'INR',
      },
      deniedReason: null,
    };
  }
);

export async function requireMarketingPermission(
  required: MarketingPermissionKey
): Promise<{ user: AuthUser; context: MarketingPortalContextDTO }> {
  const { user, context, deniedReason } =
    await resolveOptionalMarketingContextForCurrentUser();

  if (!user) {
    throw new AuthError('Unauthorized: Please sign in first.', 401);
  }
  if (!context) {
    throw new AuthError(
      deniedReason || 'Forbidden: Marketing Portal access denied.',
      403
    );
  }
  if (!hasMarketingPermission(context, required)) {
    throw new AuthError(
      `Forbidden: Missing required Marketing permission (${required}).`,
      403
    );
  }
  return { user, context };
}

export async function authorizeMarketingPageSection(
  required: MarketingPermissionKey
): Promise<
  | { status: 'UNAUTHENTICATED' }
  | { status: 'FORBIDDEN_PORTAL'; reason: string }
  | {
      status: 'FORBIDDEN_SECTION';
      requiredPermission: MarketingPermissionKey;
      context: MarketingPortalContextDTO;
    }
  | { status: 'AUTHORIZED'; user: AuthUser; context: MarketingPortalContextDTO }
> {
  const { user, context, deniedReason } =
    await resolveOptionalMarketingContextForCurrentUser();

  if (!user) return { status: 'UNAUTHENTICATED' };
  if (!context) {
    return {
      status: 'FORBIDDEN_PORTAL',
      reason:
        deniedReason ||
        'Your role does not include Marketing Portal access (marketing.portal.view).',
    };
  }
  if (!hasMarketingPermission(context, required)) {
    return {
      status: 'FORBIDDEN_SECTION',
      requiredPermission: required,
      context,
    };
  }
  return { status: 'AUTHORIZED', user, context };
}
