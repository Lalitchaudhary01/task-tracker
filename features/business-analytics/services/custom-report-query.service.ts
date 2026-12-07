import { prisma } from '@/lib/prisma';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { paiseToDecimalString } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsPortalContextDTO,
  CustomReportDataSourceSpecDTO,
  CustomReportDefinitionDTO,
  CustomReportFieldSpecDTO,
  CustomReportFilterInput,
  CustomReportPreviewResultDTO,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { getAuthorizedSourceSpec } from './custom-report-registry.service';
import {
  decimalToPaiseSafe,
  toIsoDateInTimezone,
} from './executive-calculations.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';

export type SafeRawRecord = Record<string, string | number | boolean | null>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_CUSTOM_REPORT_SCAN_ROWS = 5000;

/**
 * Validates a custom report definition strictly against the server allowlist:
 * rejects unavailable data sources, unauthorized permissions, confidential/unknown fields,
 * invalid operators for field types, non-groupable groupings, and invalid aggregations.
 */
export function validateCustomReportDefinition(params: {
  definition: CustomReportDefinitionDTO;
  context: AnalyticsPortalContextDTO;
  hasFinancePortalAccess: boolean;
}): {
  sourceSpec: CustomReportDataSourceSpecDTO;
  fieldMap: Map<string, CustomReportFieldSpecDTO>;
} {
  const { definition, context, hasFinancePortalAccess } = params;

  const sourceSpec = getAuthorizedSourceSpec({
    context,
    hasFinancePortalAccess,
    dataSource: definition.dataSource,
  });

  if (!sourceSpec) {
    throw new AuthError('Invalid custom report data source.', 400);
  }
  if (!sourceSpec.available) {
    throw new AuthError(
      sourceSpec.unavailableReason ||
        `Data source "${sourceSpec.label}" is not implemented.`,
      400
    );
  }
  if (!sourceSpec.authorized) {
    throw new AuthError(
      `Forbidden: Missing required permissions for "${sourceSpec.label}".`,
      403
    );
  }

  const fieldMap = new Map(sourceSpec.fields.map((f) => [f.key, f]));

  for (const col of definition.columns) {
    if (!fieldMap.has(col)) {
      throw new AuthError(
        `Invalid or unauthorized column "${col}" for ${sourceSpec.label}.`,
        400
      );
    }
  }

  for (const flt of definition.filters) {
    const f = fieldMap.get(flt.field);
    if (!f) {
      throw new AuthError(
        `Invalid or unauthorized filter field "${flt.field}".`,
        400
      );
    }
    if (!f.supportedOperators.includes(flt.operator)) {
      throw new AuthError(
        `Operator "${flt.operator}" is not allowed for field "${f.label}" (${f.dataType}).`,
        400
      );
    }
    if (flt.operator === 'DATE_RANGE') {
      const start = String(flt.value ?? '');
      const end = String(flt.valueTo ?? '');
      if (!ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end) || start > end) {
        throw new AuthError(
          `Invalid DATE_RANGE bounds on "${f.label}". Use valid YYYY-MM-DD start <= end.`,
          400
        );
      }
    }
    if (
      (flt.operator === 'GT' || flt.operator === 'LT') &&
      (f.dataType === 'NUMBER' || f.dataType === 'CURRENCY_PAISE') &&
      Number.isNaN(Number(flt.value))
    ) {
      throw new AuthError(
        `Filter on numeric field "${f.label}" requires a valid numeric threshold.`,
        400
      );
    }
  }

  for (const gb of definition.groupBy) {
    const f = fieldMap.get(gb);
    if (!f) {
      throw new AuthError(`Invalid groupBy field "${gb}".`, 400);
    }
    if (!f.groupable) {
      throw new AuthError(`Field "${f.label}" cannot be grouped.`, 400);
    }
  }

  for (const agg of definition.aggregations) {
    if (agg.op !== 'COUNT') {
      const f = fieldMap.get(agg.field);
      if (!f || !f.aggregatable) {
        throw new AuthError(
          `Aggregation "${agg.op}" is restricted to numeric/currency fields (invalid on "${agg.field}").`,
          400
        );
      }
    } else if (agg.field !== 'id' && !fieldMap.has(agg.field)) {
      throw new AuthError(`Invalid COUNT field "${agg.field}".`, 400);
    }
  }

  if (definition.sortBy) {
    const validAggKeys = new Set(
      definition.aggregations.map(
        (a) => `${a.op.toLowerCase()}_${a.field}`
      )
    );
    if (
      !fieldMap.has(definition.sortBy) &&
      !validAggKeys.has(definition.sortBy) &&
      definition.sortBy !== 'rowCount'
    ) {
      throw new AuthError(
        `Invalid sortBy target "${definition.sortBy}".`,
        400
      );
    }
  }

  return { sourceSpec, fieldMap };
}

