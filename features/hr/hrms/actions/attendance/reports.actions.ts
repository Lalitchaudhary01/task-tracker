'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import { recordAuditLog } from '@/lib/audit';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import {
  buildLeaveSummaryExport,
  buildMonthlyAttendanceExport,
  generateHrmsMonthlyReport,
} from '../../services/reports/reports.service';
import { listHrmsDepartmentsLite } from '../../services/shared.service';
import type { HrmsMonthlyReportDTO } from '../../types';

export async function getHrmsMonthlyReportAction(params: {
  monthKey: string;
  departmentId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    report: HrmsMonthlyReportDTO;
    departments: Array<{ id: string; name: string }>;
  }>
> {
  try {
    const { context } = await requireHrContext([
      'hr.reports.view',
      'hr.reports.export',
    ]);
    const [report, departments] = await Promise.all([
      generateHrmsMonthlyReport({
        workspaceId: context.workspaceId,
        monthKey: params.monthKey,
        departmentId: params.departmentId,
        search: params.search,
        page: params.page,
        pageSize: params.pageSize,
      }),
      listHrmsDepartmentsLite(context.workspaceId),
    ]);
    return { ok: true, data: { report, departments } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to generate HRMS report.'),
    };
  }
}

export async function exportHrmsReportAction(params: {
  monthKey: string;
  departmentId?: string;
  search?: string;
  reportType: 'attendance' | 'leaves';
  format: 'csv' | 'excel';
}): Promise<
  ActionResult<{ content: string; fileName: string; mimeType: string }>
> {
  try {
    const { user, context } = await requireHrContext('hr.reports.export');
    const report = await generateHrmsMonthlyReport({
      workspaceId: context.workspaceId,
      monthKey: params.monthKey,
      departmentId: params.departmentId,
      search: params.search,
      includeAllForExport: true,
    });

    const exported =
      params.reportType === 'leaves'
        ? buildLeaveSummaryExport(report, params.format)
        : buildMonthlyAttendanceExport(report, params.format);

    await recordAuditLog({
      actor: user,
      action: 'HRMS_REPORT_EXPORTED',
      targetType: 'HRMS_SETTINGS',
      targetId: `${context.workspaceId}:${params.monthKey}`,
      targetLabel: `HRMS ${params.reportType} report (${params.monthKey}, ${params.format})`,
      metadata: {
        reportType: params.reportType,
        format: params.format,
        departmentId: params.departmentId ?? null,
      },
    });

    return { ok: true, data: exported };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to export HRMS report.'),
    };
  }
}
