'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  PauseCircle,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import {
  getEmployeeOnboardingDetailAction,
  updateOnboardingItemByHrAction,
  updateOnboardingRecordStatusAction,
} from '../actions/onboarding.actions';
import { ONBOARDING_PHASE_OPTIONS, ONBOARDING_STATUS_OPTIONS } from '../constants/navigation';
import type {
  EmployeeOnboardingDetailDTO,
  EmployeeOnboardingItemDTO,
  HrAccessContextDTO,
  OnboardingItemStatusKey,
} from '../types';
import { cn } from '@/lib/utils';

export function HrOnboardingDetailClient({
  context,
  onboardingId,
}: {
  context: HrAccessContextDTO;
  onboardingId: string;
}) {
  const { teamMembers, pushToast } = useWorkspace();
  const [detail, setDetail] = useState<EmployeeOnboardingDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdReason, setHoldReason] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );

  const reloadDetail = useCallback(async () => {
    const res = await getEmployeeOnboardingDetailAction(onboardingId);
    setLoading(false);
    if (res.ok) {
      setDetail(res.data);
    } else {
      pushToast({
        title: 'Cannot load onboarding record',
        description: res.error,
        variant: 'danger',
      });
    }
  }, [onboardingId, pushToast]);

  useEffect(() => {
    let active = true;
    void getEmployeeOnboardingDetailAction(onboardingId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setDetail(res.data);
    });
    return () => {
      active = false;
    };
  }, [onboardingId]);

  const handleItemUpdate = async (
    item: EmployeeOnboardingItemDTO,
    patch: {
      status?: OnboardingItemStatusKey;
      assignedToId?: string | null;
      reviewerComments?: string;
    }
  ) => {
    setBusyItemId(item.id);
    const res = await updateOnboardingItemByHrAction({
      itemId: item.id,
      ...patch,
    });
    setBusyItemId(null);
    if (!res.ok) {
      pushToast({
        title: 'Task update failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({ title: 'Checklist updated', variant: 'success' });
    await reloadDetail();
  };

  const handleStatusChange = async (
    status: 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD',
    reason = ''
  ) => {
    const res = await updateOnboardingRecordStatusAction({
      onboardingId,
      status,
      holdReason: reason,
    });
    if (!res.ok) {
      pushToast({
        title: 'Onboarding status update failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({
      title:
        status === 'COMPLETED'
          ? 'Onboarding finalized & completed'
          : 'Onboarding status updated',
      variant: 'success',
    });
    setHoldModalOpen(false);
    await reloadDetail();
  };

  if (loading || !detail) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        {loading ? 'Loading onboarding checklist...' : 'Onboarding record unavailable.'}
      </div>
    );
  }

  const { onboarding, items, acknowledgements, documents } = detail;
  const canEditItems = context.canManageOnboarding || context.canCompleteOnboarding;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${onboarding.onboardingCode} — ${onboarding.employeeName}`}
        subtitle={`${onboarding.departmentName} · ${onboarding.roleTitle} · Joining ${onboarding.joiningDate}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/onboarding"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Records
            </Link>
            <Link
              href={`/hr/documents/${onboarding.employeeId}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5" />
              Employee Documents ({documents.length})
            </Link>
            {onboarding.status !== 'COMPLETED' && context.canManageOnboarding && (
              <button
                type="button"
                onClick={() =>
                  onboarding.status === 'ON_HOLD'
                    ? handleStatusChange('IN_PROGRESS')
                    : setHoldModalOpen(true)
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                {onboarding.status === 'ON_HOLD' ? 'Resume Onboarding' : 'Put On Hold'}
              </button>
            )}
            {onboarding.status !== 'COMPLETED' && context.canCompleteOnboarding && (
              <button
                type="button"
                onClick={() => handleStatusChange('COMPLETED')}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve &amp; Complete Onboarding
              </button>
            )}
          </div>
        }
      />

      {/* Summary Banner */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-slate-400">Overall Progress</div>
          <div className="mt-1 text-xl font-bold text-[#5249C9]">
            {onboarding.progressPct}%
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB]"
              style={{ width: `${onboarding.progressPct}%` }}
            />
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Checklist Status</div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {ONBOARDING_STATUS_OPTIONS.find((s) => s.value === onboarding.status)
              ?.label ?? onboarding.status}
          </div>
          <div className="text-[11px] text-slate-500">
            {onboarding.mandatoryRemaining} mandatory remaining
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Policy Acknowledgement</div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ShieldCheck
              className={cn(
                'h-4 w-4',
                acknowledgements.length > 0 ? 'text-emerald-600' : 'text-amber-500'
              )}
            />
            {acknowledgements.length > 0 ? 'Signed' : 'Pending Employee Sign-off'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">HR Owner / Manager</div>
          <div className="mt-1 text-xs font-semibold text-slate-800">
            HR: {onboarding.hrOwnerName || '—'}
          </div>
          <div className="text-xs text-slate-500">
            Mgr: {onboarding.managerName || '—'}
          </div>
        </div>
      </div>

      {/* Phased Checklist */}
      {ONBOARDING_PHASE_OPTIONS.map((phaseOpt) => {
        const phaseItems = items.filter((i) => i.phase === phaseOpt.value);
        if (phaseItems.length === 0) return null;

        return (
          <div
            key={phaseOpt.value}
            className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden"
          >
            <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                {phaseOpt.label}
              </h2>
              <span className="text-[11px] text-slate-500">
                {
                  phaseItems.filter(
                    (i) => i.status === 'COMPLETED' || i.status === 'SKIPPED'
                  ).length
                }{' '}
                / {phaseItems.length} finished
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {phaseItems.map((item) => (
                <div
                  key={item.id}
                  className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.title}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {item.ownerType}
                      </span>
                      {item.isMandatory && (
                        <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#5249C9]">
                          Mandatory
                        </span>
                      )}
                      {item.isOverdue && (
                        <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          Overdue ({item.dueDate})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">{item.description}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                      <span>Due: {item.dueDate}</span>
                      {item.documentTitle && (
                        <span className="text-emerald-700 font-medium">
                          Attached Doc: {item.documentTitle}
                        </span>
                      )}
                      {item.employeeNotes && (
                        <span className="text-slate-700">
                          Employee note: “{item.employeeNotes}”
                        </span>
                      )}
                    </div>
                  </div>

                  {canEditItems && onboarding.status !== 'COMPLETED' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        disabled={busyItemId === item.id}
                        value={item.assignedToId ?? ''}
                        onChange={(e) =>
                          handleItemUpdate(item, {
                            assignedToId: e.target.value || null,
                          })
                        }
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {activeEmployees.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>

                      <select
                        disabled={busyItemId === item.id}
                        value={item.status}
                        onChange={(e) =>
                          handleItemUpdate(item, {
                            status: e.target.value as OnboardingItemStatusKey,
                          })
                        }
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium"
                      >
                        <option value="PENDING">Pending</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="SKIPPED">Skipped</option>
                      </select>

                      <input
                        type="text"
                        placeholder="HR/Manager comment..."
                        value={commentDrafts[item.id] ?? item.reviewerComments}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        onBlur={(e) => {
                          if (e.target.value !== item.reviewerComments) {
                            void handleItemUpdate(item, {
                              reviewerComments: e.target.value,
                            });
                          }
                        }}
                        className="h-8 w-44 rounded-lg border border-slate-200 px-2.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Hold Modal */}
      <Modal
        open={holdModalOpen}
        onClose={() => setHoldModalOpen(false)}
        title="Put Onboarding On Hold"
        maxWidth="440px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setHoldModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleStatusChange('ON_HOLD', holdReason)}
              className="h-9 rounded-[10px] bg-amber-600 px-4 text-xs font-semibold text-white"
            >
              Confirm Hold
            </button>
          </>
        }
      >
        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-slate-700">
            Reason for Pause / Hold
          </label>
          <textarea
            rows={3}
            value={holdReason}
            onChange={(e) => setHoldReason(e.target.value)}
            placeholder="e.g., Joining date postponed by 2 weeks..."
            className="w-full rounded-[10px] border border-slate-200 p-2.5 text-sm"
          />
        </div>
      </Modal>
    </div>
  );
}
