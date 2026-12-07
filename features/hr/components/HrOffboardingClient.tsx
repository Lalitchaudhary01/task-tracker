'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  GitPullRequest,
  Plus,
  UserMinus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import {
  getOffboardingDashboardAction,
  initiateOffboardingCaseAction,
} from '../actions/offboarding.actions';
import { OFFBOARDING_EXIT_TYPES } from '../constants/navigation';
import type {
  HrAccessContextDTO,
  OffboardingCaseDTO,
  OffboardingCaseStatusKey,
  OffboardingDashboardDTO,
  OffboardingExitTypeKey,
} from '../types';
import { cn } from '@/lib/utils';

const STATUS_BADGE_MAP: Record<OffboardingCaseStatusKey, string> = {
  INITIATED: 'border-sky-200 bg-sky-50 text-sky-700',
  IN_PROGRESS: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  PENDING_APPROVAL: 'border-amber-200 bg-amber-50 text-amber-800',
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-600',
};

export function HrOffboardingClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const router = useRouter();
  const { teamMembers, pushToast } = useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | OffboardingCaseStatusKey
  >('ALL');
  const [exitTypeFilter, setExitTypeFilter] = useState<
    'ALL' | OffboardingExitTypeKey
  >('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [dashboard, setDashboard] = useState<OffboardingDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const [initOpen, setInitOpen] = useState(false);
  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );
  const [employeeId, setEmployeeId] = useState(activeEmployees[0]?.id ?? '');
  const [initiationDate, setInitiationDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [lastWorkingDay, setLastWorkingDay] = useState(() =>
    new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [noticePeriodDays, setNoticePeriodDays] = useState('30');
  const [exitType, setExitType] = useState<OffboardingExitTypeKey>('RESIGNATION');
  const [hrOwnerId, setHrOwnerId] = useState(context.userId);
  const [managerId, setManagerId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [exitReason, setExitReason] = useState('');
  const [internalRemarks, setInternalRemarks] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void getOffboardingDashboardAction({
      search,
      status: statusFilter,
      exitType: exitTypeFilter,
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setDashboard(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [search, statusFilter, exitTypeFilter, page, pageSize]);

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    const res = await initiateOffboardingCaseAction({
      employeeId,
      initiationDate,
      lastWorkingDay,
      noticePeriodDays: Number(noticePeriodDays) || 0,
      exitType,
      exitReason: exitReason.trim(),
      hrOwnerId: hrOwnerId || null,
      managerId: managerId || null,
      templateId: templateId || null,
      internalRemarks: internalRemarks.trim(),
    });

    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    pushToast({
      title: `Offboarding ${res.data.caseNumber} initiated`,
      description: 'Employee account stays active until final offboarding approval.',
      variant: 'success',
    });
    setInitOpen(false);
    router.push(`/hr/offboarding/${res.data.id}`);
  };

  const cases = dashboard?.cases.items ?? [];
  const total = dashboard?.cases.total ?? 0;
  const metrics = dashboard?.metrics;

  const columns: ColumnDef<OffboardingCaseDTO>[] = [
    {
      key: 'caseNumber',
      header: 'Case / Employee',
      render: (row) => (
        <div className="min-w-[200px]">
          <Link
            href={`/hr/offboarding/${row.id}`}
            className="block font-semibold text-xs text-slate-900 hover:text-[#635BDB]"
          >
            {row.caseNumber} · {row.employeeName}
          </Link>
          <div className="text-[11px] text-slate-500">
            {row.departmentName} · {row.roleTitle}
          </div>
        </div>
      ),
    },
    {
      key: 'exitType',
      header: 'Exit Type',
      render: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {OFFBOARDING_EXIT_TYPES.find((t) => t.value === row.exitType)?.label ??
            row.exitType}
        </span>
      ),
    },
    {
      key: 'lastWorkingDay',
      header: 'Last Working Day',
      render: (row) => (
        <div className="text-xs text-slate-700">
          <div className="font-medium">{row.lastWorkingDay}</div>
          <div className="text-[11px] text-slate-400">
            Notice: {row.noticePeriodDays}d
          </div>
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Checklist & Approvals',
      render: (row) => (
        <div className="text-xs tabular-nums text-slate-600">
          <div>
            Tasks: <strong>{row.completedTaskCount}</strong>/{row.totalTaskCount}
          </div>
          <div className="text-[11px] text-slate-400">
            Approvals: {row.approvedCount}/{row.totalApprovalCount}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Case Status',
      render: (row) => (
        <span
          className={cn(
            'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium',
            STATUS_BADGE_MAP[row.status]
          )}
        >
          {row.status.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <Link
          href={`/hr/offboarding/${row.id}`}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Manage
        </Link>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Offboarding & Exit Management"
        subtitle="Manage employee exit checklists, project/task handover, clearances, exit documents, and cross-module access revocation."
        actions={
          context.canCreateOffboarding ? (
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setExitReason('');
                setInternalRemarks('');
                if (!employeeId && activeEmployees[0]) {
                  setEmployeeId(activeEmployees[0].id);
                  setManagerId(activeEmployees[0].managerId ?? '');
                }
                setInitOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Initiate Offboarding
            </button>
          ) : undefined
        }
      />

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Exits</span>
            <UserMinus className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics?.activeCases ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Approvals</span>
            <ClipboardCheck className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics?.pendingApprovals ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Upcoming LWD (≤14d)</span>
            <CalendarClock className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics?.upcomingLastWorkingDays ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In-Progress Handovers</span>
            <GitPullRequest className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics?.inProgressHandovers ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Completed Exits</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics?.completedExits ?? 0}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search case #, employee, or reason..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val as 'ALL' | OffboardingCaseStatusKey);
            setPage(1);
          }}
          options={[
            { label: 'All Statuses', value: 'ALL' },
            { label: 'Initiated', value: 'INITIATED' },
            { label: 'In Progress', value: 'IN_PROGRESS' },
            { label: 'Pending Approval', value: 'PENDING_APPROVAL' },
            { label: 'Completed', value: 'COMPLETED' },
            { label: 'Cancelled', value: 'CANCELLED' },
          ]}
        />
        <FilterDropdown
          label="Exit Type"
          value={exitTypeFilter}
          onChange={(val) => {
            setExitTypeFilter(val as 'ALL' | OffboardingExitTypeKey);
            setPage(1);
          }}
          options={[
            { label: 'All Types', value: 'ALL' },
            ...OFFBOARDING_EXIT_TYPES.map((t) => ({
              label: t.label,
              value: t.value,
            })),
          ]}
        />
      </div>

      {/* Cases Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && cases.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading offboarding cases...
          </div>
        ) : (
          <DataTable
            data={cases}
            columns={columns}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => router.push(`/hr/offboarding/${row.id}`)}
            caption="Employee offboarding cases"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No offboarding cases found"
                  description="Initiate an offboarding workflow when an employee exit begins."
                />
              </div>
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          itemLabel="cases"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Initiate Offboarding Modal */}
      <Modal
        open={initOpen}
        onClose={() => setInitOpen(false)}
        title="Initiate Employee Offboarding"
        subtitle="Creates a structured exit checklist and approval gate. Employee login remains active until final offboarding completion."
        maxWidth="620px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInitOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="hr-initiate-offboarding-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Initiating...' : 'Create Offboarding Case'}
            </button>
          </>
        }
      >
        <form
          id="hr-initiate-offboarding-form"
          onSubmit={handleInitiate}
          className="space-y-3.5"
        >
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Employee <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={employeeId}
                onChange={(e) => {
                  const id = e.target.value;
                  setEmployeeId(id);
                  const found = activeEmployees.find((m) => m.id === id);
                  if (found?.managerId) setManagerId(found.managerId);
                }}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.department} · {emp.employeeCode || emp.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Exit Type <span className="text-rose-500">*</span>
              </label>
              <select
                value={exitType}
                onChange={(e) => setExitType(e.target.value as OffboardingExitTypeKey)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {OFFBOARDING_EXIT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initiation Date
              </label>
              <input
                type="date"
                required
                value={initiationDate}
                onChange={(e) => setInitiationDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Last Working Day
              </label>
              <input
                type="date"
                required
                value={lastWorkingDay}
                onChange={(e) => setLastWorkingDay(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notice Period (Days)
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={noticePeriodDays}
                onChange={(e) => setNoticePeriodDays(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Checklist Template
              </label>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Default Standard Checklist</option>
                {(dashboard?.templates ?? []).map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.items.length} steps)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned HR Owner
              </label>
              <select
                value={hrOwnerId}
                onChange={(e) => setHrOwnerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reporting Manager
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Unassigned</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Exit Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={exitReason}
              onChange={(e) => setExitReason(e.target.value)}
              placeholder="e.g., Voluntary career transition"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Internal HR Remarks
            </label>
            <textarea
              rows={2}
              value={internalRemarks}
              onChange={(e) => setInternalRemarks(e.target.value)}
              placeholder="Restricted HR/offboarding coordination notes..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
