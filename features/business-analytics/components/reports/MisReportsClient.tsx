'use client';

import React, { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Calendar,
  Download,
  FileSpreadsheet,
  Lock,
  Play,
  Printer,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  executeMisReportAction,
  exportMisReportCsvAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  MisReportCatalogItemDTO,
  MisReportCategoryKey,
  MisReportExecutionResultDTO,
} from '../../types';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';

export interface MisFilterDropdownOptions {
  departments: Array<{ id: string; name: string }>;
  clients: Array<{ id: string; name: string; code: string }>;
  projects: Array<{ id: string; code: string; name: string }>;
  employees: Array<{ id: string; name: string }>;
}

interface MisReportsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  catalog: MisReportCatalogItemDTO[];
  filterOptions: MisFilterDropdownOptions;
  initialReport: MisReportExecutionResultDTO | null;
}

const CATEGORIES: Array<{ key: 'ALL' | MisReportCategoryKey; label: string }> = [
  { key: 'ALL', label: 'All Reports' },
  { key: 'EXECUTIVE', label: 'A. Executive' },
  { key: 'FINANCE', label: 'B. Finance' },
  { key: 'SALES', label: 'C. Sales' },
  { key: 'HR', label: 'D. HR' },
  { key: 'OPERATIONS', label: 'E. Operations' },
  { key: 'MARKETING_PARTNER', label: 'F. Marketing & Partners' },
];

const PRESET_OPTIONS: Array<{ value: AnalyticsDateRangePreset; label: string }> = [
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'THIS_QUARTER', label: 'This quarter' },
  { value: 'THIS_FY', label: 'This financial year (Apr–Mar)' },
  { value: 'CUSTOM', label: 'Custom range' },
];

const PREVIEW_PAGE_SIZE = 15;

