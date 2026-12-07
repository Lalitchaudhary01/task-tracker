import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import {
  AnalyticsAccessDeniedCard,
  AnalyticsSectionPlaceholder,
} from '@/features/business-analytics/components';
import { ANALYTICS_PORTAL_ROUTES } from '@/features/business-analytics/constants';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import { ANALYTICS_DATA_SOURCE_CATALOG } from '@/features/business-analytics/services';
import type {
  AnalyticsDomainKey,
  AnalyticsPortalPermissionKey,
} from '@/features/business-analytics/types';

async function GuardedPlaceholderInner({
  href,
  requiredPermission,
  domains = [],
}: {
  href: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  domains?: AnalyticsDomainKey[];
}) {
  const decision = await authorizeAnalyticsPageSection(requiredPermission);

  if (decision.status === 'UNAUTHENTICATED') {
    redirect(`/login?next=${encodeURIComponent(href)}`);
  }

  if (decision.status === 'FORBIDDEN_PORTAL') {
    return (
      <AnalyticsAccessDeniedCard
        message={decision.deniedReason}
        requiredPermission="analytics.portal.view"
        isMainAdmin={decision.isMainAdmin}
        backHref="/dashboard"
      />
    );
  }

  if (decision.status === 'FORBIDDEN_SECTION') {
    return (
      <AnalyticsAccessDeniedCard
        message={decision.message}
        requiredPermission={decision.requiredPermission}
        isMainAdmin={decision.context.isMainAdmin}
        backHref="/analytics"
        backLabel="Back to Analytics Portal"
      />
    );
  }

  const route =
    ANALYTICS_PORTAL_ROUTES.find((r) => r.href === href) ??
    ANALYTICS_PORTAL_ROUTES[0];
  const domainSet = new Set(domains);
  const mappedSources =
    domains.length > 0
      ? ANALYTICS_DATA_SOURCE_CATALOG.filter((s) => domainSet.has(s.domain)).map(
          (s) => ({ ...s })
        )
      : [];

  return (
    <AnalyticsSectionPlaceholder route={route} mappedSources={mappedSources} />
  );
}

export function AnalyticsGuardedPlaceholderPage({
  href,
  requiredPermission,
  domains = [],
}: {
  href: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  domains?: AnalyticsDomainKey[];
}) {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <GuardedPlaceholderInner
        href={href}
        requiredPermission={requiredPermission}
        domains={domains}
      />
    </Suspense>
  );
}
