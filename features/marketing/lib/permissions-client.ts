import type {
  MarketingPermissionKey,
  MarketingPortalContextDTO,
} from '../types';

export function hasMarketingPermission(
  context: MarketingPortalContextDTO,
  required: MarketingPermissionKey
): boolean {
  return context.isAdmin || context.grantedPermissions.includes(required);
}
