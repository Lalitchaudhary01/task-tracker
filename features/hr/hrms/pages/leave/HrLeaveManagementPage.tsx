'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Edit3, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import type { HrAccessContextDTO } from '@/features/hr/types';
import { LeaveStatusPill } from '../../components/shared/AttendanceStatusPill';
import { LeaveQuotaModal } from '../../components/leave/LeaveQuotaModal';
import {
  getHrLeavesWorkspaceAction,
  reviewLeaveAction,
} from '../../actions/leave/leave.actions';
import { HRMS_DEFAULT_PAGE_SIZE } from '../../config';
import { LEAVE_TYPE_META } from '../../constants';
import type {
  LeaveBalanceDTO,
  LeaveRequestDTO,
  LeaveStatus,
  LeaveType,
} from '../../types';

export function HrLeaveManagementPage({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const canApprove =
    context.isMainAdmin || context.grantedPermissions.includes('hr.leaves.approve');

  const [statusFilter, setStatusFilter] = useState<'ALL' | LeaveStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | LeaveType>('ALL');
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);
  const [balancesPage, setBalancesPage] = useState(1);
  const [balancesPageSize, setBalancesPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);

  const [requests, setRequests] = useState<LeaveRequestDTO[]>([]);
  const [requestsTotal, setRequestsTotal] = useState(0);
  const [balances, setBalances] = useState<LeaveBalanceDTO[]>([]);
  const [balancesTotal, setBalancesTotal] = useState(0);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [editingBalance, setEditingBalance] = useState<LeaveBalanceDTO | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    const res = await getHrLeavesWorkspaceAction({
      status: statusFilter,
      leaveType: typeFilter,
      departmentId: departmentId || undefined,
      search: search || undefined,
      page,
      pageSize,
      balancesPage,
      balancesPageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRequests(res.data.requests.items);
      setRequestsTotal(res.data.requests.total);
      setBalances(res.data.balances.items);
      setBalancesTotal(res.data.balances.total);
      setDepartments(res.data.departments);
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  }, [statusFilter, typeFilter, departmentId, search, page, pageSize, balancesPage, balancesPageSize]);

  useEffect(() => {
    let active = true;
    void getHrLeavesWorkspaceAction({
      status: statusFilter,
      leaveType: typeFilter,
      departmentId: departmentId || undefined,
      search: search || undefined,
      page,
      pageSize,
      balancesPage,
      balancesPageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setRequests(res.data.requests.items);
        setRequestsTotal(res.data.requests.total);
        setBalances(res.data.balances.items);
        setBalancesTotal(res.data.balances.total);
        setDepartments(res.data.departments);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
    return () => {
      active = false;
    };
  }, [statusFilter, typeFilter, departmentId, search, page, pageSize, balancesPage, balancesPageSize]);

  const handleDecision = async (
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    const res = await reviewLeaveAction({ leaveId, decision });
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Leave request ${decision.toLowerCase()}.`,
    });
    await loadData();
  };

  const requestCols: ColumnDef<LeaveRequestDTO>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.employeeName}</div>
          <div className="text-[11px] text-slate-500">
            {r.employeeCode ?? '—'} · {r.departmentName ?? 'Unassigned'}
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => (
        <span className="font-medium text-slate-800">
          {LEAVE_TYPE_META[r.leaveType].shortLabel}
        </span>
      ),
    },
    {
      key: 'dates',
      header: 'Dates',
      render: (r) => (
        <span className="tabular-nums text-xs text-slate-700">
          {r.fromDateKey === r.toDateKey
            ? r.fromDateKey
            : `${r.fromDateKey} → ${r.toDateKey}`}{' '}
          ({r.totalDays}d)
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => (
        <div className="max-w-xs truncate text-xs text-slate-600" title={r.reason}>
          {r.reason}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <LeaveStatusPill status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Review',
      render: (r) =>
        canApprove && r.status === 'PENDING' && r.userId !== context.userId ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDecision(r.id, 'APPROVED')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleDecision(r.id, 'REJECTED')}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              <XCircle className="h-3 w-3" />
              Reject
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            {r.userId === context.userId && r.status === 'PENDING'
              ? 'Self-approval blocked'
              : r.reviewedByName
                ? `By ${r.reviewedByName}`
                : '—'}
          </span>
        ),
    },
  ];

  const balanceCols: ColumnDef<LeaveBalanceDTO>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (b) => (
        <div>
          <div className="font-medium text-slate-900">{b.employeeName}</div>
          <div className="text-[11px] text-slate-500">{b.departmentName ?? '—'}</div>
        </div>
      ),
    },
    {
      key: 'cl',
      header: 'CL (Avail/Total)',
      render: (b) => <span className="tabular-nums">{b.clRemaining} / {b.clTotal}</span>,
    },
    {
      key: 'sl',
      header: 'SL (Avail/Total)',
      render: (b) => <span className="tabular-nums">{b.slRemaining} / {b.slTotal}</span>,
    },
    {
      key: 'el',
      header: 'EL (Avail/Total)',
      render: (b) => <span className="tabular-nums">{b.elRemaining} / {b.elTotal}</span>,
    },
    {
      key: 'compOff',
      header: 'Comp-Off / LOP',
      render: (b) => (
        <span className="tabular-nums">
          {b.compOffRemaining}d / {b.lopUsed}d
        </span>
      ),
    },
    {
      key: 'edit',
      header: 'Quota',
      render: (b) =>
        canApprove ? (
          <button
            type="button"
            onClick={() => setEditingBalance(b)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3 w-3" />
            Adjust
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">Read-only</span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Leave Management"
        subtitle="Review employee leave requests, enforce separation of duties, and adjust yearly leave quotas."
      />

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-64">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
                setBalancesPage(1);
              }}
              placeholder="Search employee..."
            />
          </div>
          <select
            aria-label="Filter leave requests by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | LeaveStatus);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select
            aria-label="Filter leave requests by type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'ALL' | LeaveType);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Leave Types</option>
            <option value="CL">CL</option>
            <option value="SL">SL</option>
            <option value="EL">EL</option>
            <option value="COMP_OFF">Comp-Off</option>
            <option value="LOP">LOP</option>
          </select>
          <select
            aria-label="Filter leave requests by department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
              setBalancesPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading leave requests...
          </div>
        ) : (
          <DataTable
            data={requests}
            columns={requestCols}
            keyExtractor={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No leave requests found"
                description="Submitted employee leave requests appear here for review."
              />
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={requestsTotal}
          itemLabel="leave requests"
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Yearly Employee Leave Quotas ({new Date().getFullYear()})
        </h2>
        <DataTable
          data={balances}
          columns={balanceCols}
          keyExtractor={(b) => b.id}
          emptyState={
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title="No leave balance records initialized yet"
              description="Balances initialize automatically when an employee views My Leaves or applies."
            />
          }
        />
        <PaginationBar
          page={balancesPage}
          pageSize={balancesPageSize}
          total={balancesTotal}
          itemLabel="leave balances"
          onPageChange={setBalancesPage}
          onPageSizeChange={(nextSize) => {
            setBalancesPageSize(nextSize);
            setBalancesPage(1);
          }}
        />
      </div>

      {editingBalance && (
        <LeaveQuotaModal
          key={editingBalance.id}
          open={Boolean(editingBalance)}
          balance={editingBalance}
          onClose={() => setEditingBalance(null)}
          onSaved={() => {
            setBanner({ type: 'success', text: 'Leave quotas updated.' });
            void loadData();
          }}
        />
      )}
    </div>
  );
}
