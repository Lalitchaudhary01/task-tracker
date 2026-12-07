'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import {
  acknowledgeOnboardingPolicyAction,
  getMyOnboardingAction,
  selfUpdateOnboardingItemAction,
} from '../actions/onboarding.actions';
import { ONBOARDING_PHASE_OPTIONS } from '../constants/navigation';
import type {
  EmployeeOnboardingDetailDTO,
  EmployeeOnboardingItemDTO,
} from '../types';
import { cn } from '@/lib/utils';

export function MyOnboardingClient() {
  const { pushToast } = useWorkspace();
  const [detail, setDetail] = useState<EmployeeOnboardingDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [docDraft, setDocDraft] = useState<Record<string, string>>({});
  const [ackNotes, setAckNotes] = useState('');

  const reload = useCallback(async () => {
    const res = await getMyOnboardingAction();
    setLoading(false);
    if (res.ok) {
      setDetail(res.data);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getMyOnboardingAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setDetail(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCompleteMyTask = async (
    item: EmployeeOnboardingItemDTO,
    status: 'IN_PROGRESS' | 'COMPLETED'
  ) => {
    setBusyId(item.id);
    const res = await selfUpdateOnboardingItemAction({
      itemId: item.id,
      status,
      employeeNotes: notesDraft[item.id] ?? item.employeeNotes,
      documentId:
        docDraft[item.id] !== undefined
          ? docDraft[item.id] || null
          : item.documentId,
    });
    setBusyId(null);
    if (!res.ok) {
      pushToast({
        title: 'Cannot update task',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({ title: 'Task progress saved', variant: 'success' });
    await reload();
  };

  const handleAcknowledgePolicy = async () => {
    if (!detail) return;
    setBusyId('policy-ack');
    const res = await acknowledgeOnboardingPolicyAction({
      onboardingId: detail.onboarding.id,
      policyKey: 'COMPANY_HANDBOOK_POLICIES',
      notes: ackNotes,
    });
    setBusyId(null);
    if (!res.ok) {
      pushToast({
        title: 'Policy acknowledgement failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({
      title: 'Company policies acknowledged',
      variant: 'success',
    });
    await reload();
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        Loading your onboarding workspace...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Onboarding"
          subtitle="Track your onboarding checklist, document submissions, and company policy sign-off."
        />
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="No active onboarding checklist assigned"
          description="Your HR team has not generated an onboarding checklist for your profile yet. Check My Documents to upload any required onboarding documents early."
          action={
            <Link
              href="/dashboard/my-documents"
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white"
            >
              <FileText className="h-3.5 w-3.5" />
              Open My Documents
            </Link>
          }
        />
      </div>
    );
  }

  const { onboarding, items, acknowledgements, documents } = detail;
  const alreadyAcked = acknowledgements.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Onboarding Checklist"
        subtitle={`${onboarding.onboardingCode} · ${onboarding.templateName || 'Employee Onboarding'} · Joining Date: ${onboarding.joiningDate}`}
        actions={
          <Link
            href="/dashboard/my-documents"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-[#635BDB]" />
            Upload Documents ({documents.length})
          </Link>
        }
      />

      {/* Progress Overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Overall Completion</div>
          <div className="mt-1 text-2xl font-bold text-[#5249C9]">
            {onboarding.progressPct}%
          </div>
          <div className="mt-2 h-2 w-full rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB]"
              style={{ width: `${onboarding.progressPct}%` }}
            />
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Checklist Tasks</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {onboarding.completedItems} / {onboarding.totalItems}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Status: <strong>{onboarding.status}</strong>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Policy Acknowledgement</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck
              className={cn(
                'h-5 w-5',
                alreadyAcked ? 'text-emerald-600' : 'text-amber-500'
              )}
            />
            {alreadyAcked
              ? `Signed on ${acknowledgements[0].acknowledgedAt.slice(0, 10)}`
              : 'Action Required'}
          </div>
        </div>
      </div>

      {/* Policy Acknowledgement Card */}
      <div className="rounded-2xl border border-indigo-200/80 bg-white p-5 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {onboarding.policyTitle}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {onboarding.policySummary}
            </p>
          </div>
          {alreadyAcked && (
            <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Acknowledged
            </span>
          )}
        </div>
        {!alreadyAcked && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <input
              type="text"
              placeholder="Optional acknowledgement note..."
              value={ackNotes}
              onChange={(e) => setAckNotes(e.target.value)}
              className="h-9 flex-1 min-w-[220px] rounded-[10px] border border-slate-200 px-3 text-xs"
            />
            <button
              type="button"
              disabled={busyId === 'policy-ack'}
              onClick={handleAcknowledgePolicy}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {busyId === 'policy-ack'
                ? 'Signing...'
                : 'I Have Read & Acknowledge Policies'}
            </button>
          </div>
        )}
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
            <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                {phaseOpt.label}
              </h3>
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
              {phaseItems.map((item) => {
                const isSelfEditable =
                  item.ownerType === 'EMPLOYEE' &&
                  onboarding.status !== 'COMPLETED' &&
                  onboarding.status !== 'ON_HOLD';

                return (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {item.title}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          Owner: {item.ownerType}
                        </span>
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                            item.status === 'COMPLETED' || item.status === 'SKIPPED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : item.isOverdue
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                          )}
                        >
                          {item.status} · Due {item.dueDate}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{item.description}</p>
                      {item.reviewerComments && (
                        <div className="text-[11px] text-[#5249C9]">
                          HR / Manager feedback: {item.reviewerComments}
                        </div>
                      )}
                    </div>

                    {isSelfEditable ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {item.requiresDocument && (
                          <select
                            value={docDraft[item.id] ?? item.documentId ?? ''}
                            onChange={(e) =>
                              setDocDraft((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="h-8 max-w-[180px] rounded-lg border border-slate-200 bg-white px-2 text-xs"
                          >
                            <option value="">Attach uploaded document...</option>
                            {documents.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {doc.title} ({doc.category})
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="text"
                          placeholder="Notes..."
                          value={notesDraft[item.id] ?? item.employeeNotes}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="h-8 w-40 rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                        {item.status !== 'COMPLETED' ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleCompleteMyTask(item, 'COMPLETED')}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Done
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-4 w-4" />
                            Completed
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                        Managed by {item.ownerType}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
