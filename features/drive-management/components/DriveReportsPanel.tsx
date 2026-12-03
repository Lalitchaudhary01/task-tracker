'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Download,
  FileSpreadsheet,
  HardDrive,
  Printer,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { formatTimestamp, triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportDriveReportCsvAction,
  generateDriveReportAction,
  getDriveAnalyticsOverviewAction,
  getPermissionMatrixAction,
} from '../actions';
import type {
  DriveAnalyticsOverviewDTO,
  DriveReportKind,
  DriveReportTableResultDTO,
} from '../types';
import { formatFileSize } from '../utils';

const REPORT_OPTIONS: Array<{ value: DriveReportKind; label: string }> = [
  { value: 'EMPLOYEE_ACCESS', label: '1. Employee Access Report' },
  { value: 'CLIENT_FOLDER_ACCESS', label: '2. Client Folder Access Report' },
  { value: 'DOCUMENT_ACTIVITY', label: '3. Document Activity Report' },
  { value: 'PERMISSION_CHANGES', label: '4. Permission Change Report' },
  { value: 'ACCESS_REQUESTS', label: '5. Access Request Report' },
  { value: 'GOOGLE_SYNC', label: '6. Google Drive Sync Report' },
  { value: 'SECURITY_FINDINGS', label: '7. Security Findings Report' },
  { value: 'STORAGE_USAGE', label: '8. Storage Usage Report' },
];

export function DriveReportsPanel() {
  const [analytics, setAnalytics] = useState<DriveAnalyticsOverviewDTO | null>(null);
  const [report, setReport] = useState<DriveReportTableResultDTO | null>(null);
  const [reportKind, setReportKind] = useState<DriveReportKind>('EMPLOYEE_ACCESS');
  const [clientId, setClientId] = useState('ALL');
  const [employeeId, setEmployeeId] = useState('ALL');
  const [departmentId, setDepartmentId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; name: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalyticsAndOptions = useCallback(async () => {
    const [anRes, metaRes] = await Promise.all([
      getDriveAnalyticsOverviewAction(),
      getPermissionMatrixAction({ page: 1, pageSize: 5 }),
    ]);
    if (anRes.ok) {
      setAnalytics(anRes.data);
    } else {
      setError(anRes.error);
    }
    if (metaRes.ok) {
      setClients(metaRes.data.filters.clients.map((c) => ({ id: c.id, name: c.name })));
      setEmployees(metaRes.data.filters.employees.map((e) => ({ id: e.id, name: e.name })));
      setDepartments(metaRes.data.filters.departments);
    }
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await generateDriveReportAction({
      reportKind,
      clientId,
      employeeId,
      departmentId,
      dateFrom,
      dateTo,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReport(res.data);
  }, [clientId, dateFrom, dateTo, departmentId, employeeId, reportKind]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAnalyticsAndOptions();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAnalyticsAndOptions]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadReport();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadReport]);

  const handleExport = async () => {
    setExporting(true);
    const res = await exportDriveReportCsvAction({
      reportKind,
      clientId,
      employeeId,
      departmentId,
      dateFrom,
      dateTo,
    });
    setExporting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    triggerBrowserCsvDownload(res.data.csvContent, res.data.filename);
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Analytics KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Clients', value: analytics?.totalClients ?? 0, icon: Building2 },
          { label: 'Folders / Docs', value: `${analytics?.totalFolders ?? 0} / ${analytics?.totalDocuments ?? 0}`, icon: FileSpreadsheet },
          { label: 'Active Grants', value: analytics?.totalActivePermissions ?? 0, icon: Activity },
          { label: 'Downloads / Uploads', value: `${analytics?.totalDownloads ?? 0} / ${analytics?.totalUploads ?? 0}`, icon: TrendingUp },
          { label: 'Google Sync Rate', value: `${analytics?.googleSyncSuccessRate ?? 100}%`, icon: BarChart3 },
          { label: 'Storage Measured', value: formatFileSize(analytics?.totalStorageBytes ?? 0), icon: HardDrive },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{card.label}</span>
                <Icon className="h-3.5 w-3.5 text-[#635BDB]" />
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Top Active Employees & Accessed Clients */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Most Active Employees
          </p>
          <div className="space-y-1.5 text-xs">
            {(analytics?.mostActiveEmployees ?? []).length === 0 ? (
              <p className="text-slate-400">No Drive activity events recorded yet.</p>
            ) : (
              analytics!.mostActiveEmployees.map((emp) => (
                <div
                  key={emp.userId}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                >
                  <span className="font-medium text-slate-800">{emp.name}</span>
                  <span className="font-semibold text-[#5249C9]">{emp.eventCount} events</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Client Access & Storage Footprint
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
              <ShieldAlert className="h-3.5 w-3.5" />
              {analytics?.openSecurityFindings ?? 0} Open Security Findings
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            {(analytics?.mostAccessedClients ?? []).length === 0 ? (
              <p className="text-slate-400">No client activity or storage data yet.</p>
            ) : (
              analytics!.mostAccessedClients.map((c) => (
                <div
                  key={c.clientId}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                >
                  <span className="font-medium text-slate-800">{c.clientName}</span>
                  <span className="text-slate-600">
                    {c.eventCount} events · {formatFileSize(c.storageBytes)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Report Builder & Export */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Compliance & Governance Reports (8 Standard Views)
            </h2>
            <p className="text-xs text-slate-500">
              Filter by date range, client, employee, or department and export formula-safe CSV or print.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              type="button"
              disabled={exporting || !report}
              onClick={() => void handleExport()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6 print:hidden">
          <FilterDropdown
            label="Report Type"
            value={reportKind}
            onChange={(val) => setReportKind(val as DriveReportKind)}
            options={REPORT_OPTIONS}
            className="lg:col-span-2"
          />
          <FilterDropdown
            label="Client"
            value={clientId}
            onChange={setClientId}
            options={[
              { label: 'All Clients', value: 'ALL' },
              ...clients.map((c) => ({ label: c.name, value: c.id })),
            ]}
          />
          <FilterDropdown
            label="Employee"
            value={employeeId}
            onChange={setEmployeeId}
            options={[
              { label: 'All Employees', value: 'ALL' },
              ...employees.map((e) => ({ label: e.name, value: e.id })),
            ]}
          />
          <FilterDropdown
            label="Department"
            value={departmentId}
            onChange={setDepartmentId}
            options={[
              { label: 'All Departments', value: 'ALL' },
              ...departments.map((d) => ({ label: d.name, value: d.id })),
            ]}
          />
          <div className="flex items-center gap-1">
            <input
              type="date"
              aria-label="Report start date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2 text-[11px]"
            />
            <input
              type="date"
              aria-label="Report end date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2 text-[11px]"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 py-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : !report || report.rows.length === 0 ? (
          <EmptyState
            title="No records matching this report scope"
            description="Adjust filters or generate activity/permissions first to populate this report."
          />
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                <strong className="text-slate-900">{report.title}</strong> · {report.totalCount} rows
              </span>
              <span>Generated {formatTimestamp(report.generatedAt)}</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    {report.headers.map((h) => (
                      <th key={h} className="px-3.5 py-2.5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.rows.slice(0, 100).map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3.5 py-2 text-slate-700">
                          {String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