export function MisReportsClient({
  context,
  catalog,
  filterOptions,
  initialReport,
}: MisReportsClientProps) {
  const [category, setCategory] = useState<'ALL' | MisReportCategoryKey>('ALL');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState(
    initialReport?.reportKey ??
      catalog.find((c) => c.authorized && c.availability !== 'UNAVAILABLE')
        ?.reportKey ??
      catalog[0]?.reportKey
  );
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialReport?.dateRange.preset ?? 'THIS_MONTH'
  );
  const [customStart, setCustomStart] = useState(
    initialReport?.dateRange.startDate ?? ''
  );
  const [customEnd, setCustomEnd] = useState(
    initialReport?.dateRange.endDate ?? ''
  );
  const [comparePrev, setComparePrev] = useState(
    initialReport?.dateRange.comparePreviousPeriod ?? true
  );
  const [departmentId, setDepartmentId] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [result, setResult] = useState<MisReportExecutionResultDTO | null>(
    initialReport
  );
  const [page, setPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const canManageCustom =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.reports.manage');

  const selectedCatalogItem = useMemo(
    () => catalog.find((c) => c.reportKey === selectedKey) ?? catalog[0],
    [catalog, selectedKey]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.dataSource.toLowerCase().includes(q)
      );
    });
  }, [catalog, category, search]);

  const runReport = (overrideKey?: MisReportCatalogItemDTO['reportKey']) => {
    const key = overrideKey ?? selectedKey;
    if (!key) return;
    setSelectedKey(key);
    setErrorMsg(null);
    startTransition(async () => {
      const res = await executeMisReportAction({
        workspaceId: context.workspaceId,
        reportKey: key,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
          comparePreviousPeriod: comparePrev,
        },
        ...(departmentId ? { departmentId } : {}),
        ...(clientId ? { clientId } : {}),
        ...(projectId ? { projectId } : {}),
        ...(employeeId ? { employeeId } : {}),
        ...(statusFilter.trim() ? { status: statusFilter.trim() } : {}),
      });
      if (res.success) {
        setResult(res.data);
        setCustomStart(res.data.dateRange.startDate);
        setCustomEnd(res.data.dateRange.endDate);
        setPage(1);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExportCsv = async () => {
    if (!result) return;
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportMisReportCsvAction({
        workspaceId: context.workspaceId,
        reportKey: result.reportKey,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
          comparePreviousPeriod: comparePrev,
        },
        ...(departmentId ? { departmentId } : {}),
        ...(clientId ? { clientId } : {}),
        ...(projectId ? { projectId } : {}),
        ...(employeeId ? { employeeId } : {}),
        ...(statusFilter.trim() ? { status: statusFilter.trim() } : {}),
      });
      if (res.success) {
        triggerBrowserCsvDownload(res.data.csvContent, res.data.fileName);
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setExporting(false);
    }
  };

  const totalPages = result
    ? Math.max(1, Math.ceil(result.rows.length / PREVIEW_PAGE_SIZE))
    : 1;
  const safePage = Math.min(page, totalPages);
  const visibleRows = result
    ? result.rows.slice(
        (safePage - 1) * PREVIEW_PAGE_SIZE,
        safePage * PREVIEW_PAGE_SIZE
      )
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <PageHeader
          title="MIS Reports"
          subtitle={`${context.workspaceName} · Standardized executive, finance, sales, HR & operational MIS statements`}
        />
        {canManageCustom && (
          <Link
            href="/analytics/custom-reports"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Open Custom Reports Builder
          </Link>
        )}
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                category === c.key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search MIS catalogue..."
            className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Catalogue */}
        <div className="space-y-2.5 lg:col-span-4 print:hidden">
          {filteredCatalog.map((item) => {
            const isSelected = item.reportKey === selectedKey;
            return (
              <div
                key={item.reportKey}
                className={`rounded-xl border p-3.5 transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/40 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                      {item.categoryLabel}
                    </div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      {item.name}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      !item.authorized
                        ? 'bg-slate-100 text-slate-600'
                        : item.availability === 'AVAILABLE'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.availability === 'PARTIAL'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {!item.authorized ? 'Restricted' : item.availability}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  {item.description}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                  <span className="truncate">{item.requiredPermission}</span>
                  {item.authorized ? (
                    <button
                      type="button"
                      onClick={() => runReport(item.reportKey)}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      <Play className="h-3 w-3" />
                      Generate
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Lock className="h-3 w-3" />
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Report Parameter Controls + Print-Friendly Output */}
        <div className="space-y-4 lg:col-span-8">
          {/* Parameters & Filters */}
          {selectedCatalogItem && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {selectedCatalogItem.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Source: {selectedCatalogItem.dataSource} · Permission:{' '}
                    {selectedCatalogItem.requiredPermission}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!selectedCatalogItem.authorized || isPending}
                    onClick={() => runReport()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Report
                  </button>
                  {result &&
                    result.canExportReports &&
                    result.availability !== 'UNAVAILABLE' && (
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </button>
                    )}
                  {result && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print View
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {selectedCatalogItem.supportedFilters.dateRange && (
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={preset}
                      onChange={(e) =>
                        setPreset(e.target.value as AnalyticsDateRangePreset)
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      {PRESET_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedCatalogItem.supportedFilters.dateRange &&
                  preset === 'CUSTOM' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={customStart}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                      <span className="text-xs text-slate-400">to</span>
                      <input
                        type="date"
                        value={customEnd}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>
                  )}

                {selectedCatalogItem.supportedFilters.comparePreviousPeriod && (
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={comparePrev}
                      onChange={(e) => setComparePrev(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Compare prev
                  </label>
                )}

                {selectedCatalogItem.supportedFilters.department && (
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">All Departments</option>
                    {filterOptions.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}

                {selectedCatalogItem.supportedFilters.client && (
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">All Clients</option>
                    {filterOptions.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                )}

                {selectedCatalogItem.supportedFilters.project && (
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">All Projects</option>
                    {filterOptions.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </select>
                )}

                {selectedCatalogItem.supportedFilters.employee && (
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">All Employees</option>
                    {filterOptions.employees.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.name}
                      </option>
                    ))}
                  </select>
                )}

                {selectedCatalogItem.supportedFilters.status && (
                  <input
                    type="text"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    placeholder="Filter exact status..."
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  />
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {errorMsg}
            </div>
          )}

          {isPending ? (
            <ExecutiveDashboardSkeleton />
          ) : !result ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
              <EmptyState
                title="Select and run an authorized MIS report"
                description="Choose a report from the catalogue and click Generate to view live statement data."
              />
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:shadow-none">
              {/* Printable Report Metadata Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
                    {context.workspaceName} · MIS Statement ({result.category})
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {result.name}
                  </h3>
                  <p className="text-xs text-slate-600">{result.description}</p>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>
                    Window: {result.dateRange.startDate} to{' '}
                    {result.dateRange.endDate}
                  </div>
                  <div>
                    Generated:{' '}
                    {new Date(result.generatedAt).toLocaleString('en-IN')}
                  </div>
                  <div>Rows: {result.totalRows}</div>
                </div>
              </div>

              {result.unavailableReason && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{result.unavailableReason}</span>
                </div>
              )}

              {result.notes.length > 0 && (
                <div className="mt-3 space-y-1">
                  {result.notes.map((n) => (
                    <div
                      key={n}
                      className="rounded bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600"
                    >
                      {n}
                    </div>
                  ))}
                </div>
              )}

              {result.summaryCards.length > 0 && (
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  {result.summaryCards.map((sc) => (
                    <div
                      key={sc.label}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="text-[11px] text-slate-500">
                        {sc.label}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900">
                        {sc.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {result.rows.length === 0 ? (
                <div className="py-8">
                  <EmptyState
                    icon={<FileSpreadsheet className="h-6 w-6 text-slate-400" />}
                    title="No rows returned"
                    description="No records matched the active filters and date window."
                  />
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        {result.columns.map((col) => (
                          <th key={col.key} className="py-2 pr-3 font-medium">
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/60">
                          {result.columns.map((col) => (
                            <td
                              key={col.key}
                              className="py-2 pr-3 text-slate-700"
                            >
                              {row[col.key] !== null &&
                              row[col.key] !== undefined
                                ? String(row[col.key])
                                : '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {totalPages > 1 && (
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 print:hidden">
                      <span>
                        Page {safePage} of {totalPages} ({result.totalRows} total
                        rows)
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() =>
                            setPage((p) => Math.min(totalPages, p + 1))
                          }
                          className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
