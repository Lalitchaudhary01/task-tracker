'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, Plus, Users } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import {
  assignTrainingCourseAction,
  getTrainingDashboardAction,
  listTrainingCoursesAction,
} from '../actions/training.actions';
import type {
  HrAccessContextDTO,
  TrainingAssignmentDTO,
  TrainingCourseDTO,
} from '../types';

export function HrTrainingAssignmentsClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const { teamMembers, departments, teams, pushToast } = useWorkspace();
  const [courses, setCourses] = useState<TrainingCourseDTO[]>([]);
  const [assignments, setAssignments] = useState<TrainingAssignmentDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [assignOpen, setAssignOpen] = useState(false);
  const [courseId, setCourseId] = useState('');
  const [targetScope, setTargetScope] = useState<
    'EMPLOYEES' | 'DEPARTMENT' | 'TEAM'
  >('EMPLOYEES');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );

  const reload = useCallback(async () => {
    const [dashRes, courseRes] = await Promise.all([
      getTrainingDashboardAction({ pageSize: 50 }),
      listTrainingCoursesAction({ pageSize: 50 }),
    ]);
    setLoading(false);
    if (dashRes.ok) setAssignments(dashRes.data.assignments);
    if (courseRes.ok) {
      setCourses(courseRes.data.courses.filter((c) => c.isActive && !c.isArchived));
      if (!courseId && courseRes.data.courses[0]) {
        setCourseId(courseRes.data.courses[0].id);
      }
    }
  }, [courseId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getTrainingDashboardAction({ pageSize: 50 }),
      listTrainingCoursesAction({ pageSize: 50 }),
    ]).then(([dashRes, courseRes]) => {
      if (!active) return;
      setLoading(false);
      if (dashRes.ok) setAssignments(dashRes.data.assignments);
      if (courseRes.ok) {
        const activeList = courseRes.data.courses.filter(
          (c) => c.isActive && !c.isArchived
        );
        setCourses(activeList);
        if (activeList[0]) setCourseId(activeList[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleEmployee = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await assignTrainingCourseAction({
      courseId,
      targetScope,
      employeeIds: selectedEmpIds,
      departmentId: targetScope === 'DEPARTMENT' ? departmentId || null : null,
      teamId: targetScope === 'TEAM' ? teamId || null : null,
      trainerId: trainerId || null,
      dueDate: dueDate || null,
      notes,
    });
    setSubmitting(false);

    if (!res.ok) {
      pushToast({ title: 'Assignment failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: `Assigned course to ${res.data.createdCount} employee(s)`,
      description:
        res.data.skippedExistingCount > 0
          ? `${res.data.skippedExistingCount} already enrolled.`
          : undefined,
      variant: 'success',
    });
    setAssignOpen(false);
    setSelectedEmpIds([]);
    await reload();
  };

  const columns: ColumnDef<TrainingAssignmentDTO>[] = [
    {
      key: 'course',
      header: 'Course',
      render: (r) => (
        <div>
          <span className="font-mono text-[11px] font-semibold text-[#5249C9] mr-1.5">
            {r.courseCode}
          </span>
          <span className="text-xs font-semibold text-slate-900">
            {r.courseTitle}
          </span>
        </div>
      ),
    },
    {
      key: 'emp',
      header: 'Employee',
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900">{r.employeeName}</div>
          <div className="text-[11px] text-slate-500">{r.departmentName}</div>
        </div>
      ),
    },
    {
      key: 'trainer',
      header: 'Trainer / Reviewer',
      render: (r) => (
        <span className="text-xs text-slate-600">{r.trainerName || '—'}</span>
      ),
    },
    {
      key: 'due',
      header: 'Due Date & Status',
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-800">
            {r.status} ({r.progressPct}%)
          </div>
          <div className="text-[11px] text-slate-500">
            {r.dueDate || 'Flexible'}
          </div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Detail',
      className: 'text-right',
      headerClassName: 'text-right',
      render: (r) => (
        <Link
          href={`/hr/training/${r.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Training Assignments"
        subtitle="Assign courses individually or across departments and teams with deadline tracking."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/training"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Training Overview
            </Link>
            {context.canAssignTraining && (
              <button
                type="button"
                onClick={() => setAssignOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Assignment
              </button>
            )}
          </div>
        }
      />

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Loading assignments...
          </div>
        ) : assignments.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No training assignments yet"
            description="Assign a course to employees, a department, or a team."
          />
        ) : (
          <DataTable
            columns={columns}
            data={assignments}
            keyExtractor={(r) => r.id}
          />
        )}
      </div>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Training Course"
        maxWidth="580px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-training-form"
              disabled={submitting || !courseId}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Assigning...' : 'Assign Course'}
            </button>
          </>
        }
      >
        <form
          id="assign-training-form"
          onSubmit={handleAssign}
          className="space-y-3.5 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Training Course *
            </label>
            <select
              required
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.courseCode} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Assignment Target
              </label>
              <select
                value={targetScope}
                onChange={(e) =>
                  setTargetScope(
                    e.target.value as 'EMPLOYEES' | 'DEPARTMENT' | 'TEAM'
                  )
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="EMPLOYEES">Specific Employees</option>
                <option value="DEPARTMENT">Entire Department</option>
                <option value="TEAM">Specific Team</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          {targetScope === 'DEPARTMENT' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Department *
              </label>
              <select
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Select department...</option>
                {departments
                  .filter((d) => d.isActive !== false)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {targetScope === 'TEAM' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Team *
              </label>
              <select
                required
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Select team...</option>
                {teams
                  .filter((t) => t.isActive !== false)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.departmentName})
                    </option>
                  ))}
              </select>
            </div>
          )}

          {targetScope === 'EMPLOYEES' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Select Employees ({selectedEmpIds.length} chosen)
              </label>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                {activeEmployees.map((emp) => (
                  <label
                    key={emp.id}
                    className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedEmpIds.includes(emp.id)}
                      onChange={() => toggleEmployee(emp.id)}
                    />
                    <span className="font-medium text-slate-800">{emp.name}</span>
                    <span className="text-[11px] text-slate-400">
                      ({emp.department})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Trainer / Reviewer
            </label>
            <select
              value={trainerId}
              onChange={(e) => setTrainerId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">Self-paced / HR Review</option>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Instructions / Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-[10px] border border-slate-200 p-2.5 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
