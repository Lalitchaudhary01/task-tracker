'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileStack,
  Plus,
  UserPlus,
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
  getOnboardingDashboardAction,
  initiateEmployeeOnboardingAction,
  listOnboardingTemplatesAction,
  runHrRemindersSweepAction,
} from '../actions/onboarding.actions';
import { ONBOARDING_STATUS_OPTIONS } from '../constants/navigation';
import type {
  EmployeeOnboardingSummaryDTO,
  HrAccessContextDTO,
  OnboardingDashboardDTO,
  OnboardingRecordStatusKey,
  OnboardingTemplateDTO,
} from '../types';
import { cn } from '@/lib/utils';

const STATUS_BADGE: Record<OnboardingRecordStatusKey, string> = {
  NOT_STARTED: 'border-slate-200 bg-slate-100 text-slate-700',
  IN_PROGRESS: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  ON_HOLD: 'border-amber-200 bg-amber-50 text-amber-800',
};

export function HrOnboardingDashboardClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const router = useRouter();
  const { teamMembers, departments, pushToast } = useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | OnboardingRecordStatusKey
  >('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [dashboard, setDashboard] = useState<OnboardingDashboardDTO | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplateDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingReminders, setSendingReminders] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );
  const [employeeId, setEmployeeId] = useState(activeEmployees[0]?.id ?? '');
  const [templateId, setTemplateId] = useState('');
  const [joiningDate, setJoiningDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [hrOwnerId, setHrOwnerId] = useState(context.userId);
  const [managerId, setManagerId] = useState('');
  const [hrNotes, setHrNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getOnboardingDashboardAction({
        search,
        status: statusFilter,
        departmentId: departmentFilter,
        page,
        pageSize,
      }),
      listOnboardingTemplatesAction({ activeOnly: true }),
    ]).then(([dashRes, tplRes]) => {
      if (!active) return;
      setLoading(false);
      if (dashRes.ok) {
        setDashboard(dashRes.data);
      }
      if (tplRes.ok) {
        setTemplates(tplRes.data);
      }
    });
    return () => {
      active = false;
    };
  }, [search, statusFilter, departmentFilter, page, pageSize]);

  const handleAssignOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    const res = await initiateEmployeeOnboardingAction({
      employeeId,
      templateId: templateId || null,
      joiningDate,
      hrOwnerId: hrOwnerId || null,
      managerId: managerId || null,
      hrNotes,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    pushToast({
      title: 'Onboarding checklist assigned',
      description: `${res.data.onboardingCode} generated for ${res.data.employeeName}.`,
      variant: 'success',
    });
    setAssignOpen(false);
    router.push(`/hr/onboarding/${res.data.id}`);
  };

  const handleReminderSweep = async () => {
    setSendingReminders(true);
    const res = await runHrRemindersSweepAction();
    setSendingReminders(false);
    if (!res.ok) {
      pushToast({
        title: 'Reminder sweep failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({
      title: 'HR deadline reminders processed',
      description: `${res.data.onboardingRemindersSent} onboarding and ${res.data.trainingRemindersSent} training reminders queued (duplicates suppressed).`,
      variant: 'success',
    });
  };

  const columns: ColumnDef<EmployeeOnboardingSummaryDTO>[] = [
    {
      key: 'code',
      header: 'Record / Employee',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
              {row.onboardingCode}
            </span>
            <span className="text-xs font-semibold text-slate-900">
              {row.employeeName}
            </span>
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {row.departmentName}
            {row.teamName ? ` · ${row.teamName}` : ''} · {row.roleTitle}
          </div>
        </div>
      ),
    },
    {
      key: 'template',
      header: 'Template & Joining',
      render: (row) => (
        <div>
          <div className="text-xs font-medium text-slate-800">
            {row.templateName || 'Custom Checklist'}
          </div>
          <div className="text-[11px] text-slate-500">
            Joined {row.joiningDate} · Target {row.targetEndDate}
          </div>
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      render: (row) => (
        <div className="w-36 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-800">{row.progressPct}%</span>
            <span className="text-slate-500">
              {row.completedItems}/{row.totalItems} tasks
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB] transition-all"
              style={{ width: `${row.progressPct}%` }}
            />
          </div>
          {row.overdueItems > 0 && (
            <div className="text-[10px] font-semibold text-rose-600">
              {row.overdueItems} overdue task(s)
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="space-y-1">
          <span
            className={cn(
              'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
              STATUS_BADGE[row.status]
            )}
          >
            {ONBOARDING_STATUS_OPTIONS.find((s) => s.value === row.status)?.label ??
              row.status}
          </span>
          <div className="text-[10px] text-slate-500">
            Policy: {row.policyAcknowledged ? 'Signed' : 'Pending'}
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      className: 'text-right',
      headerClassName: 'text-right',
      render: (row) => (
        <Link
          href={`/hr/onboarding/${row.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Open
        </Link>
      ),
    },
  ];

  const metrics = dashboard?.metrics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Onboarding"
        subtitle="Assign onboarding templates, track phased checklists from pre-joining to 30-day review, and verify policy sign-offs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/onboarding/templates"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileStack className="h-3.5 w-3.5" />
              Templates ({templates.length})
            </Link>
            {(context.canManageOnboarding || context.canAssignOnboarding) && (
              <button
                type="button"
                disabled={sendingReminders}
                onClick={handleReminderSweep}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <BellRing className="h-3.5 w-3.5 text-[#635BDB]" />
                {sendingReminders ? 'Sending...' : 'Send Deadline Reminders'}
              </button>
            )}
            {context.canAssignOnboarding && (
              <button
                type="button"
                onClick={() => setAssignOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Initiate Onboarding
              </button>
            )}
          </div>
        }
      />

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Awaiting Start</span>
            <UserPlus className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics?.awaitingOnboarding ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In Progress</span>
            <ClipboardList className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics?.inProgress ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {metrics?.completedOnboarding ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Overdue Tasks</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {metrics?.overdueTasks ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Upcoming Joinings</span>
            <CalendarClock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics?.upcomingJoinings ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Avg Completion</span>
            <span className="text-[11px] font-semibold text-[#635BDB]">%</span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#5249C9]">
            {metrics?.averageCompletionPct ?? 0}%
          </div>
        </div>
      </div>

      {/* Employees awaiting onboarding quick banner */}
      {dashboard && dashboard.awaitingEmployees.length > 0 && context.canAssignOnboarding && (
        <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900">
                Employees Awaiting Onboarding Assignment ({dashboard.awaitingEmployees.length})
              </h2>
              <p className="text-[11px] text-slate-600">
                Active employees with <code className="text-[#5249C9]">NOT_STARTED</code> onboarding status. Assign a template to generate their checklist.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {dashboard.awaitingEmployees.slice(0, 4).map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => {
                    setEmployeeId(emp.id);
                    setJoiningDate(emp.joinedDate || new Date().toISOString().slice(0, 10));
                    setAssignOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-50"
                >
                  <UserPlus className="h-3 w-3" />
                  {emp.name} ({emp.departmentName})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filters & Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-72">
            <SearchInput
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              placeholder="Search employee, code, email..."
            />
          </div>
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v as 'ALL' | OnboardingRecordStatusKey);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Statuses' },
              ...ONBOARDING_STATUS_OPTIONS.map((o) => ({
                value: o.value,
                label: o.label,
              })),
            ]}
          />
          <FilterDropdown
            label="Department"
            value={departmentFilter}
            onChange={(v) => {
              setDepartmentFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Departments' },
              ...departments
                .filter((d) => d.isActive !== false)
                .map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Loading onboarding records...
          </div>
        ) : !dashboard || dashboard.records.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="h-6 w-6" />}
            title="No onboarding records found"
            description="Initiate onboarding for a new hire or choose another filter."
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={dashboard.records}
              keyExtractor={(row) => row.id}
            />
            <PaginationBar
              page={dashboard.page}
              pageSize={dashboard.pageSize}
              total={dashboard.total}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
            />
          </>
        )}
      </div>

      {/* Initiate Onboarding Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Initiate Employee Onboarding"
        subtitle="Generate checklist tasks, assign HR/manager owners, and notify the employee."
        maxWidth="560px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="initiate-onboarding-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Generating...' : 'Assign & Generate Checklist'}
            </button>
          </>
        }
      >
        <form
          id="initiate-onboarding-form"
          onSubmit={handleAssignOnboarding}
          className="space-y-3.5 text-xs"
        >
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Employee *
            </label>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department} · {emp.onboardingStatus})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Onboarding Template
              </label>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Default General Onboarding</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.itemCount} tasks)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Joining Date *
              </label>
              <input
                type="date"
                required
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                HR Owner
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
              <label className="block font-semibold text-slate-700 mb-1">
                Reporting Manager
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Use Employee Profile Manager</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              HR Notes
            </label>
            <textarea
              rows={2}
              value={hrNotes}
              onChange={(e) => setHrNotes(e.target.value)}
              placeholder="Orientation room, buddy assignment, equipment remarks..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
