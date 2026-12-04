import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import type { FinanceExportRequestInput } from '../schemas/finance-report.schema';
import type { FinanceAccessContextDTO, FinanceProfileDTO } from '../types';
import { buildMinimalPdfBuffer } from './contract-document.service';
import { loadFinanceReportsData } from './finance-report.service';

const FORMULA_PREFIX = /^[\s]*[=+\-@\t\r]/;

function sanitizeExcelCellValue(
  raw: string | number | boolean | null | undefined
): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  if (FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildSafeExcelXmlSpreadsheet(
  worksheetName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const safeSheet = worksheetName.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 30) || 'Report';
  const rowXml = [headers, ...rows]
    .map((cells) => {
      const cellXml = cells
        .map(
          (c) =>
            `<Cell><Data ss:Type="String">${sanitizeExcelCellValue(c)}</Data></Cell>`
        )
        .join('');
      return `<Row>${cellXml}</Row>`;
    })
    .join('\n');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${safeSheet}">
  <Table>
   ${rowXml}
  </Table>
 </Worksheet>
</Workbook>`;
}

export async function generateFinanceReportExport(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: FinanceExportRequestInput
): Promise<{
  fileName: string;
  mimeType: string;
  contentBase64: string;
  rowCount: number;
}> {
  if (!context.capabilities.includes('finance.reports.export')) {
    throw new AuthError(
      'Forbidden: You do not have permission to export Finance reports.',
      403
    );
  }

  if (
    input.dataset === 'SENSITIVE_FULL_LEDGER' &&
    !context.capabilities.includes('finance.reports.viewSensitive')
  ) {
    throw new AuthError(
      'Forbidden: Sensitive financial ledger export requires finance.reports.viewSensitive capability.',
      403
    );
  }

  const report = await loadFinanceReportsData(context, profile, {
    workspaceId: context.workspaceId,
    preset: input.preset,
    fromDate: input.fromDate,
    toDate: input.toDate,
    granularity: input.granularity,
    category: 'OVERVIEW',
    clientId: input.clientId,
    projectId: input.projectId,
    page: 1,
    pageSize: 100,
  });

  let headers: string[] = [];
  let rows: Array<Array<string | number>> = [];
  let title = 'ArthoVista Financial Report';

  switch (input.dataset) {
    case 'CLIENT_STATEMENT':
      title = 'Client-Wise Financial Statement';
      headers = [
        'Client Code',
        'Client Name',
        'Contract Value',
        'Scheduled Deal Value',
        'Gross Verified Collected',
        'Refunds Processed',
        'Net Received',
        'Outstanding Balance',
        'Overdue Balance',
        'Overdue Installments',
      ];
      rows = report.clientReports.map((c) => [
        c.clientCode,
        c.clientName,
        c.contractValueDisplay,
        c.scheduledValueDisplay,
        c.grossCollectedDisplay,
        c.refundsProcessedDisplay,
        c.netReceivedDisplay,
        c.outstandingDisplay,
        c.overdueDisplay,
        c.overdueInstallmentsCount,
      ]);
      break;

    case 'PROJECT_STATEMENT':
      title = 'Project-Wise Financial & Milestone Statement';
      headers = [
        'Project Code',
        'Project Name',
        'Status',
        'Contract Value',
        'Scheduled Value',
        'Net Received',
        'Outstanding Balance',
        'Milestones Released',
        'Milestones Total',
        'Milestones On Hold',
      ];
      rows = report.projectReports.map((p) => [
        p.projectCode,
        p.projectName,
        p.projectStatus,
        p.contractValueDisplay,
        p.scheduledValueDisplay,
        p.netReceivedDisplay,
        p.outstandingDisplay,
        p.milestonesReleased,
        p.milestonesTotal,
        p.milestonesOnHold,
      ]);
      break;

    case 'OUTSTANDING_OVERDUE':
      title = 'Client Outstanding & Overdue Receivables Report';
      headers = [
        'Client Code',
        'Client Name',
        'Scheduled Deal Value',
        'Net Received',
        'Total Outstanding',
        'Total Overdue',
        'Overdue Installment Count',
      ];
      rows = report.clientReports
        .filter((c) => c.outstandingPaise > 0)
        .map((c) => [
          c.clientCode,
          c.clientName,
          c.scheduledValueDisplay,
          c.netReceivedDisplay,
          c.outstandingDisplay,
          c.overdueDisplay,
          c.overdueInstallmentsCount,
        ]);
      break;

    case 'PAYMENT_HISTORY':
    case 'SENSITIVE_FULL_LEDGER':
      title =
        input.dataset === 'SENSITIVE_FULL_LEDGER'
          ? 'Sensitive Audited Full Ledger Report'
          : 'Verified Payment & Refund History';
      headers = [
        'Date',
        'Reference',
        'Source',
        'Method',
        'Client',
        'Schedule Ref',
        'Installment Ref',
        'Amount',
        'Status',
      ];
      rows = report.ledgerRows.map((l) => [
        l.date,
        l.reference,
        l.source,
        l.method,
        l.clientName,
        l.scheduleReference,
        l.installmentReference,
        l.amountDisplay,
        l.status,
      ]);
      break;

    case 'SUMMARY':
    default:
      title = 'Executive Financial Summary';
      headers = ['Metric', 'Value'];
      rows = [
        ['Date Window', `${report.appliedFilter.fromDate} to ${report.appliedFilter.toDate}`],
        ['Total Contract Value (Active/Approved/Draft)', report.kpis.totalContractValueDisplay],
        ['Total Scheduled Deal Value', report.kpis.totalScheduledValueDisplay],
        ['Gross Collections (Manual Verified + Gateway Captured)', report.kpis.grossCollectedDisplay],
        ['Manual Verified Receipts', report.kpis.manualVerifiedDisplay],
        ['Razorpay Captured Payments', report.kpis.gatewayCapturedDisplay],
        ['Processed Refunds', report.kpis.refundsProcessedDisplay],
        ['Net Collections Received', report.kpis.netReceivedDisplay],
        ['Outstanding Receivables', report.kpis.outstandingDisplay],
        ['Overdue Receivables', report.kpis.overdueDisplay],
        ['Pending Manual Verification', `${report.kpis.pendingVerificationDisplay} (${report.kpis.pendingVerificationCount})`],
      ];
      break;
  }

  const stamp = `${report.appliedFilter.fromDate}_to_${report.appliedFilter.toDate}`;
  let fileName = `arthovista-${input.dataset.toLowerCase()}-${stamp}`;
  let mimeType = 'text/csv;charset=utf-8';
  let fileBuffer: Buffer;

  if (input.format === 'CSV') {
    fileName += '.csv';
    const csvStr = buildSafeCsv(headers, rows);
    fileBuffer = Buffer.from(csvStr, 'utf8');
  } else if (input.format === 'EXCEL_XLS') {
    fileName += '.xls';
    mimeType = 'application/vnd.ms-excel;charset=utf-8';
    const xmlStr = buildSafeExcelXmlSpreadsheet(input.dataset, headers, rows);
    fileBuffer = Buffer.from(xmlStr, 'utf8');
  } else {
    fileName += '.pdf';
    mimeType = 'application/pdf';
    const pdfLines = [
      `Workspace: ${profile.legalBusinessName}   |   Currency: ${profile.defaultCurrency}`,
      `Date Window: ${report.appliedFilter.fromDate} to ${report.appliedFilter.toDate}`,
      `Dataset: ${input.dataset}   |   Rows Included: ${rows.length}`,
      '',
      headers.join(' | '),
      '--------------------------------------------------------------------------------------',
      ...rows.slice(0, 120).map((r) => r.map(String).join(' | ')),
    ];
    fileBuffer = buildMinimalPdfBuffer({
      title,
      subtitle: `${profile.legalBusinessName} — Period ${report.appliedFilter.fromDate}..${report.appliedFilter.toDate}`,
      watermarkBanner: `FINANCE EXPORT (${input.format}) — GENERATED BY AUTHORIZED USER`,
      bodyLines: pdfLines,
    });
  }

  await recordAuditLog({
    actor,
    action: 'FINANCE_REPORT_EXPORTED',
    targetType: 'FINANCE_REPORT',
    targetId: input.dataset,
    targetLabel: fileName,
    metadata: {
      workspaceId: context.workspaceId,
      format: input.format,
      dataset: input.dataset,
      fromDate: report.appliedFilter.fromDate,
      toDate: report.appliedFilter.toDate,
      rowCount: rows.length,
    },
  });

  return {
    fileName,
    mimeType,
    contentBase64: fileBuffer.toString('base64'),
    rowCount: rows.length,
  };
}
