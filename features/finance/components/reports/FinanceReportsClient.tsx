'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn, triggerBrowserFileDownload } from '@/lib/utils';
import { loadFinanceReportsAction } from '../../actions/finance-reports.actions';
import { exportFinanceReportAction } from '../../actions/finance-export.actions';
import type {
  FinanceReportsResponseDTO,
  ReportCategory,
  ReportDatePreset,
  ReportExportFormat,
  ReportPeriodGranularity,
} from '../../types';

const REPORT_TABS: Array<{ id: ReportCategory; label: string }> = [
  { id: 'OVERVIEW', label: 'Revenue Summary' },
  { id: 'PERIODIC', label: 'Periodic Trends' },
  { id: 'CLIENTS', label: 'Client Reports' },
  { id: 'PROJECTS', label: 'Project & Milestones' },
  { id: 'OPERATIONS', label: 'Operations & Mix' },
  { id: 'OUTSTANDING', label: 'Ledger History' },
];

export function FinanceReportsClient({
  initialData,
}: {
  initialData: FinanceReportsResponseDTO;
}) {
  const [data, setData] = useState<FinanceReportsResponseDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [category, setCategory] = useState<ReportCategory>(
    initialData.appliedFilter.category
  );
  const [preset, setPreset] = useState<ReportDatePreset>(
    initialData.appliedFilter.preset
  );
  const [fromDate, setFromDate] = useState(initialData.appliedFilter.fromDate);
  const [toDate, setToDate] = useState(initialData.appliedFilter.toDate);
  const [granularity, setGranularity] = useState<ReportPeriodGranularity>(
    initialData.appliedFilter.granularity
  );
  const [clientId, setClientId] = useState(initialData.appliedFilter.clientId);
  const [projectId, setProjectId] = useState(initialData.appliedFilter.projectId);
  const [page, setPage] = useState(initialData.page);

  const [exportDataset, setExportDataset] = useState<
    | 'SUMMARY'
    | 'CLIENT_STATEMENT'
    | 'PROJECT_STATEMENT'
    | 'PAYMENT_HISTORY'
    | 'OUTSTANDING_OVERDUE'
    | 'SENSITIVE_FULL_LEDGER'
  >('SUMMARY');

  const fetchReport = async (nextPage = 1) => {
    setLoading(true);
    setFeedback(null);
    const res = await loadFinanceReportsAction({
      workspaceId: data.context.workspaceId,
      preset,
      ...(preset === 'CUSTOM' ? { fromDate, toDate } : {}),
      granularity,
      category,
      clientId,
      projectId,
      page: nextPage,
      pageSize: 15,
    });
    if (res.ok) {
      setData(res.data);
      setFromDate(res.data.appliedFilter.fromDate);
      setToDate(res.data.appliedFilter.toDate);
      setPage(res.data.page);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
    setLoading(false);
  };

  const handleExport = async (format: ReportExportFormat) => {
    setExporting(true);
    setFeedback(null);
    const res = await exportFinanceReportAction({
      workspaceId: data.context.workspaceId,
      format,
      dataset: exportDataset,
      preset,
      ...(preset === 'CUSTOM' ? { fromDate, toDate } : {}),
      granularity,
      clientId,
      projectId,
    });
    setExporting(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    const binaryStr = atob(res.data.contentBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    triggerBrowserFileDownload(bytes, res.data.fileName, res.data.mimeType);
    setFeedback({
      type: 'success',
      text: `Exported ${res.data.fileName} (${res.data.rowCount} rows) and recorded in Audit Logs.`,
    });
  };

  const maxPeriodNet = Math.max(
    1,
    ...data.periodicSeries.map((p) => p.grossCollectedPaise)
  );
  const totalLedgerPages = Math.max(
    1,
    Math.ceil(data.totalLedgerCount / data.pageSize)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Reports & Statements"
        subtitle="Authoritative database-backed revenue, collections, client/project statements, and audited formula-safe exports."
        actions={
          <button
            type="button"
            onClick={() => fetchReport(page)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh Data
          </button>
        }
      />

      {/* Category Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {REPORT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setCategory(t.id)}
            className={cn(
              'rounded-lg px-3 py-2 text-xs font-semibold transition-colors',
              category === t.id
                ? 'bg-[#635BDB] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters & Export Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as ReportDatePreset)}
            className="rounded-lg border border-slate-200 px-2.5 py-2"
          >
            <option value="TODAY">Today</option>
            <option value="LAST_7_DAYS">Last 7 Days</option>
            <option value="LAST_30_DAYS">Last 30 Days</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="PREVIOUS_MONTH">Previous Month</option>
            <option value="THIS_QUARTER">This Quarter</option>
            <option value="THIS_YEAR">This Year</option>
            <option value="CUSTOM">Custom Range</option>
          </select>

          {preset === 'CUSTOM' && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-2"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-2"
              />
            </>
          )}

          <select
            value={granularity}
            onChange={(e) =>
              setGranularity(e.target.value as ReportPeriodGranularity)
            }
            className="rounded-lg border border-slate-200 px-2.5 py-2"
          >
            <option value="DAILY">Daily Buckets</option>
            <option value="WEEKLY">Weekly Buckets</option>
            <option value="MONTHLY">Monthly Buckets</option>
            <option value="QUARTERLY">Quarterly Buckets</option>
            <option value="YEARLY">Yearly Buckets</option>
          </select>

          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-2"
          >
            <option value="ALL">All Clients</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-2"
          >
            <option value="ALL">All Projects</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fetchReport(1)}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800"
          >
            Run Report
          </button>
        </div>

        {data.context.canExportReports && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700">Export Statement:</span>
              <select
                value={exportDataset}
                onChange={(e) =>
                  setExportDataset(e.target.value as typeof exportDataset)
                }
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="SUMMARY">Executive Financial Summary</option>
                <option value="CLIENT_STATEMENT">Client-Wise Statement</option>
                <option value="PROJECT_STATEMENT">Project-Wise Statement</option>
                <option value="PAYMENT_HISTORY">Verified Payment History</option>
                <option value="OUTSTANDING_OVERDUE">Outstanding &amp; Overdue</option>
                {data.context.canViewSensitiveReports && (
                  <option value="SENSITIVE_FULL_LEDGER">
                    Audited Full Ledger (Sensitive)
                  </option>
                )}
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('CSV')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('EXCEL_XLS')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> Excel (.xls)
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('PDF')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-3 py-1.5 font-semibold text-white hover:bg-[#5249C9]"
              >
                <FileText className="h-3.5 w-3.5" /> PDF Summary
              </button>
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Accounting Separation KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Contract vs Scheduled Value
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {data.kpis.totalContractValueDisplay}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Scheduled Billing (not yet realized): {data.kpis.totalScheduledValueDisplay}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Gross Collections ({data.appliedFilter.fromDate}..{data.appliedFilter.toDate})
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {data.kpis.grossCollectedDisplay}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Manual Verified: {data.kpis.manualVerifiedDisplay} • Razorpay: {data.kpis.gatewayCapturedDisplay}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Net Collections Received
          </p>
          <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
            {data.kpis.netReceivedDisplay}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            After subtracting {data.kpis.refundsProcessedDisplay} processed refunds
          </p>
        </div>

        <div className="rounded-xl border border-rose-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Outstanding / Overdue
          </p>
          <p className="mt-1 text-lg font-bold text-rose-700 tabular-nums">
            {data.kpis.outstandingDisplay}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Overdue: {data.kpis.overdueDisplay} • Partial ({data.kpis.partiallyPaidCount}): {data.kpis.partiallyPaidDisplay}
          </p>
        </div>
      </div>

      {/* Category Panels */}
      {(category === 'OVERVIEW' || category === 'PERIODIC') && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BarChart3 className="h-4 w-4 text-[#635BDB]" />
              Periodic Collections ({data.appliedFilter.granularity})
            </h2>
            <span className="text-[11px] text-slate-500">
              Unverified &amp; failed payments excluded strictly
            </span>
          </div>

          {data.periodicSeries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500">
              No verified collections or refunds within {data.appliedFilter.fromDate} to {data.appliedFilter.toDate}.
            </div>
          ) : (
            <div className="space-y-3">
              {data.periodicSeries.map((row) => {
                const widthPct = Math.max(
                  4,
                  Math.round((row.grossCollectedPaise / maxPeriodNet) * 100)
                );
                return (
                  <div key={row.bucketKey} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{row.label}</span>
                      <span className="tabular-nums text-slate-700">
                        Gross {row.grossCollectedDisplay} − Refunds{' '}
                        {row.refundsProcessedDisplay} ={' '}
                        <strong className="text-emerald-700">
                          {row.netCollectedDisplay}
                        </strong>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#635BDB]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {(category === 'OVERVIEW' || category === 'CLIENTS') && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Client Financial Breakdown ({data.clientReports.length})
            </h2>
          </div>
          {data.clientReports.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              No client financial records matched current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Client</th>
                    <th className="px-4 py-2.5">Contract Value</th>
                    <th className="px-4 py-2.5">Scheduled</th>
                    <th className="px-4 py-2.5">Net Received</th>
                    <th className="px-4 py-2.5">Outstanding</th>
                    <th className="px-4 py-2.5">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.clientReports.map((c) => (
                    <tr key={c.clientId}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {c.clientName}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          {c.clientCode}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{c.contractValueDisplay}</td>
                      <td className="px-4 py-2.5 tabular-nums">{c.scheduledValueDisplay}</td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700 tabular-nums">
                        {c.netReceivedDisplay}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{c.outstandingDisplay}</td>
                      <td className="px-4 py-2.5 font-semibold text-rose-700 tabular-nums">
                        {c.overdueDisplay} ({c.overdueInstallmentsCount})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(category === 'OVERVIEW' || category === 'PROJECTS') && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Project Revenue &amp; Milestone Release Summary ({data.projectReports.length})
            </h2>
          </div>
          {data.projectReports.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              No project-linked schedules, contracts, or milestones yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Project</th>
                    <th className="px-4 py-2.5">Contract Value</th>
                    <th className="px-4 py-2.5">Scheduled</th>
                    <th className="px-4 py-2.5">Net Received</th>
                    <th className="px-4 py-2.5">Outstanding</th>
                    <th className="px-4 py-2.5">Milestones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.projectReports.map((p) => (
                    <tr key={p.projectId}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {p.projectCode} — {p.projectName}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{p.contractValueDisplay}</td>
                      <td className="px-4 py-2.5 tabular-nums">{p.scheduledValueDisplay}</td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700 tabular-nums">
                        {p.netReceivedDisplay}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{p.outstandingDisplay}</td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {p.milestonesReleased}/{p.milestonesTotal} released
                        {p.milestonesOnHold > 0 ? ` (${p.milestonesOnHold} on hold)` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(category === 'OVERVIEW' || category === 'OPERATIONS') && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="font-semibold text-slate-900 mb-3">
              Payment Method Breakdown
            </h3>
            {data.operations.methodBreakdown.length === 0 ? (
              <p className="text-slate-500">No verified transactions in window.</p>
            ) : (
              <div className="space-y-2">
                {data.operations.methodBreakdown.map((m) => (
                  <div
                    key={m.method}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <span className="font-semibold text-slate-800">
                      {m.method} ({m.count})
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {m.amountDisplay}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs space-y-2">
            <h3 className="font-semibold text-slate-900 mb-3">
              Finance Operations Health
            </h3>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Pending Manual Proof Verifications</span>
              <strong>
                {data.kpis.pendingVerificationDisplay} ({data.kpis.pendingVerificationCount})
              </strong>
            </div>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Reconciliation Issues (Open / Resolved)</span>
              <strong>
                {data.operations.reconciliationOpenCount} open /{' '}
                {data.operations.reconciliationResolvedCount} resolved
              </strong>
            </div>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Collection Reminders</span>
              <strong>
                {data.operations.remindersSentCount} sent •{' '}
                {data.operations.remindersDeliveredCount} delivered •{' '}
                {data.operations.remindersFailedCount} failed
              </strong>
            </div>
          </div>
        </div>
      )}

      {category === 'OUTSTANDING' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Verified Collections &amp; Refunds Ledger ({data.totalLedgerCount})
            </h2>
          </div>
          {data.ledgerRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-500">
              No ledger entries in selected date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Source / Method</th>
                    <th className="px-4 py-2.5">Client &amp; Installment</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.ledgerRows.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5">{l.date}</td>
                      <td className="px-4 py-2.5 font-mono text-[#5249C9]">{l.reference}</td>
                      <td className="px-4 py-2.5">
                        {l.source} ({l.method})
                      </td>
                      <td className="px-4 py-2.5">
                        {l.clientName} • {l.installmentReference}
                      </td>
                      <td className="px-4 py-2.5 font-bold tabular-nums">{l.amountDisplay}</td>
                      <td className="px-4 py-2.5">{l.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {totalLedgerPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
              <span>
                Page {data.page} of {totalLedgerPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => fetchReport(data.page - 1)}
                  className="rounded border px-2.5 py-1 disabled:opacity-50"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={data.page >= totalLedgerPages}
                  onClick={() => fetchReport(data.page + 1)}
                  className="rounded border px-2.5 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