function matchesFilter(
  row: SafeRawRecord,
  flt: CustomReportFilterInput,
  fieldSpec: CustomReportFieldSpecDTO
): boolean {
  const raw = row[flt.field];
  const isEmpty = raw === null || raw === undefined || String(raw).trim() === '';

  switch (flt.operator) {
    case 'IS_EMPTY':
      return isEmpty;
    case 'IS_NOT_EMPTY':
      return !isEmpty;
    case 'EQUALS': {
      if (fieldSpec.dataType === 'BOOLEAN') {
        return Boolean(raw) === (flt.value === true || flt.value === 'true');
      }
      if (
        fieldSpec.dataType === 'NUMBER' ||
        fieldSpec.dataType === 'CURRENCY_PAISE'
      ) {
        return Number(raw ?? 0) === Number(flt.value ?? NaN);
      }
      return String(raw ?? '').toLowerCase() === String(flt.value ?? '').toLowerCase();
    }
    case 'NOT_EQUALS': {
      if (
        fieldSpec.dataType === 'NUMBER' ||
        fieldSpec.dataType === 'CURRENCY_PAISE'
      ) {
        return Number(raw ?? 0) !== Number(flt.value ?? NaN);
      }
      return String(raw ?? '').toLowerCase() !== String(flt.value ?? '').toLowerCase();
    }
    case 'CONTAINS': {
      const needle = String(flt.value ?? '').toLowerCase().trim();
      return String(raw ?? '').toLowerCase().includes(needle);
    }
    case 'IN': {
      const allowed = new Set((flt.values ?? []).map((v) => v.toLowerCase()));
      return allowed.has(String(raw ?? '').toLowerCase());
    }
    case 'GT': {
      if (fieldSpec.dataType === 'DATE') {
        return String(raw ?? '') > String(flt.value ?? '');
      }
      return Number(raw ?? 0) > Number(flt.value ?? 0);
    }
    case 'LT': {
      if (fieldSpec.dataType === 'DATE') {
        return !isEmpty && String(raw) < String(flt.value ?? '');
      }
      return Number(raw ?? 0) < Number(flt.value ?? 0);
    }
    case 'DATE_RANGE': {
      if (isEmpty) return false;
      const str = String(raw);
      return str >= String(flt.value ?? '') && str <= String(flt.valueTo ?? '');
    }
  }
}

function formatDisplayCell(
  val: string | number | boolean | null | undefined,
  dataType: string
): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (dataType === 'CURRENCY_PAISE') {
    return paiseToDecimalString(Number(val));
  }
  return val;
}

/**
 * Pure execution over normalized allowlisted workspace records.
 * Performs strict filtering, optional groupBy + aggregations, sorting, and server pagination.
 */
