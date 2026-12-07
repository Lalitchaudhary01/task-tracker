'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BellRing,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  GraduationCap,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { runHrRemindersSweepAction } from '../actions/onboarding.actions';
import {
  getTrainingDashboardAction,
  listTrainingCoursesAction,
} from '../actions/training.actions';
import type {
  HrAccessContextDTO,
  TrainingAssignmentDTO,
  TrainingAssignmentStatusKey,
  TrainingCourseDTO,
  TrainingDashboardDTO,
} from '../types';
import { cn } from '@/lib/utils';

const STATUS_BADGE: Record<TrainingAssignmentStatusKey, string> = {
  NOT_STARTED: 'border-slate-200 bg-slate-100 text-slate-700',
  IN_PROGRESS: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  FAILED: 'border-rose-200 bg-rose-50 text-rose-700',
};

export function HrTrainingDashboardClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const { pushToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | TrainingAssignmentStatusKey
  >('ALL');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [dashboard, setDashboard] = useState<TrainingDashboardDTO | null>(null);
  const [courses, setCourses] = useState<TrainingCourseDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingReminders, setSendingReminders] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getTrainingDashboardAction({
        search,
        status: statusFilter,
        courseId: courseFilter,
        overdueOnly,
        page,
        pageSize,
      }),
      listTrainingCoursesAction({ pageSize: 50 }),
    ]).then(([dashRes, coursesRes]) => {
      if (!active) return;
      setLoading(false);
      if (dashRes.ok) setDashboard(dashRes.data);
      if (coursesRes.ok) setCourses(coursesRes.data.courses);
    });
    return () => {
      active = false;
    };
  }, [search, statusFilter, courseFilter, overdueOnly, page, pageSize]);

  const handleReminders = async () => {
    setSendingReminders(true);
    const res = await runHrRemindersSweepAction();
    setSendingReminders(false);
    if (!res.ok) {
      pushToast({ title: 'Reminder sweep failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: 'Training deadline reminders sent',
      description: `${res.data.trainingRemindersSent} training reminders queued.`,
      variant: 'success',
    });
  };

  const columns: ColumnDef<TrainingAssignmentDTO>[] = [
    {
      key: 'course',
      header: 'Course',
      render: (row) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
              {row.courseCode}
            </span>
            <span className="text-xs font-semibold text-slate-900">
              {row.courseTitle}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            {row.courseCategory} · {row.estimatedMinutes} min
            {row.isMandatory ? ' · Mandatory' : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">
            {row.employeeName}
            {row.employeeStatus === 'INACTIVE' && (
              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                Historical
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500">
            {row.departmentName}
            {row.teamName ? ` · ${row.teamName}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress / Score',
      render: (row) => (
        <div className="w-32 space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold text-slate-800">{row.progressPct}%</span>
            {row.latestScore !== null && (
              <span className="text-slate-600">{row.latestScore}/100</span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB]"
              style={{ width: `${row.progressPct}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status & Due',
      render: (row) => (
        <div className="space-y-1">
          <span
            className={cn(
              'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
              STATUS_BADGE[row.status]
            )}
          >
            {row.status}
          </span>
          <div
            className={cn(
              'text-[10px]',
              row.isOverdue ? 'font-semibold text-rose-600' : 'text-slate-500'
            )}
          >
            {row.dueDate
              ? row.isOverdue
                ? `Overdue (${row.dueDate})`
                : `Due ${row.dueDate}`
              : 'No due date'}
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
          href={`/hr/training/${row.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Review
        </Link>
      ),
    },
  ];

  const m = dashboard?.metrics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Training & Enablement"
        subtitle="Manage internal enablement courses, assign team training, review assessments, and issue completion certificates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/training/courses"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Course Catalog ({m?.activeCourses ?? 0})
            </Link>
            <Link
              href="/hr/training/assignments"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              <Users className="h-3.5 w-3.5" />
              Assign &amp; Track Training
            </Link>
            {(context.canManageTraining || context.canAssignTraining) && (
              <button
                type="button"
                disabled={sendingReminders}
                onClick={handleReminders}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <BellRing className="h-3.5 w-3.5 text-[#635BDB]" />
                {sendingReminders ? 'Sending...' : 'Send Reminders'}
              </button>
            )}
          </div>
        }
      />

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Courses</span>
            <BookOpen className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {m?.activeCourses ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Assignments</span>
            <ClipboardCheck className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {m?.totalAssignments ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In Progress</span>
            <GraduationCap className="h-4 w-4 text-[#635BDB]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {m?.inProgressAssignments ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {m?.completedAssignments ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Overdue</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {m?.overdueAssignments ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Certificates</span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#5249C9]">
            {m?.certificatesIssued ?? 0}
          </div>
        </div>
      </div>

      {/* Assignment Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-72">
            <SearchInput
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              placeholder="Search employee or course..."
            />
          </div>
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v as 'ALL' | TrainingAssignmentStatusKey);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Statuses' },
              { value: 'NOT_STARTED', label: 'Not Started' },
              { value: 'IN_PROGRESS', label: 'In Progress' },
              { value: 'COMPLETED', label: 'Completed' },
              { value: 'FAILED', label: 'Failed Assessment' },
            ]}
          />
          <FilterDropdown
            label="Course"
            value={courseFilter}
            onChange={(v) => {
              setCourseFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Courses' },
              ...courses.map((c) => ({ value: c.id, label: `${c.courseCode} · ${c.title}` })),
            ]}
          />
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                setOverdueOnly(e.target.checked);
                setPage(1);
              }}
            />
            Overdue only
          </label>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Loading training records...
          </div>
        ) : !dashboard || dashboard.assignments.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-6 w-6" />}
            title="No training assignments found"
            description="Create a course in the catalog and assign employees, departments, or teams."
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={dashboard.assignments}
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
    </div>
  );
}
