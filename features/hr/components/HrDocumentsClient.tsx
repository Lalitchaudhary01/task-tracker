'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import {
  getEmployeeDocumentSummaryAction,
  listEmployeeDocumentsAction,
} from '../actions/employee-document.actions';
import { EMPLOYEE_DOCUMENT_CATEGORIES } from '../constants/navigation';
import type {
  DocumentExpiryFilter,
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentSummaryDTO,
  EmployeeDocumentVerificationStatusKey,
  HrAccessContextDTO,
} from '../types';
import { cn } from '@/lib/utils';

const HrDocumentUploadModal = dynamic(
  () => import('./HrDocumentUploadModal').then((m) => m.HrDocumentUploadModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const HrDocumentDetailsDrawer = dynamic(
  () => import('./HrDocumentDetailsDrawer').then((m) => m.HrDocumentDetailsDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const CATEGORY_LABEL_MAP = new Map(
  EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => [c.value, c.label])
);

export function HrDocumentsClient({
  context,
  fixedEmployee = null,
}: {
  context: HrAccessContextDTO;
  fixedEmployee?: {
    id: string;
    name: string;
    email: string;
    employeeCode: string | null;
    departmentName: string;
    roleTitle: string;
  } | null;
}) {
  const { teamMembers, pushToast } = useWorkspace();

  const [search, setSearch] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState(
    fixedEmployee?.id ?? 'ALL'
  );
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EmployeeDocumentCategoryKey>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<
    'ALL' | EmployeeDocumentVerificationStatusKey
  >('ALL');
  const [expiryFilter, setExpiryFilter] = useState<DocumentExpiryFilter>('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<EmployeeDocumentDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<EmployeeDocumentSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [replacingDoc, setReplacingDoc] = useState<EmployeeDocumentDTO | null>(null);
  const [drawerDocId, setDrawerDocId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const [listRes, summaryRes] = await Promise.all([
      listEmployeeDocumentsAction({
        search,
        employeeId: fixedEmployee?.id ?? employeeFilter,
        category: categoryFilter,
        verificationStatus: verificationFilter,
        expiryStatus: expiryFilter,
        includeArchived,
        page,
        pageSize,
      }),
      getEmployeeDocumentSummaryAction(fixedEmployee?.id),
    ]);

    setLoading(false);
    if (listRes.ok) {
      setRows(listRes.data.items);
      setTotal(listRes.data.total);
    } else {
      pushToast({
        title: 'Failed to load documents',
        description: listRes.error,
        variant: 'danger',
      });
    }
    if (summaryRes.ok) {
      setSummary(summaryRes.data);
    }
  }, [
    search,
    fixedEmployee?.id,
    employeeFilter,
    categoryFilter,
    verificationFilter,
    expiryFilter,
    includeArchived,
    page,
    pageSize,
    pushToast,
  ]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      listEmployeeDocumentsAction({
        search,
        employeeId: fixedEmployee?.id ?? employeeFilter,
        category: categoryFilter,
        verificationStatus: verificationFilter,
        expiryStatus: expiryFilter,
        includeArchived,
        page,
        pageSize,
      }),
      getEmployeeDocumentSummaryAction(fixedEmployee?.id),
    ]).then(([listRes, summaryRes]) => {
      if (!active) return;
      setLoading(false);
      if (listRes.ok) {
        setRows(listRes.data.items);
        setTotal(listRes.data.total);
      }
      if (summaryRes.ok) {
        setSummary(summaryRes.data);
      }
    });
    return () => {
      active = false;
    };
  }, [
    search,
    fixedEmployee?.id,
    employeeFilter,
    categoryFilter,
    verificationFilter,
    expiryFilter,
    includeArchived,
    page,
    pageSize,
  ]);

  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );

  const columns: ColumnDef<EmployeeDocumentDTO>[] = [
    {
      key: 'title',
      header: 'Document',
      render: (row) => (
        <div className="min-w-[200px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDrawerDocId(row.id);
            }}
            className="block truncate text-left text-xs font-semibold text-slate-900 hover:text-[#635BDB]"
          >
            {row.title}
          </button>
          <div className="truncate text-[11px] text-slate-500">
            {CATEGORY_LABEL_MAP.get(row.category) ?? row.category} · v{row.currentVersion} ·{' '}
            {row.originalFileName}
          </div>
        </div>
      ),
    },
    ...(fixedEmployee
      ? []
      : [
          {
            key: 'employee',
            header: 'Employee',
            render: (row: EmployeeDocumentDTO) => (
              <div className="text-xs">
                <Link
                  href={`/hr/documents/${row.employeeId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="font-medium text-slate-900 hover:text-[#635BDB]"
                >
                  {row.employeeName}
                </Link>
                <div className="text-[11px] text-slate-400">
                  {row.departmentName}
                  {row.employeeCode ? ` · ${row.employeeCode}` : ''}
                </div>
              </div>
            ),
          },
        ]),
    {
      key: 'verification',
      header: 'Verification',
      render: (row) => (
        <span
          className={cn(
            'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium',
            row.verificationStatus === 'VERIFIED'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : row.verificationStatus === 'REJECTED'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : row.verificationStatus === 'RENEWAL_REQUIRED'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
          )}
        >
          {row.verificationStatus}
        </span>
      ),
    },
    {
      key: 'expiry',
      header: 'Expiry',
      render: (row) => (
        <div className="text-xs">
          {row.expiryDate ? (
            <span
              className={cn(
                'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium',
                row.expiryState === 'EXPIRED'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : row.expiryState === 'EXPIRING_7D'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : row.expiryState === 'EXPIRING_30D'
                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
              )}
            >
              {row.expiryState === 'EXPIRED'
                ? `Expired (${row.expiryDate})`
                : row.expiryState === 'EXPIRING_7D'
                  ? `In ${row.daysUntilExpiry}d (${row.expiryDate})`
                  : row.expiryState === 'EXPIRING_30D'
                    ? `In ${row.daysUntilExpiry}d`
                    : row.expiryDate}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">No expiry</span>
          )}
        </div>
      ),
    },
    {
      key: 'visibility',
      header: 'Visibility',
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {row.visibility === 'HR_ONLY' ? 'HR Confidential' : 'HR & Employee'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDrawerDocId(row.id);
          }}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Inspect
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title={
          fixedEmployee
            ? `${fixedEmployee.name} — Document Dossier`
            : 'HR Employee Documents'
        }
        subtitle={
          fixedEmployee
            ? `${fixedEmployee.roleTitle} · ${fixedEmployee.departmentName}${fixedEmployee.employeeCode ? ` · ${fixedEmployee.employeeCode}` : ''}`
            : 'Private HR document vault with versioning, checksum verification, expiry tracking, and compliance checks.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {fixedEmployee && (
              <Link
                href="/hr/documents"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All Documents
              </Link>
            )}
            {context.canUploadDocuments && (
              <button
                type="button"
                onClick={() => {
                  setReplacingDoc(null);
                  setUploadOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Upload Document
              </button>
            )}
          </div>
        }
      />

      {summary && !summary.storageConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <strong>Storage Configuration Required:</strong> {summary.storageNotice}
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Documents</span>
            <FileText className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.totalActive ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">
            {summary?.archivedCount ?? 0} archived
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Review</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.pendingVerification ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">
            {summary?.verifiedCount ?? 0} verified
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Expiring ≤ 30d</span>
            <Clock className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.expiring30dCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">
            {summary?.expiring7dCount ?? 0} within 7 days
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Expired / Renewal</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {(summary?.expiredCount ?? 0) + (summary?.renewalRequiredCount ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400">
            {summary?.expiredCount ?? 0} expired · {summary?.rejectedCount ?? 0} rejected
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Missing Required</span>
            <FileCheck2 className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {fixedEmployee
              ? (summary?.missingEmployees[0]?.missingCategories.length ?? 0)
              : (summary?.employeesMissingRequiredCount ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400">
            {fixedEmployee ? 'Required categories missing' : 'Active employees incomplete'}
          </div>
        </div>
      </div>

      {/* Missing Required Docs Section */}
      {summary && summary.missingEmployees.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-900">
            {fixedEmployee
              ? 'Missing Required Categories for This Employee'
              : `Employees Missing Required Documents (${summary.missingEmployees.length})`}
          </div>
          {fixedEmployee ? (
            <div className="flex flex-wrap gap-1.5">
              {summary.missingEmployees[0]?.missingCategories.map((cat) => (
                <span
                  key={cat}
                  className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                >
                  {CATEGORY_LABEL_MAP.get(cat) ?? cat}
                </span>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {summary.missingEmployees.slice(0, 8).map((entry) => (
                <Link
                  key={entry.employeeId}
                  href={`/hr/documents/${entry.employeeId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[11px] text-amber-900 hover:bg-amber-100"
                >
                  <strong>{entry.employeeName}</strong>
                  <span className="text-amber-700">
                    ({entry.missingCategories.length} missing)
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search title, filename, or employee..."
          className="w-full sm:w-64"
        />
        {!fixedEmployee && (
          <FilterDropdown
            label="Employee"
            value={employeeFilter}
            onChange={(val) => {
              setEmployeeFilter(val);
              setPage(1);
            }}
            options={[
              { label: 'All Employees', value: 'ALL' },
              ...activeEmployees.map((emp) => ({
                label: emp.name,
                value: emp.id,
              })),
            ]}
          />
        )}
        <FilterDropdown
          label="Category"
          value={categoryFilter}
          onChange={(val) => {
            setCategoryFilter(val as 'ALL' | EmployeeDocumentCategoryKey);
            setPage(1);
          }}
          options={[
            { label: 'All Categories', value: 'ALL' },
            ...EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => ({
              label: c.label,
              value: c.value,
            })),
          ]}
        />
        <FilterDropdown
          label="Verification"
          value={verificationFilter}
          onChange={(val) => {
            setVerificationFilter(
              val as 'ALL' | EmployeeDocumentVerificationStatusKey
            );
            setPage(1);
          }}
          options={[
            { label: 'All States', value: 'ALL' },
            { label: 'Pending', value: 'PENDING' },
            { label: 'Verified', value: 'VERIFIED' },
            { label: 'Rejected', value: 'REJECTED' },
            { label: 'Renewal Required', value: 'RENEWAL_REQUIRED' },
          ]}
        />
        <FilterDropdown
          label="Expiry"
          value={expiryFilter}
          onChange={(val) => {
            setExpiryFilter(val as DocumentExpiryFilter);
            setPage(1);
          }}
          options={[
            { label: 'All Expiry States', value: 'ALL' },
            { label: 'Expired', value: 'EXPIRED' },
            { label: 'Expiring ≤ 7 Days', value: 'EXPIRING_7D' },
            { label: 'Expiring ≤ 30 Days', value: 'EXPIRING_30D' },
            { label: 'Valid (>30d / None)', value: 'VALID' },
            { label: 'Needs Renewal / Expired', value: 'RENEWAL_NEEDED' },
          ]}
        />
        <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPage(1);
            }}
            className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB]"
          />
          <span>Show archived</span>
        </label>
      </div>

      {/* Document Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading employee documents...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => setDrawerDocId(row.id)}
            caption="Employee documents"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No employee documents found"
                  description="Adjust filters or upload a new employee document."
                />
              </div>
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          itemLabel="documents"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {uploadOpen && (
        <HrDocumentUploadModal
          key={replacingDoc?.id ?? fixedEmployee?.id ?? 'new-hr-doc'}
          open={uploadOpen}
          onClose={() => {
            setUploadOpen(false);
            setReplacingDoc(null);
          }}
          onSuccess={refreshData}
          storageConfigured={summary?.storageConfigured ?? false}
          storageNotice={
            summary?.storageNotice ??
            'Configure DRIVE_PRIVATE_STORAGE_DIR on the server before uploading.'
          }
          hrMode
          fixedEmployeeId={fixedEmployee?.id}
          replacingDocument={replacingDoc}
        />
      )}

      {drawerDocId && (
        <HrDocumentDetailsDrawer
          documentId={drawerDocId}
          onClose={() => setDrawerDocId(null)}
          onUpdated={refreshData}
          onRequestReplace={(doc) => {
            setDrawerDocId(null);
            setReplacingDoc(doc);
            setUploadOpen(true);
          }}
          hrMode
          canUpload={context.canUploadDocuments}
          canVerify={context.canVerifyDocuments}
          canArchive={context.canArchiveDocuments}
          canManage={context.canManageDocuments}
        />
      )}
    </div>
  );
}
