'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  Copy,
  Edit3,
  FileStack,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import {
  createOnboardingTemplateAction,
  duplicateOnboardingTemplateAction,
  listOnboardingTemplatesAction,
  toggleOnboardingTemplateStateAction,
  updateOnboardingTemplateAction,
} from '../actions/onboarding.actions';
import {
  EMPLOYEE_DOCUMENT_CATEGORIES,
  EMPLOYMENT_TYPE_OPTIONS,
  ONBOARDING_PHASE_OPTIONS,
} from '../constants/navigation';
import type {
  EmployeeDocumentCategoryKey,
  HrAccessContextDTO,
  OnboardingOwnerTypeKey,
  OnboardingPhaseKey,
  OnboardingTemplateDTO,
} from '../types';
import type { EmploymentType } from '@/types';
import { cn } from '@/lib/utils';

interface DraftTemplateItem {
  phase: OnboardingPhaseKey;
  title: string;
  description: string;
  ownerType: OnboardingOwnerTypeKey;
  dueDaysOffset: number;
  isMandatory: boolean;
  requiresDocument: boolean;
  documentCategory: EmployeeDocumentCategoryKey | null;
}

export function HrOnboardingTemplatesClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const { departments, roles, pushToast } = useWorkspace();
  const [templates, setTemplates] = useState<OnboardingTemplateDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OnboardingTemplateDTO | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [policyTitle, setPolicyTitle] = useState(
    'ArthoVista Employee Handbook & Workplace Policies'
  );
  const [policySummary, setPolicySummary] = useState(
    'Code of conduct, information security, confidentiality, leave policy, and acceptable workspace usage guidelines.'
  );
  const [requiredDocCategories, setRequiredDocCategories] = useState<
    EmployeeDocumentCategoryKey[]
  >(['IDENTITY_PROOF', 'PAN_CARD', 'OFFER_LETTER', 'NDA_EMPLOYMENT_AGREEMENT']);
  const [items, setItems] = useState<DraftTemplateItem[]>([
    {
      phase: 'FIRST_DAY',
      title: 'Workspace access & orientation',
      description: 'Verify credentials and team welcome.',
      ownerType: 'HR',
      dueDaysOffset: 0,
      isMandatory: true,
      requiresDocument: false,
      documentCategory: null,
    },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const reloadTemplates = async (includeArchived = showArchived) => {
    const res = await listOnboardingTemplatesAction({ includeArchived });
    setLoading(false);
    if (res.ok) {
      setTemplates(res.data);
    }
  };

  useEffect(() => {
    let active = true;
    void listOnboardingTemplatesAction({ includeArchived: showArchived }).then(
      (res) => {
        if (!active) return;
        setLoading(false);
        if (res.ok) setTemplates(res.data);
      }
    );
    return () => {
      active = false;
    };
  }, [showArchived]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setDepartmentId('');
    setRoleId('');
    setEmploymentType('');
    setPolicyTitle('ArthoVista Employee Handbook & Workplace Policies');
    setPolicySummary(
      'Code of conduct, information security, confidentiality, leave policy, and acceptable workspace usage guidelines.'
    );
    setRequiredDocCategories([
      'IDENTITY_PROOF',
      'PAN_CARD',
      'OFFER_LETTER',
      'NDA_EMPLOYMENT_AGREEMENT',
    ]);
    setItems([
      {
        phase: 'FIRST_DAY',
        title: 'Workspace access & orientation',
        description: 'Verify credentials and team welcome.',
        ownerType: 'HR',
        dueDaysOffset: 0,
        isMandatory: true,
        requiresDocument: false,
        documentCategory: null,
      },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (tpl: OnboardingTemplateDTO) => {
    setEditing(tpl);
    setName(tpl.name);
    setDescription(tpl.description);
    setDepartmentId(tpl.departmentId ?? '');
    setRoleId(tpl.roleId ?? '');
    setEmploymentType(tpl.employmentType ?? '');
    setPolicyTitle(tpl.policyTitle);
    setPolicySummary(tpl.policySummary);
    setRequiredDocCategories(tpl.requiredDocCategories);
    setItems(
      tpl.items.map((it) => ({
        phase: it.phase,
        title: it.title,
        description: it.description,
        ownerType: it.ownerType,
        dueDaysOffset: it.dueDaysOffset,
        isMandatory: it.isMandatory,
        requiresDocument: it.requiresDocument,
        documentCategory: it.documentCategory,
      }))
    );
    setModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const payload = {
      name,
      description,
      departmentId: departmentId || null,
      roleId: roleId || null,
      employmentType: (employmentType as EmploymentType) || null,
      requiredDocCategories,
      policyTitle,
      policySummary,
      items,
    };

    const res = editing
      ? await updateOnboardingTemplateAction({
          ...payload,
          templateId: editing.id,
        })
      : await createOnboardingTemplateAction(payload);
    setSubmitting(false);

    if (!res.ok) {
      pushToast({
        title: 'Template save failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({
      title: editing ? 'Onboarding template updated' : 'Onboarding template created',
      variant: 'success',
    });
    setModalOpen(false);
    await reloadTemplates();
  };

  const handleDuplicate = async (templateId: string) => {
    const res = await duplicateOnboardingTemplateAction(templateId);
    if (!res.ok) {
      pushToast({ title: 'Duplicate failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Template duplicated', variant: 'success' });
    await reloadTemplates();
  };

  const handleToggleState = async (
    tpl: OnboardingTemplateDTO,
    patch: { isActive?: boolean; isArchived?: boolean }
  ) => {
    const res = await toggleOnboardingTemplateStateAction({
      templateId: tpl.id,
      ...patch,
    });
    if (!res.ok) {
      pushToast({ title: 'Update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Template updated', variant: 'success' });
    await reloadTemplates();
  };

  const toggleDocCategory = (cat: EmployeeDocumentCategoryKey) => {
    setRequiredDocCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding Templates"
        subtitle="Configure reusable, role- and department-targeted onboarding checklists, document requirements, and company policies."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/onboarding"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Onboarding
            </Link>
            <button
              type="button"
              onClick={() => setShowArchived((s) => !s)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {showArchived ? 'Hide Archived' : 'Show Archived'}
            </button>
            {context.canManageOnboarding && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Template
              </button>
            )}
          </div>
        }
      />

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Loading templates...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <FileStack className="h-4 w-4 text-[#635BDB]" />
                    <h3 className="text-sm font-bold text-slate-900">{tpl.name}</h3>
                    {tpl.isDefault && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-[#5249C9]">
                        Default
                      </span>
                    )}
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                        tpl.isArchived
                          ? 'bg-slate-100 text-slate-500'
                          : tpl.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      )}
                    >
                      {tpl.isArchived
                        ? 'Archived'
                        : tpl.isActive
                        ? 'Active'
                        : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{tpl.description}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                <div>
                  <span className="text-slate-400 block">Tasks</span>
                  <strong className="text-slate-900">{tpl.itemCount} items</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Target Dept / Type</span>
                  <strong className="text-slate-900">
                    {tpl.departmentName || 'All'}{' '}
                    {tpl.employmentType ? `· ${tpl.employmentType}` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Assigned Uses</span>
                  <strong className="text-slate-900">{tpl.usageCount}</strong>
                </div>
              </div>

              {context.canManageOnboarding && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  {!tpl.isArchived && (
                    <button
                      type="button"
                      onClick={() => openEditModal(tpl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicate(tpl.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    Duplicate
                  </button>
                  {!tpl.isArchived && (
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleState(tpl, { isActive: !tpl.isActive })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Power className="h-3 w-3" />
                      {tpl.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleState(tpl, { isArchived: !tpl.isArchived })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Archive className="h-3 w-3" />
                    {tpl.isArchived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Template Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Template: ${editing.name}` : 'Create Onboarding Template'}
        subtitle="Define checklist phases, ownership (Employee/Manager/HR/IT), offsets, and document requirements."
        maxWidth="760px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="onboarding-template-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Template'}
            </button>
          </>
        }
      >
        <form
          id="onboarding-template-form"
          onSubmit={handleSaveTemplate}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Template Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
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
                <option value="">All Departments</option>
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
                Employment Type
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">All Employment Types</option>
                {EMPLOYMENT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Policy Acknowledgement Title
              </label>
              <input
                type="text"
                value={policyTitle}
                onChange={(e) => setPolicyTitle(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="font-semibold text-slate-700 mb-1.5">
              Required Document Categories
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EMPLOYEE_DOCUMENT_CATEGORIES.slice(0, 11).map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => toggleDocCategory(cat.value)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                    requiredDocCategories.includes(cat.value)
                      ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                      : 'border-slate-200 bg-white text-slate-600'
                  )}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                Checklist Items ({items.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      phase: 'FIRST_WEEK',
                      title: '',
                      description: '',
                      ownerType: 'HR',
                      dueDaysOffset: 5,
                      isMandatory: true,
                      requiresDocument: false,
                      documentCategory: null,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3 w-3" />
                Add Task
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                    <select
                      value={item.phase}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, phase: e.target.value as OnboardingPhaseKey }
                              : x
                          )
                        )
                      }
                      className="sm:col-span-3 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      {ONBOARDING_PHASE_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Task title"
                      value={item.title}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, title: e.target.value } : x
                          )
                        )
                      }
                      className="sm:col-span-4 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <select
                      value={item.ownerType}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  ownerType: e.target.value as OnboardingOwnerTypeKey,
                                }
                              : x
                          )
                        )
                      }
                      className="sm:col-span-2 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="EMPLOYEE">Employee</option>
                      <option value="HR">HR</option>
                      <option value="MANAGER">Manager</option>
                      <option value="IT">IT</option>
                    </select>
                    <input
                      type="number"
                      title="Offset days relative to joining date"
                      value={item.dueDaysOffset}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, dueDaysOffset: Number(e.target.value) }
                              : x
                          )
                        )
                      }
                      className="sm:col-span-2 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="sm:col-span-1 flex h-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={item.isMandatory}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, isMandatory: e.target.checked } : x
                            )
                          )
                        }
                      />
                      Mandatory
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={item.requiresDocument}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, requiresDocument: e.target.checked }
                                : x
                            )
                          )
                        }
                      />
                      Requires Document
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
