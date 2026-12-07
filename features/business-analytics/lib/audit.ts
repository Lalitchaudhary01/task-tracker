import { recordAuditLog } from '@/lib/audit';
import { runAfterResponseSafely } from '@/lib/server-after';
import type { AuthUser } from '@/lib/rbac';
import type { AnalyticsPortalPermissionKey } from '../types';

export interface AnalyticsAuditInput {
  actor: Pick<AuthUser, 'id' | 'name' | 'email' | 'roleName'>;
  workspaceId: string;
  action:
    | 'analytics.portal.context_viewed'
    | 'analytics.overview.foundation_viewed'
    | 'analytics.data_sources.inventoried'
    | 'analytics.settings.foundation_viewed'
    | 'analytics.date_range.resolved'
    | 'analytics.executive_dashboard.viewed'
    | 'analytics.executive_kpis.viewed'
    | 'analytics.revenue_trend.viewed'
    | 'analytics.client_overview.viewed'
    | 'analytics.project_task_overview.viewed'
    | 'analytics.employee_overview.viewed'
    | 'analytics.operational_alerts.viewed'
    | 'analytics.revenue_dashboard.viewed'
    | 'analytics.collections_dashboard.viewed'
    | 'analytics.revenue_collections.exported'
    | 'analytics.sales_dashboard.viewed'
    | 'analytics.employee_dashboard.viewed'
    | 'analytics.employee_detail.viewed'
    | 'analytics.sales_employee.exported'
    | 'analytics.service_dashboard.viewed'
    | 'analytics.operations_dashboard.viewed'
    | 'analytics.service_operations.exported'
    | 'analytics.marketing_dashboard.viewed'
    | 'analytics.partner_dashboard.viewed'
    | 'analytics.marketing_partner.exported'
    | 'analytics.mis_report.executed'
    | 'analytics.mis_report.exported'
    | 'analytics.custom_report.previewed'
    | 'analytics.custom_report.saved'
    | 'analytics.custom_report.deleted'
    | 'analytics.custom_report.exported'
    | 'analytics.goals_dashboard.viewed'
    | 'analytics.goal.created'
    | 'analytics.goal.updated'
    | 'analytics.goal.cancelled'
    | 'analytics.goals.exported'
    | 'analytics.scheduled_reports.viewed'
    | 'analytics.scheduled_report.created'
    | 'analytics.scheduled_report.updated'
    | 'analytics.scheduled_report.paused'
    | 'analytics.scheduled_report.resumed'
    | 'analytics.scheduled_report.cancelled'
    | 'analytics.scheduled_report.executed'
    | 'analytics.scheduled_report.retried'
    | 'analytics.access.denied';
  targetId?: string;
  targetLabel?: string;
  requiredPermission?: AnalyticsPortalPermissionKey;
  details?: Record<string, unknown>;
}

export async function recordAnalyticsAuditEvent(
  input: AnalyticsAuditInput
): Promise<void> {
  await runAfterResponseSafely(`ba:audit:${input.action}`, () =>
    recordAuditLog({
      actor: input.actor,
      action: input.action,
      targetType: 'BUSINESS_ANALYTICS',
      targetId: input.targetId ?? input.workspaceId,
      targetLabel: input.targetLabel ?? input.action,
      metadata: {
        workspaceId: input.workspaceId,
        ...(input.requiredPermission
          ? { requiredPermission: input.requiredPermission }
          : {}),
        ...(input.details ?? {}),
      },
    })
  );
}
