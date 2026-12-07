'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { getMyDocumentsWorkspaceAction } from '../actions/employee-document.actions';
import { EMPLOYEE_DOCUMENT_CATEGORIES } from '../constants/navigation';
import type {
  DocumentExpiryFilter,
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentSummaryDTO,
  EmployeeDocumentVerificationStatusKey,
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

export function MyDocumentsClient() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'ALL' | EmployeeDocumentCategoryKey
  >('ALL');
  const [verificationFilter, setVerificationFilter] = useState<
    'ALL' | EmployeeDocumentVerificationStatusKey
  >('ALL');
  const [expiryFilter, setExpiryFilter] = useState<DocumentExpiryFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<EmployeeDocumentDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<EmployeeDocumentSummaryDTO | null>(null);
  const [canUploadSelf, setCanUploadSelf] = useState(false);
  const [loading, setLoading] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [replacingDoc, setReplacingDoc] = useState<EmployeeDocumentDTO | null>(null);
  const [drawerDocId, setDrawerDocId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const res = await getMyDocumentsWorkspaceAction({
      search,
      category: categoryFilter,
      verificationStatus: verificationFilter,
      expiryStatus: expiryFilter,
      page,
      pageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRows(res.data.documents.items);
      setTotal(res.data.documents.total);
      setSummary(res.data.summary);
      setCanUploadSelf(res.data.canUploadSelf);
    }
  }, [search, categoryFilter, verificationFilter, expiryFilter, page, pageSize]);

  useEffect(() => {
    let active = true;
    void getMyDocumentsWorkspaceAction({
      search,
      category: categoryFilter,
      verificationStatus: verificationFilter,
      expiryStatus: expiryFilter,
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setRows(res.data.documents.items);
        setTotal(res.data.documents.total);
        setSummary(res.data.summary);
        setCanUploadSelf(res.data.canUploadSelf);
      }
    });
    return () => {
      active = false;
    };
  }, [search, categoryFilter, verificationFilter, expiryFilter, page, pageSize]);

  const missingCategories = summary?.missingEmployees[0]?.missingCategories ?? [];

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
            {CATEGORY_LABEL_MAP.get(row.category) ?? row.category} · v{row.currentVersion}
          </div>
        </div>
      ),
    },
    {
      key: 'verification',
      header: 'Verification Status',
      render: (row) => (
        <div>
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
          {row.verificationNotes && (
            <div className="mt-0.5 truncate max-w-[240px] text-[11px] text-slate-500">
              {row.verificationNotes}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'expiry',
      header: 'Expiry',
      render: (row) => (
        <span
          className={cn(
            'text-xs',
            row.expiryState === 'EXPIRED'
              ? 'font-semibold text-rose-600'
              : row.expiryState === 'EXPIRING_7D'
                ? 'font-semibold text-amber-700'
                : 'text-slate-600'
          )}
        >
          {row.expiryDate || 'No expiry'}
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
          Open
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader
        title="My Documents"
        subtitle="View your verified employment records, renewal alerts, and upload authorized documents."
        actions={
          canUploadSelf ? (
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
          ) : (
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500">
              Self-upload disabled by role policy
            </span>
          )
        }
      />

      {summary && !summary.storageConfigured && canUploadSelf && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>{summary.storageNotice}</div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>My Documents</span>
            <FileText className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.totalActive ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Verified</span>
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.verifiedCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Expiring ≤ 30d</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.expiring30dCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Needs Renewal / Rejected</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {(summary?.expiredCount ?? 0) +
              (summary?.renewalRequiredCount ?? 0) +
              (summary?.rejectedCount ?? 0)}
          </div>
        </div>
      </div>

      {missingCategories.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
          <div className="text-xs font-semibold text-amber-900">
            Required Documents Pending Submission
          </div>
          <div className="flex flex-wrap gap-1.5">
            {missingCategories.map((cat) => (
              <span
                key={cat}
                className="rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900"
              >
                {CATEGORY_LABEL_MAP.get(cat) ?? cat}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search your documents..."
          className="w-full sm:w-64"
        />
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
            { label: 'Needs Renewal / Expired', value: 'RENEWAL_NEEDED' },
            { label: 'Expiring ≤ 30d', value: 'EXPIRING_30D' },
          ]}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading your documents...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => setDrawerDocId(row.id)}
            caption="Personal HR documents"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No documents available"
                  description="Documents uploaded by HR or yourself appear here once shared."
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
          key={replacingDoc?.id ?? 'self-doc-upload'}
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
          hrMode={false}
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
          hrMode={false}
          canUpload={canUploadSelf}
          canVerify={false}
          canArchive={false}
          canManage={false}
        />
      )}
    </div>
  );
}