export function executeCustomReportOnRows(params: {
  definition: CustomReportDefinitionDTO;
  sourceSpec: CustomReportDataSourceSpecDTO;
  fieldMap: Map<string, CustomReportFieldSpecDTO>;
  rawRows: SafeRawRecord[];
  page: number;
  pageSize: number;
}): CustomReportPreviewResultDTO {
  const { definition, sourceSpec, fieldMap, rawRows, page, pageSize } = params;

  const filtered = rawRows.filter((row) =>
    definition.filters.every((flt) => {
      const spec = fieldMap.get(flt.field);
      return spec ? matchesFilter(row, flt, spec) : false;
    })
  );

  const isGrouped = definition.groupBy.length > 0;
  let outputColumns: CustomReportPreviewResultDTO['columns'] = [];
  let processedRows: SafeRawRecord[] = [];

  if (isGrouped) {
    for (const gb of definition.groupBy) {
      const f = fieldMap.get(gb)!;
      outputColumns.push({ key: f.key, label: f.label, dataType: f.dataType });
    }
    outputColumns.push({
      key: 'rowCount',
      label: 'Record Count',
      dataType: 'NUMBER',
    });
    for (const agg of definition.aggregations) {
      if (agg.op === 'COUNT' && agg.field === 'id') continue;
      const f = fieldMap.get(agg.field);
      const colKey = `${agg.op.toLowerCase()}_${agg.field}`;
      const opLabel = agg.op === 'AVG' ? 'Avg' : agg.op === 'SUM' ? 'Sum' : 'Count';
      outputColumns.push({
        key: colKey,
        label: `${opLabel} (${f?.label ?? agg.field})`,
        dataType: f?.dataType === 'CURRENCY_PAISE' ? 'CURRENCY_PAISE' : 'NUMBER',
      });
    }

    const groups = new Map<string, { keys: SafeRawRecord; items: SafeRawRecord[] }>();
    for (const row of filtered) {
      const keyTuple = definition.groupBy.map((g) => String(row[g] ?? 'Unassigned'));
      const compositeKey = keyTuple.join('::');
      const existing = groups.get(compositeKey);
      if (existing) {
        existing.items.push(row);
      } else {
        const keysObj: SafeRawRecord = {};
        for (const g of definition.groupBy) {
          keysObj[g] = row[g] ?? 'Unassigned';
        }
        groups.set(compositeKey, { keys: keysObj, items: [row] });
      }
    }

    processedRows = Array.from(groups.values()).map((grp) => {
      const out: SafeRawRecord = {
        ...grp.keys,
        rowCount: grp.items.length,
      };
      for (const agg of definition.aggregations) {
        if (agg.op === 'COUNT' && agg.field === 'id') continue;
        const colKey = `${agg.op.toLowerCase()}_${agg.field}`;
        if (agg.op === 'COUNT') {
          out[colKey] = grp.items.filter(
            (r) => r[agg.field] !== null && r[agg.field] !== undefined && r[agg.field] !== ''
          ).length;
        } else if (agg.op === 'SUM') {
          out[colKey] = grp.items.reduce(
            (acc, r) => acc + Number(r[agg.field] ?? 0),
            0
          );
        } else if (agg.op === 'AVG') {
          const sum = grp.items.reduce(
            (acc, r) => acc + Number(r[agg.field] ?? 0),
            0
          );
          out[colKey] =
            grp.items.length > 0
              ? Math.round((sum / grp.items.length) * 100) / 100
              : 0;
        }
      }
      return out;
    });
  } else {
    outputColumns = definition.columns.map((colKey) => {
      const f = fieldMap.get(colKey)!;
      return { key: f.key, label: f.label, dataType: f.dataType };
    });
    processedRows = filtered.map((row) => {
      const projected: SafeRawRecord = {};
      for (const col of outputColumns) {
        projected[col.key] = row[col.key] ?? null;
      }
      return projected;
    });
  }

  // Deterministic Sorting
  const sortField =
    definition.sortBy ??
    (isGrouped ? 'rowCount' : outputColumns[0]?.key);
  if (sortField) {
    const dir = definition.sortOrder === 'ASC' ? 1 : -1;
    processedRows.sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  const totalCount = processedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;

  const pageRows = processedRows.slice(start, start + pageSize).map((row) => {
    const formatted: SafeRawRecord = {};
    for (const col of outputColumns) {
      formatted[col.key] = formatDisplayCell(row[col.key], col.dataType);
    }
    return formatted;
  });

  return {
    dataSource: sourceSpec.key,
    columns: outputColumns,
    rows: pageRows,
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
    isGrouped,
    appliedFiltersCount: definition.filters.length,
    generatedAt: new Date().toISOString(),
  };
}

async function loadAllowlistedSourceRows(params: {
  workspaceId: string;
  timezone: string;
  dataSource: CustomReportDefinitionDTO['dataSource'];
  hasFinancePortalAccess: boolean;
}): Promise<SafeRawRecord[]> {
  const { workspaceId, timezone, dataSource, hasFinancePortalAccess } = params;

  switch (dataSource) {
    case 'CLIENTS': {
      const rows = await prisma.driveClient.findMany({
        where: { workspaceId },
        select: {
          code: true,
          name: true,
          industry: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        code: r.code,
        name: r.name,
        industry: r.industry || 'Unspecified',
        status: r.status,
        createdDate: toIsoDateInTimezone(r.createdAt, timezone),
      }));
    }

    case 'REVENUE_SCHEDULES': {
      const rows = await prisma.paymentSchedule.findMany({
        where: { workspaceId },
        select: {
          scheduleReference: true,
          client: { select: { name: true } },
          project: { select: { name: true } },
          serviceName: true,
          status: true,
          totalAmount: true,
          activatedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        scheduleReference: r.scheduleReference,
        clientName: r.client.name,
        projectName: r.project?.name ?? 'Unlinked',
        serviceName: r.serviceName || 'Unspecified',
        status: r.status,
        totalAmountPaise: decimalToPaiseSafe(r.totalAmount),
        bookedDate: toIsoDateInTimezone(r.activatedAt ?? r.createdAt, timezone),
      }));
    }

    case 'COLLECTIONS_INSTALLMENTS': {
      const rows = await prisma.paymentInstallment.findMany({
        where: { workspaceId },
        select: {
          installmentReference: true,
          paymentSchedule: { select: { scheduleReference: true } },
          client: { select: { name: true } },
          dueDate: true,
          status: true,
          amount: true,
          activeDispute: true,
        },
        orderBy: { dueDate: 'asc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        installmentReference: r.installmentReference,
        scheduleReference: r.paymentSchedule.scheduleReference,
        clientName: r.client.name,
        dueDate: r.dueDate,
        status: r.status,
        amountPaise: decimalToPaiseSafe(r.amount),
        activeDispute: r.activeDispute,
      }));
    }

    case 'PROJECTS': {
      const rows = await prisma.project.findMany({
        where: { department: { workspaceId } },
        select: {
          code: true,
          name: true,
          department: { select: { name: true } },
          status: true,
          startDate: true,
          deadline: true,
        },
        orderBy: { name: 'asc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        code: r.code,
        name: r.name,
        departmentName: r.department.name,
        status: r.status,
        startDate: r.startDate,
        deadline: r.deadline,
      }));
    }

    case 'TASKS': {
      const rows = await prisma.task.findMany({
        where: { project: { department: { workspaceId } } },
        select: {
          code: true,
          title: true,
          project: {
            select: { name: true, department: { select: { name: true } } },
          },
          assignee: { select: { name: true } },
          priority: true,
          status: true,
          dueDate: true,
          createdAt: true,
          estimatedMinutes: true,
        },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        code: r.code,
        title: r.title,
        projectName: r.project.name,
        departmentName: r.project.department.name,
        assigneeName: r.assignee.name,
        priority: r.priority,
        status: r.status,
        dueDate: r.dueDate,
        createdDate: String(r.createdAt || '').slice(0, 10),
        estimatedMinutes: r.estimatedMinutes ?? 0,
      }));
    }

    case 'EMPLOYEES': {
      // Strictly non-confidential HR fields; never select email, phone, passwordHash, salary, or exitReason.
      const rows = await prisma.user.findMany({
        where: { workspaceId, deletedAt: null },
        select: {
          employeeCode: true,
          name: true,
          roleTitle: true,
          department: { select: { name: true } },
          team: { select: { name: true } },
          employmentType: true,
          status: true,
          joinedDate: true,
        },
        orderBy: { name: 'asc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        employeeCode: r.employeeCode ?? '',
        name: r.name,
        roleTitle: r.roleTitle,
        departmentName: r.department.name,
        teamName: r.team?.name ?? 'Unassigned',
        employmentType: r.employmentType,
        status: r.status,
        joinedDate: r.joinedDate,
      }));
    }

    case 'DEPARTMENTS': {
      const rows = await prisma.department.findMany({
        where: { workspaceId },
        select: {
          name: true,
          isActive: true,
          _count: {
            select: {
              users: { where: { deletedAt: null, status: 'ACTIVE' } },
              projects: true,
            },
          },
        },
        orderBy: { name: 'asc' },
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        name: r.name,
        isActive: r.isActive,
        activeMembersCount: r._count.users,
        projectCount: r._count.projects,
      }));
    }

    case 'MILESTONES': {
      const rows = await prisma.projectMilestone.findMany({
        where: { workspaceId },
        select: {
          milestoneReference: true,
          name: true,
          project: { select: { name: true } },
          client: { select: { name: true } },
          status: true,
          releaseState: true,
          plannedCompletionDate: true,
          expectedAmount: hasFinancePortalAccess,
        },
        orderBy: [{ projectId: 'asc' }, { sequenceNumber: 'asc' }],
        take: MAX_CUSTOM_REPORT_SCAN_ROWS,
      });
      return rows.map((r) => ({
        milestoneReference: r.milestoneReference,
        name: r.name,
        projectName: r.project.name,
        clientName: r.client?.name ?? 'Unlinked',
        status: r.status,
        releaseState: r.releaseState,
        plannedCompletionDate: r.plannedCompletionDate ?? '',
        ...(hasFinancePortalAccess
          ? { expectedAmountPaise: decimalToPaiseSafe(r.expectedAmount) }
          : {}),
      }));
    }

    default:
      return [];
  }
}

