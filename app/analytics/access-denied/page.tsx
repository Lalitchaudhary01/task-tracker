import { AnalyticsAccessDeniedCard } from '@/features/business-analytics/components';

export default function AnalyticsAccessDeniedPage() {
  return (
    <AnalyticsAccessDeniedCard
      message="You do not have permission to open this Business Analytics & MIS section. Request the appropriate analytics.* role permission from a Workspace Admin."
      backHref="/analytics"
      backLabel="Back to Analytics Portal"
    />
  );
}
