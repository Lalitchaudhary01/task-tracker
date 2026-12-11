'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CalendarPlus, CheckCircle2, Clock, Users, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { HrmsStatCard } from '../../components/shared/HrmsStatCard';
import { LeaveStatusPill } from '../../components/shared/AttendanceStatusPill';
import { ApplyLeaveModal } from '../../components/leave/ApplyLeaveModal';
import {
  cancelLeaveAction,
  getManagerTeamLeavesAction,
  getMyLeavesWorkspaceAction,
  reviewDirectReportLeaveAction,
} from '../../actions/leave/leave.actions';
import { HRMS_DEFAULT_PAGE_SIZE } from '../../config';
import { LEAVE_TYPE_META } from '../../constants';
import { formatDateKeyInTimezone } from '../../utils/dateTime';
import type { HolidayDTO, LeaveBalanceDTO, LeaveRequestDTO } from '../../types';

export function MyLeavesPage() {
  const [balance, setBalance] = useState<LeaveBalanceDTO | null>(null);
  const [requests, setRequests] = useState<LeaveRequestDTO[]>([]);
  const [requestsTotal, setRequestsTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);
  const [holidays, setHolidays] = useState<HolidayDTO[]>([]);
  const [canApproveDirectTeam, setCanApproveDirectTeam] = useState(false);
  const [teamRequests, setTeamRequests] = useState<LeaveRequestDTO[]>([]);
  const [teamRequestsTotal, setTeamRequestsTotal] = useState(0);
  const [teamPage, setTeamPage] = useState(1);
  const [teamPageSize, setTeamPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [applyOpen, setApplyOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const todayKey = formatDateKeyInTimezone();

  const loadData = useCallback(async () => {
    const res = await getMyLeavesWorkspaceAction({ page, pageSize });
    setLoading(false);
    if (res.ok) {
      setBalance(res.data.balance);
      setRequests(res.data.requests.items);
      setRequestsTotal(res.data.requests.total);
      setHolidays(res.data.holidays);
      setCanApproveDirectTeam(res.data.canApproveDirectTeam);
      if (res.data.canApproveDirectTeam) {
        const teamRes = await getManagerTeamLeavesAction({
          page: teamPage,
          pageSize: teamPageSize,
        });
        if (teamRes.ok) {
          setTeamRequests(teamRes.data.requests.items);
          setTeamRequestsTotal(teamRes.data.requests.total);
        }
      }
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  }, [page, pageSize, teamPage, teamPageSize]);

  useEffect(() => {
    let active = true;
    void getMyLeavesWorkspaceAction({ page, pageSize }).then(async (res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setBalance(res.data.balance);
        setRequests(res.data.requests.items);
        setRequestsTotal(res.data.requests.total);
        setHolidays(res.data.holidays);
        setCanApproveDirectTeam(res.data.canApproveDirectTeam);
        if (res.data.canApproveDirectTeam) {
          const teamRes = await getManagerTeamLeavesAction({
            page: teamPage,
            pageSize: teamPageSize,
          });
          if (active && teamRes.ok) {
            setTeamRequests(teamRes.data.requests.items);
            setTeamRequestsTotal(teamRes.data.requests.total);
          }
        }
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
    return () => {
      active = false;
    };
  }, [page, pageSize, teamPage, teamPageSize]);

  const handleCancel = async (leaveId: string) => {
    const res = await cancelLeaveAction(leaveId);
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({ type: 'success', text: 'Leave request cancelled.' });
    await loadData();
  };

  const handleTeamDecision = async (
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    const res = await reviewDirectReportLeaveAction({ leaveId, decision });
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Direct report leave request ${decision.toLowerCase()}.`,
    });
    await loadData();
  };

  const columns: ColumnDef<LeaveRequestDTO>[] = [
    {
      key: 'type',
      header: 'Leave Type',
      render: (r) => (
        <span className="font-medium text-slate-900">
          {LEAVE_TYPE_META[r.leaveType].shortLabel}
        </span>
      ),
    },
    {
      key: 'dates',
      header: 'Dates',
      render: (r) => (
        <span className="text-slate-700 tabular-nums">
          {r.fromDateKey === r.toDateKey
            ? r.fromDateKey
            : `${r.fromDateKey} → ${r.toDateKey}`}
        </span>
      ),
    },
    {
      key: 'days',
      header: 'Duration',
      render: (r) => (
        <span className="text-slate-700 tabular-nums">
          {r.totalDays} day{r.totalDays === 1 ? '' : 's'}
          {r.isHalfDay ? ' (Half)' : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <LeaveStatusPill status={r.status} />,
    },
    {
      key: 'reason',
      header: 'Reason / Reviewer Note',
      render: (r) => (
        <div className="max-w-xs truncate text-xs text-slate-600" title={r.reason}>
          {r.reason}
          {r.reviewComment ? ` — Note: ${r.reviewComment}` : ''}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        r.status === 'PENDING' ||
        (r.status === 'APPROVED' && r.fromDateKey > todayKey) ? (
          <button
            type="button"
            onClick={() => void handleCancel(r.id)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
          >
            <XCircle className="h-3 w-3" />
            Cancel
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  const teamColumns: ColumnDef<LeaveRequestDTO>[] = [
    {
      key: 'employee',
      header: 'Direct Reportee',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.employeeName}</div>
          <div className="text-[11px] text-slate-500">
            {r.employeeCode ?? '—'} · {r.departmentName ?? '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type / Dates',
      render: (r) => (
        <span className="text-xs tabular-nums text-slate-700">
          {LEAVE_TYPE_META[r.leaveType].shortLabel} ·{' '}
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
      header: 'Decision',
      render: (r) =>
        r.status === 'PENDING' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleTeamDecision(r.id, 'APPROVED')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleTeamDecision(r.id, 'REJECTED')}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              <XCircle className="h-3 w-3" />
              Reject
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader
        title="My Leaves & Balances"
        subtitle="Track yearly leave quotas, submit requests, and view holiday dates."
        actions={
          <button
            type="button"
            onClick={() => setApplyOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Apply Leave
          </button>
        }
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <HrmsStatCard
          label="Casual Leave (CL)"
          value={`${balance?.clRemaining ?? 0}d`}
          hint={`${balance?.clUsed ?? 0} used of ${balance?.clTotal ?? 0}`}
          icon={<CalendarDays className="h-4 w-4 text-[#635BDB]" />}
        />
        <HrmsStatCard
          label="Sick Leave (SL)"
          value={`${balance?.slRemaining ?? 0}d`}
          hint={`${balance?.slUsed ?? 0} used of ${balance?.slTotal ?? 0}`}
          icon={<Clock className="h-4 w-4 text-amber-600" />}
        />
        <HrmsStatCard
          label="Earned Leave (EL)"
          value={`${balance?.elRemaining ?? 0}d`}
          hint={`${balance?.elUsed ?? 0} used of ${balance?.elTotal ?? 0}`}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
        />
        <HrmsStatCard
          label="Comp-Off / LOP"
          value={`${balance?.compOffRemaining ?? 0}d / ${balance?.lopUsed ?? 0}d`}
          hint="Comp-Off available · LOP taken"
          icon={<CalendarDays className="h-4 w-4 text-slate-600" />}
        />
      </div>

      {canApproveDirectTeam && (
        <div className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#635BDB]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Direct Team Leave Requests ({teamRequestsTotal})
            </h2>
          </div>
          <DataTable
            data={teamRequests}
            columns={teamColumns}
            keyExtractor={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="No direct team leave requests"
                description="Leave requests from your direct reportees appear here."
              />
            }
          />
          <PaginationBar
            page={teamPage}
            pageSize={teamPageSize}
            total={teamRequestsTotal}
            itemLabel="team requests"
            onPageChange={setTeamPage}
            onPageSizeChange={(nextSize) => {
              setTeamPageSize(nextSize);
              setTeamPage(1);
            }}
          />
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">My Leave History</h2>
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading leave history...
          </div>
        ) : (
          <DataTable
            data={requests}
            columns={columns}
            keyExtractor={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No leave requests yet"
                description="Click Apply Leave when you need planned time off or sick leave."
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
          className="mt-3"
        />
      </div>

      {holidays.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Upcoming Workspace Holidays ({balance?.year ?? new Date().getFullYear()})
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {holidays.slice(0, 9).map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
              >
                <span className="font-medium text-slate-800">{h.name}</span>
                <span className="text-slate-500 tabular-nums">{h.dateKey}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ApplyLeaveModal
        open={applyOpen}
        balance={balance}
        onClose={() => setApplyOpen(false)}
        onApplied={() => {
          setBanner({ type: 'success', text: 'Leave request submitted.' });
          void loadData();
        }}
      />
    </div>
  );
}