export async function runCustomReportPreview(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  definition: CustomReportDefinitionDTO;
  page: number;
  pageSize: number;
}): Promise<CustomReportPreviewResultDTO> {
  const { user, context, definition, page, pageSize } = params;
  const [hasFinancePortalAccess, defaults] = await Promise.all([
    checkUserFinancePortalAccess(user),
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
  ]);

  const { sourceSpec, fieldMap } = validateCustomReportDefinition({
    definition,
    context,
    hasFinancePortalAccess,
  });

  const rawRows = await loadAllowlistedSourceRows({
    workspaceId: context.workspaceId,
    timezone: defaults.timezone,
    dataSource: definition.dataSource,
    hasFinancePortalAccess,
  });

  return executeCustomReportOnRows({
    definition,
    sourceSpec,
    fieldMap,
    rawRows,
    page,
    pageSize,
  });
}

export async function exportCustomReportCsv(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  definition: CustomReportDefinitionDTO;
}): Promise<{ fileName: string; csvContent: string; rowCount: number }> {
  if (!params.context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }

  const preview = await runCustomReportPreview({
    ...params,
    page: 1,
    pageSize: 2000,
  });

  const headers = preview.columns.map((c) => c.label);
  const rows = preview.rows.map((row) =>
    preview.columns.map((c) => row[c.key] ?? '')
  );
  const stamp = new Date().toISOString().slice(0, 10);

  return {
    fileName: `arthovista-custom-${preview.dataSource.toLowerCase()}-${stamp}.csv`,
    csvContent: buildSafeCsv(headers, rows),
    rowCount: rows.length,
  };
}
