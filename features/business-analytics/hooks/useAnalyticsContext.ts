'use client';

import { useMemo } from 'react';
import { ANALYTICS_PORTAL_ROUTES } from '../constants';
import type {
  AnalyticsPortalAccessContextDTO,
  AnalyticsPortalPermissionKey,
  AnalyticsRouteItem,
} from '../types';

export function useAnalyticsContext(
  context: AnalyticsPortalAccessContextDTO,
  pathname: string
) {
  return useMemo(() => {
    const permissionSet = new Set<AnalyticsPortalPermissionKey>(
      context.grantedPermissions
    );

    const authorizedRoutes: AnalyticsRouteItem[] = ANALYTICS_PORTAL_ROUTES.filter(
      (route) => permissionSet.has(route.requiredPermission)
    );

    const activeRoute =
      ANALYTICS_PORTAL_ROUTES.find((route) =>
        route.href === '/analytics'
          ? pathname === '/analytics'
          : pathname === route.href || pathname.startsWith(`${route.href}/`)
      ) ?? null;

    const sectionAllowed = activeRoute
      ? permissionSet.has(activeRoute.requiredPermission)
      : true;

    const hasPermission = (perm: AnalyticsPortalPermissionKey) =>
      permissionSet.has(perm);

    return {
      authorizedRoutes,
      activeRoute,
      sectionAllowed,
      hasPermission,
    };
  }, [context.grantedPermissions, pathname]);
}
