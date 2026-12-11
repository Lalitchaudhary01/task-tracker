'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Settings,
  Users,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import type { HrAccessContextDTO } from '@/features/hr/types';
import { HrmsStatCard } from '../../components/shared/HrmsStatCard';
import {
  AttendanceStatusPill,
  CorrectionStatusPill,
} from '../../components/shared/AttendanceStatusPill';
import { HrmsPolicySettingsModal } from '../../components/attendance/HrmsPolicySettingsModal';
import { AdminMarkAttendanceModal } from '../../components/attendance/AdminMarkAttendanceModal';
import {
  getHrAttendanceDashboardAction,
  reviewAttendanceCorrectionAction,
} from '../../actions/attendance/attendance.actions';
import { HRMS_DEFAULT_PAGE_SIZE } from '../../config';
import { formatDateKeyInTimezone, formatTimeHhMmInTimezone } from '../../utils/dateTime';
import type {
  AttendanceCorrectionDTO,
  AttendanceRecordDTO,
  AttendanceStatus,
  AttendanceSummaryStatsDTO,
  HrmsEmployeeLiteDTO,
  HrmsPolicySettingsDTO,
} from '../../types';

export function HrAttendanceDashboardPage({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const canManage =
    context.isMainAdmin || context.grantedPermissions.includes('hr.attendance.manage');
  const canEnroll =
    context.isMainAdmin || context.grantedPermissions.includes('hr.attendance.enroll');

  const [dateKey, setDateKey] = useState(() => formatDateKeyInTimezone());
  const [departmentId, setDepartmentId] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AttendanceStatus>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);
  const [correctionsPage, setCorrectionsPage] = useState(1);
  const [correctionsPageSize, setCorrectionsPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);

  const [stats, setStats] = useState<AttendanceSummaryStatsDTO | null>(null);
  const [records, setRecords] = useState<AttendanceRecordDTO[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [corrections, setCorrections] = useState<AttendanceCorrectionDTO[]>([]);
  const [correctionsTotal, setCorrectionsTotal] = useState(0);
  const [policy, setPolicy] = useState<HrmsPolicySettingsDTO | null>(null);
  const [employees, setEmployees] = useState<HrmsEmployeeLiteDTO[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [markModalOpen, setMarkModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    const res = await getHrAttendanceDashboardAction({
      dateKey: dateKey || undefined,
      departmentId: departmentId || undefined,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: search || undefined,
      page,
      pageSize,
      correctionsPage,
      correctionsPageSize,
    });
    setLoading(false);
    if (res.ok) {
      setStats(res.data.stats);
      setRecords(res.data.records.items);
      setRecordsTotal(res.data.records.total);
      setCorrections(res.data.corrections.items);
      setCorrectionsTotal(res.data.corrections.total);
      setPolicy(res.data.policy);
      setEmployees(res.data.employees);
      setDepartments(res.data.departments);
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  }, [dateKey, departmentId, statusFilter, search, page, pageSize, correctionsPage, correctionsPageSize]);

  useEffect(() => {
    let active = true;
    void getHrAttendanceDashboardAction({
      dateKey: dateKey || undefined,
      departmentId: departmentId || undefined,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: search || undefined,
      page,
      pageSize,
      correctionsPage,
      correctionsPageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setStats(res.data.stats);
        setRecords(res.data.records.items);
        setRecordsTotal(res.data.records.total);
        setCorrections(res.data.corrections.items);
        setCorrectionsTotal(res.data.corrections.total);
        setPolicy(res.data.policy);
        setEmployees(res.data.employees);
        setDepartments(res.data.departments);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
    return () => {
      active = false;
    };
  }, [dateKey, departmentId, statusFilter, search, page, pageSize, correctionsPage, correctionsPageSize]);

  const handleReviewCorrection = async (
    correctionId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    const res = await reviewAttendanceCorrectionAction({
      correctionId,
      decision,
    });
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Correction request ${decision.toLowerCase()}.`,
    });
    await loadData();
  };

  const pendingCorrections = corrections.filter((c) => c.status === 'PENDING');

  const recordCols: ColumnDef<AttendanceRecordDTO>[] = [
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
      key: 'date',
      header: 'Date',
      render: (r) => <span className="tabular-nums text-slate-700">{r.dateKey}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <AttendanceStatusPill status={r.status} />,
    },
    {
      key: 'punch',
      header: 'Check-In / Out',
      render: (r) => (
        <span className="tabular-nums text-xs text-slate-700">
          {r.checkInTime
            ? formatTimeHhMmInTimezone(new Date(r.checkInTime), policy?.timezone)
            : '—'}{' '}
          /{' '}
          {r.checkOutTime
            ? formatTimeHhMmInTimezone(new Date(r.checkOutTime), policy?.timezone)
            : '—'}
        </span>
      ),
    },
    {
      key: 'hours',
      header: 'Work Hours',
      render: (r) => (
        <span className="tabular-nums text-xs text-slate-700">
          {r.workHours}h {r.overtimeHours > 0 ? `(+${r.overtimeHours}h OT)` : ''}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Verification',
      render: (r) => (
        <div className="text-[11px] text-slate-600">
          {r.checkInMethod}
          {r.geoVerified ? ` · ${r.checkInDistanceMeters ?? 0}m` : ''}
          {r.faceMatched ? ' · Face OK' : ''}
        </div>
      ),
    },
  ];

  const correctionCols: ColumnDef<AttendanceCorrectionDTO>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (c) => (
        <div>
          <div className="font-medium text-slate-900">{c.employeeName}</div>
          <div className="text-[11px] text-slate-500">{c.dateKey}</div>
        </div>
      ),
    },
    {
      key: 'requested',
      header: 'Requested Times',
      render: (c) => (
        <span className="text-xs tabular-nums text-slate-700">
          In:{' '}
          {c.requestedCheckIn
            ? formatTimeHhMmInTimezone(new Date(c.requestedCheckIn), policy?.timezone)
            : '—'}{' '}
          · Out:{' '}
          {c.requestedCheckOut
            ? formatTimeHhMmInTimezone(new Date(c.requestedCheckOut), policy?.timezone)
            : '—'}
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (c) => (
        <div className="max-w-xs truncate text-xs text-slate-600" title={c.reason}>
          {c.reason}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <CorrectionStatusPill status={c.status} />,
    },
    {
      key: 'actions',
      header: 'Review',
      render: (c) =>
        canManage && c.status === 'PENDING' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleReviewCorrection(c.id, 'APPROVED')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleReviewCorrection(c.id, 'REJECTED')}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              <XCircle className="h-3 w-3" />
              Reject
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            {c.reviewedByName ? `By ${c.reviewedByName}` : '—'}
          </span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Attendance & Biometrics"
        subtitle="Workspace attendance logs, geofence verification, biometric enrollment, and correction reviews."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEnroll && employees[0] && (
              <Link
                href={`/hr/attendance/enroll/${employees[0].id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Camera className="h-3.5 w-3.5 text-[#635BDB]" />
                Face Enrollment
              </Link>
            )}
            {canManage && policy && (
              <button
                type="button"
                onClick={() => setPolicyModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Settings className="h-3.5 w-3.5 text-slate-600" />
                Geofence & Shift Policy
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => setMarkModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Mark Attendance
              </button>
            )}
          </div>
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
          label="Present Today"
          value={`${stats?.presentToday ?? 0} / ${stats?.totalEmployees ?? 0}`}
          hint={`${stats?.lateToday ?? 0} late · ${stats?.halfDayToday ?? 0} half-day`}
          icon={<Users className="h-4 w-4 text-emerald-600" />}
        />
        <HrmsStatCard
          label="Absent / On Leave"
          value={`${stats?.absentToday ?? 0} / ${stats?.onLeaveToday ?? 0}`}
          hint="Absent vs approved leave today"
          icon={<Clock className="h-4 w-4 text-amber-600" />}
        />
        <HrmsStatCard
          label="Pending Corrections"
          value={stats?.pendingCorrections ?? 0}
          hint="Requests awaiting review"
          icon={<Edit3 className="h-4 w-4 text-[#635BDB]" />}
        />
        <HrmsStatCard
          label="Biometrics Enrolled"
          value={`${stats?.enrolledBiometricsCount ?? 0} / ${stats?.totalEmployees ?? 0}`}
          hint={
            policy?.requireFaceVerification
              ? 'Face verification required'
              : 'Face verification optional'
          }
          icon={<Camera className="h-4 w-4 text-indigo-600" />}
        />
      </div>

      {(pendingCorrections.length > 0 || correctionsTotal > 0) && (
        <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Pending Attendance Corrections ({correctionsTotal})
          </h2>
          <DataTable
            data={pendingCorrections}
            columns={correctionCols}
            keyExtractor={(c) => c.id}
          />
          <PaginationBar
            page={correctionsPage}
            pageSize={correctionsPageSize}
            total={correctionsTotal}
            itemLabel="corrections"
            onPageChange={setCorrectionsPage}
            onPageSizeChange={(nextSize) => {
              setCorrectionsPageSize(nextSize);
              setCorrectionsPage(1);
            }}
          />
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
              }}
              placeholder="Search employee or code..."
            />
          </div>
          <input
            type="date"
            aria-label="Filter by date"
            value={dateKey}
            onChange={(e) => {
              setDateKey(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700"
          />
          <button
            type="button"
            onClick={() => {
              setDateKey('');
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50"
          >
            All Dates
          </button>
          <select
            aria-label="Filter by department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by attendance status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | AttendanceStatus);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="PRESENT">Present</option>
            <option value="LATE">Late</option>
            <option value="HALF_DAY">Half Day</option>
            <option value="ON_LEAVE">On Leave</option>
            <option value="ABSENT">Absent</option>
          </select>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading workspace attendance...
          </div>
        ) : (
          <DataTable
            data={records}
            columns={recordCols}
            keyExtractor={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<Clock className="h-5 w-5" />}
                title="No attendance records match your filters"
                description="Try clearing the date filter or mark attendance manually."
              />
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={recordsTotal}
          itemLabel="attendance logs"
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      {policy && policyModalOpen && (
        <HrmsPolicySettingsModal
          key={policy.updatedAt}
          open={policyModalOpen}
          policy={policy}
          onClose={() => setPolicyModalOpen(false)}
          onSaved={(updated) => {
            setPolicy(updated);
            setBanner({ type: 'success', text: 'HRMS attendance policy updated.' });
          }}
        />
      )}

      {markModalOpen && (
        <AdminMarkAttendanceModal
          key="mark-attendance-open"
          open={markModalOpen}
          employees={employees}
          onClose={() => setMarkModalOpen(false)}
          onSaved={() => {
            setBanner({ type: 'success', text: 'Attendance record saved.' });
            void loadData();
          }}
        />
      )}
    </div>
  );
}
