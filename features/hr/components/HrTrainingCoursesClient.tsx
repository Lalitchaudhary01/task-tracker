'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Clock,
  Edit3,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import {
  createTrainingCourseAction,
  listTrainingCoursesAction,
  toggleTrainingCourseArchiveAction,
  updateTrainingCourseAction,
} from '../actions/training.actions';
import { TRAINING_CATEGORY_OPTIONS } from '../constants/navigation';
import type { HrAccessContextDTO, TrainingCourseDTO } from '../types';
import { cn } from '@/lib/utils';

export function HrTrainingCoursesClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const { departments, roles, pushToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [courses, setCourses] = useState<TrainingCourseDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingCourseDTO | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(TRAINING_CATEGORY_OPTIONS[0]);
  const [departmentId, setDepartmentId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [materialTitle, setMaterialTitle] = useState('');
  const [materialUrl, setMaterialUrl] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('30');
  const [isMandatory, setIsMandatory] = useState(false);
  const [hasAssessment, setHasAssessment] = useState(false);
  const [passingScore, setPassingScore] = useState('70');
  const [renewalDays, setRenewalDays] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reloadCourses = useCallback(async () => {
    const res = await listTrainingCoursesAction({
      search,
      category: categoryFilter,
      includeArchived,
      pageSize: 50,
    });
    setLoading(false);
    if (res.ok) setCourses(res.data.courses);
  }, [search, categoryFilter, includeArchived]);

  useEffect(() => {
    let active = true;
    void listTrainingCoursesAction({
      search,
      category: categoryFilter,
      includeArchived,
      pageSize: 50,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setCourses(res.data.courses);
    });
    return () => {
      active = false;
    };
  }, [search, categoryFilter, includeArchived]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory(TRAINING_CATEGORY_OPTIONS[0]);
    setDepartmentId('');
    setRoleId('');
    setMaterialTitle('');
    setMaterialUrl('');
    setEstimatedMinutes('30');
    setIsMandatory(false);
    setHasAssessment(false);
    setPassingScore('70');
    setRenewalDays('');
    setModalOpen(true);
  };

  const openEditModal = (c: TrainingCourseDTO) => {
    setEditing(c);
    setTitle(c.title);
    setDescription(c.description);
    setCategory(c.category);
    setDepartmentId(c.departmentId ?? '');
    setRoleId(c.roleId ?? '');
    setMaterialTitle(c.materialTitle);
    setMaterialUrl(c.materialUrl);
    setEstimatedMinutes(String(c.estimatedMinutes));
    setIsMandatory(c.isMandatory);
    setHasAssessment(c.hasAssessment);
    setPassingScore(String(c.passingScore ?? 70));
    setRenewalDays(c.renewalDays ? String(c.renewalDays) : '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const payload = {
      title,
      description,
      category,
      departmentId: departmentId || null,
      roleId: roleId || null,
      materialTitle,
      materialUrl,
      estimatedMinutes: Number(estimatedMinutes) || 30,
      isMandatory,
      hasAssessment,
      passingScore: hasAssessment ? Number(passingScore) || 70 : null,
      renewalDays: renewalDays ? Number(renewalDays) : null,
    };
    const res = editing
      ? await updateTrainingCourseAction({ ...payload, courseId: editing.id })
      : await createTrainingCourseAction(payload);
    setSubmitting(false);

    if (!res.ok) {
      pushToast({ title: 'Course save failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: editing ? 'Training course updated' : 'Training course created',
      variant: 'success',
    });
    setModalOpen(false);
    await reloadCourses();
  };

  const handleArchiveToggle = async (c: TrainingCourseDTO) => {
    const res = await toggleTrainingCourseArchiveAction({
      courseId: c.id,
      isArchived: !c.isArchived,
    });
    if (!res.ok) {
      pushToast({ title: 'Action failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: c.isArchived ? 'Course restored' : 'Course archived',
      variant: 'success',
    });
    await reloadCourses();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Training Course Catalog"
        subtitle="Define internal enablement courses, reference materials, passing scores, and renewal cadence."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/training"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Training Overview
            </Link>
            {context.canManageTraining && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Course
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4">
        <div className="w-full sm:w-72">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search course code, title..."
          />
        </div>
        <FilterDropdown
          label="Category"
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: 'ALL', label: 'All Categories' },
            ...TRAINING_CATEGORY_OPTIONS.map((c) => ({ value: c, label: c })),
          ]}
        />
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          Show archived
        </label>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Loading courses...
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="No training courses yet"
          description="Create your first internal enablement or compliance course."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {courses.map((course) => (
            <div
              key={course.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
                      {course.courseCode}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">
                      {course.title}
                    </h3>
                    {course.isMandatory && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                        Mandatory
                      </span>
                    )}
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                        course.isArchived
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-emerald-50 text-emerald-700'
                      )}
                    >
                      {course.isArchived ? 'Archived' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{course.description}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                <span>Category: {course.category}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {course.estimatedMinutes} mins
                </span>
                <span>
                  Enrolled: {course.assignmentCount} ({course.completedCount} completed)
                </span>
                {course.hasAssessment && (
                  <span>Pass score: {course.passingScore ?? 70}%</span>
                )}
              </div>

              {course.materialUrl && (
                <a
                  href={course.materialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5249C9] hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  {course.materialTitle || 'Open Course Reference Material'}
                </a>
              )}

              {context.canManageTraining && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(course)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3 w-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleArchiveToggle(course)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Archive className="h-3 w-3" />
                    {course.isArchived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Course: ${editing.courseCode}` : 'Create Training Course'}
        maxWidth="620px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="training-course-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Course'}
            </button>
          </>
        }
      >
        <form
          id="training-course-form"
          onSubmit={handleSave}
          className="space-y-3.5 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Course Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-[10px] border border-slate-200 p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                {TRAINING_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Estimated Duration (minutes)
              </label>
              <input
                type="number"
                min={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">Company-wide</option>
                {departments
                  .filter((d) => d.isActive !== false)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Role
              </label>
              <select
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">All Roles</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Material Title
              </label>
              <input
                type="text"
                value={materialTitle}
                onChange={(e) => setMaterialTitle(e.target.value)}
                placeholder="e.g., Security Playbook PDF"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Material URL / Handbook Path
              </label>
              <input
                type="text"
                value={materialUrl}
                onChange={(e) => setMaterialUrl(e.target.value)}
                placeholder="https://... or /dashboard/my-documents"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Certificate Renewal (days, optional)
              </label>
              <input
                type="number"
                min={30}
                value={renewalDays}
                onChange={(e) => setRenewalDays(e.target.value)}
                placeholder="e.g., 365"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            {hasAssessment && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Passing Score (%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
                />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isMandatory}
                onChange={(e) => setIsMandatory(e.target.checked)}
              />
              Mandatory Compliance Training
            </label>
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasAssessment}
                onChange={(e) => setHasAssessment(e.target.checked)}
              />
              Requires Passing Assessment Score
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
}
