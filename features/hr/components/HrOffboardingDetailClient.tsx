'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GitPullRequest,
  History,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import {
  cancelOffboardingCaseAction,
  completeOffboardingCaseAction,
  decideOffboardingApprovalAction,
  executeOffboardingHandoverAction,
  getOffboardingCaseDetailAction,
  updateOffboardingTaskAction,
} from '../actions/offboarding.actions';
import { EMPLOYEE_DOCUMENT_CATEGORIES } from '../constants/navigation';
import type {
  EmployeeDocumentDTO,
  HrAccessContextDTO,
  OffboardingApprovalTypeKey,
  OffboardingCaseDetailDTO,
  OffboardingTaskStatusKey,
} from '../types';
import { cn } from '@/lib/utils';

const HrDocumentUploadModal = dynamic(
  () => import('./HrDocumentUploadModal').then((m) => m.HrDocumentUploadModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const HrDocumentDetailsDrawer = dynamic(
  () => import('./HrDocumentDetailsDrawer').then((m) => m.HrDocumentDetailsDrawer),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

type TabKey = 'checklist' | 'handover' | 'approvals' | 'documents' | 'timeline';

const CATEGORY_MAP = new Map(
  EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => [c.value, c.label])
);

export function HrOffboardingDetailClient({
  context,
  caseId,
}: {
  context: HrAccessContextDTO;
  caseId: string;
}) {
  const { teamMembers, pushToast, refreshWorkspace } = useWorkspace();

  const [detail, setDetail] = useState<OffboardingCaseDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('checklist');
  const [busy, setBusy] = useState(false);

  // Handover form states
  const [projectTransfers, setProjectTransfers] = useState<Record<string, string>>(
    {}
  );
  const [removeMemberProjectIds, setRemoveMemberProjectIds] = useState<Set<string>>(
    new Set()
  );
  const [openTasksSuccessorId, setOpenTasksSuccessorId] = useState('');
  const [reportingSuccessorId, setReportingSuccessorId] = useState('');
  const [leadSuccessorId, setLeadSuccessorId] = useState('');

  // Approval comments
  const [approvalComments, setApprovalComments] = useState<Record<string, string>>(
    {}
  );

  // Override / Cancel Modals
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [overrideUsed, setOverrideUsed] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Exit Document Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [replacingDoc, setReplacingDoc] = useState<EmployeeDocumentDTO | null>(null);
  const [drawerDocId, setDrawerDocId] = useState<string | null>(null);

  const reloadDetail = useCallback(async () => {
    const res = await getOffboardingCaseDetailAction(caseId);
    setLoading(false);
    if (res.ok) {
      setDetail(res.data);
    } else {
      pushToast({
        title: 'Cannot load offboarding case',
        description: res.error,
        variant: 'danger',
      });
    }
  }, [caseId, pushToast]);

  useEffect(() => {
    let active = true;
    void getOffboardingCaseDetailAction(caseId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setDetail(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [caseId]);

  if (loading && !detail) {
    return (
      <div className="mx-auto max-w-[1400px] rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        Loading offboarding dossier...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
        <div className="text-sm font-bold text-slate-900">
          Offboarding Case Unavailable
        </div>
        <Link
          href="/hr/offboarding"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white"
        >
          Back to Offboarding
        </Link>
      </div>
    );
  }

  const {
    caseData,
    tasks,
    approvals,
    history,
    handoverInventory,
    exitDocuments,
    storageConfigured,
    storageNotice,
    completionReadiness,
  } = detail;

  const isClosed =
    caseData.status === 'COMPLETED' || caseData.status === 'CANCELLED';
  const isSelfCase = caseData.employeeId === context.userId;

  const activeSuccessors = teamMembers.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      !m.deletedAt &&
      m.id !== caseData.employeeId
  );

  const handleTaskStatusChange = async (
    taskId: string,
    status: OffboardingTaskStatusKey
  ) => {
    setBusy(true);
    const res = await updateOffboardingTaskAction({ taskId, status });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: `Task updated to ${status}`, variant: 'success' });
    await reloadDetail();
  };

  const handleTaskLinkDoc = async (taskId: string, documentId: string) => {
    setBusy(true);
    const res = await updateOffboardingTaskAction({
      taskId,
      documentId: documentId || null,
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Failed to link document', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Document linked to checklist item', variant: 'success' });
    await reloadDetail();
  };

  const handleExecuteHandover = async () => {
    const projectOwnerTransfers = Object.entries(projectTransfers)
      .filter(([, newOwnerId]) => Boolean(newOwnerId))
      .map(([projectId, newOwnerId]) => ({ projectId, newOwnerId }));

    setBusy(true);
    const res = await executeOffboardingHandoverAction({
      caseId: caseData.id,
      projectOwnerTransfers,
      removeMembershipProjectIds: Array.from(removeMemberProjectIds),
      openTasksReassignToUserId: openTasksSuccessorId || null,
      reportingReassignToUserId: reportingSuccessorId || null,
      leadTeamReassignToUserId: leadSuccessorId || null,
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Handover failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: 'Handover executed',
      description: `${res.data.transferredProjects} project owner(s), ${res.data.reassignedOpenTasks} open task(s), ${res.data.removedMemberships} membership(s) updated.`,
      variant: 'success',
    });
    setProjectTransfers({});
    setRemoveMemberProjectIds(new Set());
    await refreshWorkspace();
    await reloadDetail();
  };

  const handleApproval = async (
    approvalType: OffboardingApprovalTypeKey,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    setBusy(true);
    const res = await decideOffboardingApprovalAction({
      caseId: caseData.id,
      approvalType,
      decision,
      comments: approvalComments[approvalType] ?? '',
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Approval failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: `${approvalType} ${decision.toLowerCase()}`,
      variant: decision === 'APPROVED' ? 'success' : 'warning',
    });
    await reloadDetail();
  };

  const handleFinalizeExit = async () => {
    setBusy(true);
    const res = await completeOffboardingCaseAction({
      caseId: caseData.id,
      overrideUsed,
      overrideReason: overrideReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Completion blocked', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: `Offboarding ${res.data.caseNumber} completed`,
      description: 'Employee deactivated and Finance, Drive, Vault, and active sessions revoked.',
      variant: 'success',
    });
    setCompleteModalOpen(false);
    await refreshWorkspace();
    await reloadDetail();
  };

  const handleCancelCase = async () => {
    setBusy(true);
    const res = await cancelOffboardingCaseAction({
      caseId: caseData.id,
      reason: cancelReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      pushToast({ title: 'Cancel failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({ title: 'Offboarding case cancelled', variant: 'warning' });
    setCancelModalOpen(false);
    await reloadDetail();
  };

  const tabs: Array<{
    key: TabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'checklist', label: `Checklist (${caseData.completedTaskCount}/${caseData.totalTaskCount})`, icon: ClipboardCheck },
    { key: 'handover', label: 'Project & Task Handover', icon: GitPullRequest },
    { key: 'approvals', label: `Approvals (${caseData.approvedCount}/${caseData.totalApprovalCount})`, icon: ShieldCheck },
    { key: 'documents', label: `Exit Documents (${exitDocuments.length})`, icon: FileText },
    { key: 'timeline', label: 'Access & Timeline', icon: History },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title={`${caseData.caseNumber} — ${caseData.employeeName}`}
        subtitle={`${caseData.exitType} · LWD: ${caseData.lastWorkingDay} · ${caseData.departmentName} · Employee Status: ${caseData.employeeStatus}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/offboarding"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Cases
            </Link>
            {!isClosed && context.canManageOffboarding && (
              <button
                type="button"
                onClick={() => {
                  setCancelReason('');
                  setCancelModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-white px-3.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                Cancel Case
              </button>
            )}
            {!isClosed && context.canCompleteOffboarding && !isSelfCase && (
              <button
                type="button"
                onClick={() => {
                  setOverrideUsed(false);
                  setOverrideReason('');
                  setCompleteModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Lock className="h-3.5 w-3.5" />
                Finalize Exit &amp; Revoke Access
              </button>
            )}
          </div>
        }
      />

      {isSelfCase && !isClosed && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Separation of duties: You cannot approve or complete your own offboarding case.
          </span>
        </div>
      )}

      {/* Case Overview Strip */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-5">
        <div>
          <div className="text-[11px] text-slate-400">Case Status</div>
          <div className="mt-0.5 font-bold text-slate-900">
            {caseData.status.replace(/_/g, ' ')}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Account Status</div>
          <div className="mt-0.5 font-bold text-slate-900">
            {caseData.employeeStatus}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">HR Owner / Manager</div>
          <div className="mt-0.5 font-medium text-slate-800">
            {caseData.hrOwnerName || '—'} / {caseData.managerName || '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Exit Reason</div>
          <div className="mt-0.5 truncate font-medium text-slate-800">
            {caseData.exitReason}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Access Revocation</div>
          <div className="mt-0.5 font-semibold text-slate-900">
            {caseData.accessRevokedAt
              ? `Revoked (${caseData.accessRevokedAt.slice(0, 10)})`
              : 'Pending completion'}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                active
                  ? 'bg-[#635BDB] text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHECKLIST */}
      {activeTab === 'checklist' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-semibold text-slate-900">
            Offboarding Checklist ({caseData.completedTaskCount} of {caseData.totalTaskCount} finished)
          </div>
          <div className="space-y-2.5">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200/80 p-3.5 text-xs lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {task.sortOrder}. {task.title}
                    </span>
                    {task.isRequired ? (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                        Required
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                        Optional
                      </span>
                    )}
                    {task.documentTitle && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                        Doc: {task.documentTitle}
                      </span>
                    )}
                  </div>
                  {task.description && (
                    <p className="text-[11px] text-slate-500">{task.description}</p>
                  )}
                  <div className="text-[11px] text-slate-400">
                    Due: {task.dueDate || '—'} · Assignee: {task.assignedToName || 'Unassigned'}
                    {task.completedAt && ` · Completed ${task.completedAt.slice(0, 10)}`}
                  </div>
                </div>

                {!isClosed && context.canManageOffboarding ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Link document for ${task.title}`}
                      value={task.documentId ?? ''}
                      disabled={busy}
                      onChange={(e) => void handleTaskLinkDoc(task.id, e.target.value)}
                      className="h-8 max-w-[180px] rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                    >
                      <option value="">Link exit doc...</option>
                      {exitDocuments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Status for ${task.title}`}
                      value={task.status}
                      disabled={busy}
                      onChange={(e) =>
                        void handleTaskStatusChange(
                          task.id,
                          e.target.value as OffboardingTaskStatusKey
                        )
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="SKIPPED">Skipped</option>
                    </select>
                  </div>
                ) : (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700">
                    {task.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: PROJECT & TASK HANDOVER */}
      {activeTab === 'handover' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="text-slate-500">Owned Projects</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {handoverInventory.ownedProjects.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="text-slate-500">Project Memberships</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {handoverInventory.memberProjects.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="text-slate-500">Open Assigned Tasks</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {handoverInventory.openAssignedTasks.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="text-slate-500">Completed History (Preserved)</div>
              <div className="mt-1 text-xl font-bold text-emerald-700">
                {handoverInventory.completedTaskHistoryCount}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Owned Projects &amp; Active Memberships
              </h3>
              <p className="text-slate-500">
                Transfer project ownership before removing active memberships. Completed tasks and historical audit logs remain untouched.
              </p>

              {handoverInventory.ownedProjects.length === 0 ? (
                <p className="mt-2 text-slate-500">No owned projects remaining.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {handoverInventory.ownedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 p-3"
                    >
                      <div>
                        <strong>{proj.code} · {proj.name}</strong>
                        <div className="text-[11px] text-slate-400">
                          Status: {proj.status} · Open tasks: {proj.openTaskCount}
                        </div>
                      </div>
                      {!isClosed && context.canManageOffboarding && (
                        <select
                          value={projectTransfers[proj.id] ?? ''}
                          onChange={(e) =>
                            setProjectTransfers((prev) => ({
                              ...prev,
                              [proj.id]: e.target.value,
                            }))
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="">Keep current owner</option>
                          {activeSuccessors.map((u) => (
                            <option key={u.id} value={u.id}>
                              Transfer to {u.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {handoverInventory.memberProjects.filter((m) => !m.isOwner).length > 0 && (
                <div className="mt-4 space-y-2">
                  <div className="font-semibold text-slate-800">
                    Remove Active Non-Owner Project Memberships After Handover
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {handoverInventory.memberProjects
                      .filter((m) => !m.isOwner)
                      .map((m) => (
                        <label
                          key={m.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={isClosed || !context.canManageOffboarding}
                            checked={removeMemberProjectIds.has(m.id)}
                            onChange={() =>
                              setRemoveMemberProjectIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(m.id)) next.delete(m.id);
                                else next.add(m.id);
                                return next;
                              })
                            }
                          />
                          <span>{m.code} · {m.name}</span>
                        </label>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
              <div>
                <label className="block font-semibold text-slate-800 mb-1">
                  Reassign {handoverInventory.openAssignedTasks.length} Open Task(s)
                </label>
                <select
                  disabled={isClosed || !context.canManageOffboarding}
                  value={openTasksSuccessorId}
                  onChange={(e) => setOpenTasksSuccessorId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Do not reassign right now</option>
                  {activeSuccessors.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-800 mb-1">
                  Reassign {handoverInventory.directReports.length + handoverInventory.leadReports.length} Direct/Lead Report(s)
                </label>
                <select
                  disabled={isClosed || !context.canManageOffboarding}
                  value={reportingSuccessorId}
                  onChange={(e) => setReportingSuccessorId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Do not reassign reporting lines</option>
                  {activeSuccessors.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-800 mb-1">
                  Reassign {handoverInventory.ledTeams.length + handoverInventory.headedDepartments.length} Team Lead / Dept Head Role(s)
                </label>
                <select
                  disabled={isClosed || !context.canManageOffboarding}
                  value={leadSuccessorId}
                  onChange={(e) => setLeadSuccessorId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Clear on completion</option>
                  {activeSuccessors.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.department})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isClosed && context.canManageOffboarding && (
              <div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleExecuteHandover()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
                >
                  Execute Atomic Handover
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: APPROVALS & COMPLETION */}
      {activeTab === 'approvals' && (
        <div className="space-y-4">
          {!completionReadiness.canCompleteNormally && !isClosed && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Completion Gate Blockers
              </div>
              <ul className="list-disc pl-5">
                {completionReadiness.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {approvals.map((app) => (
              <div
                key={app.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {app.approvalType} Clearance
                    </span>
                    <span
                      className={cn(
                        'rounded border px-2 py-0.5 text-[10px] font-semibold',
                        app.status === 'APPROVED'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : app.status === 'REJECTED'
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                      )}
                    >
                      {app.status}
                    </span>
                  </div>
                  {app.approverName && (
                    <div className="text-[11px] text-slate-500">
                      Decided by {app.approverName} on {app.decidedAt?.slice(0, 10)}
                    </div>
                  )}
                  {app.comments && (
                    <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700">
                      {app.comments}
                    </p>
                  )}
                </div>

                {!isClosed && context.canApproveOffboarding && !isSelfCase && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <input
                      type="text"
                      value={approvalComments[app.approvalType] ?? ''}
                      onChange={(e) =>
                        setApprovalComments((prev) => ({
                          ...prev,
                          [app.approvalType]: e.target.value,
                        }))
                      }
                      placeholder="Approval remarks..."
                      className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleApproval(app.approvalType, 'APPROVED')
                        }
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleApproval(app.approvalType, 'REJECTED')
                        }
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: EXIT DOCUMENTS (Reuses Phase 2 EmployeeDocument) */}
      {activeTab === 'documents' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Employee &amp; Exit Documents
              </h3>
              <p className="text-slate-500">
                Backed directly by the private EmployeeDocument vault and versioning system.
              </p>
            </div>
            {context.canUploadDocuments && (
              <button
                type="button"
                onClick={() => {
                  setReplacingDoc(null);
                  setUploadOpen(true);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Upload Exit Document
              </button>
            )}
          </div>

          {exitDocuments.length === 0 ? (
            <p className="text-slate-500">No documents uploaded for this employee yet.</p>
          ) : (
            <div className="space-y-2">
              {exitDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-3"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {doc.title} (v{doc.currentVersion})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {CATEGORY_MAP.get(doc.category) ?? doc.category} · {doc.verificationStatus} ·{' '}
                      {doc.originalFileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerDocId(doc.id)}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Inspect / Download
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: CROSS-MODULE ACCESS SNAPSHOT & TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Cross-Module Access Snapshot
            </h3>
            <div className="space-y-2">
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Account Status</span>
                <strong>{handoverInventory.accessSnapshot.userStatus}</strong>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Session Token Version</span>
                <strong className="font-mono">
                  v{handoverInventory.accessSnapshot.tokenVersion}
                </strong>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Finance Module Access</span>
                <strong>
                  {handoverInventory.accessSnapshot.hasActiveFinanceAccess
                    ? handoverInventory.accessSnapshot.financeRole
                    : 'None / Revoked'}
                </strong>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Active Drive Permissions</span>
                <strong>
                  {handoverInventory.accessSnapshot.activeDrivePermissionCount}
                </strong>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Shared Vault Memberships</span>
                <strong>
                  {handoverInventory.accessSnapshot.sharedVaultMembershipCount}
                </strong>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 p-2.5">
                <span>Active Vault Devices</span>
                <strong>
                  {handoverInventory.accessSnapshot.activeVaultDeviceCount}
                </strong>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Offboarding Timeline
            </h3>
            <div className="space-y-2.5">
              {history.map((event) => (
                <div
                  key={event.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {event.actionType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {event.createdAt.slice(0, 19).replace('T', ' ')} UTC
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{event.details}</p>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Actor: {event.actorName} ({event.actorEmail})
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Finalize Exit Modal */}
      <Modal
        open={completeModalOpen}
        onClose={() => setCompleteModalOpen(false)}
        title={`Finalize Exit — ${caseData.caseNumber}`}
        subtitle="Atomically deactivates the employee, increments tokenVersion, and revokes Finance, Drive, and Shared Vault access while preserving historical records."
        maxWidth="540px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCompleteModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                busy ||
                (!completionReadiness.canCompleteNormally &&
                  (!overrideUsed || overrideReason.trim().length < 10))
              }
              onClick={() => void handleFinalizeExit()}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy ? 'Revoking & Completing...' : 'Confirm Final Offboarding'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-600">
          {!completionReadiness.canCompleteNormally ? (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
              <div className="font-semibold">
                Checklist or approvals are incomplete:
              </div>
              <ul className="list-disc pl-5 text-[11px]">
                {completionReadiness.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <label className="flex items-start gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideUsed}
                  onChange={(e) => setOverrideUsed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Authorize audited completion override (mandatory reason ≥ 10 characters)
                </span>
              </label>
              {overrideUsed && (
                <textarea
                  rows={2}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Provide mandatory compliance reason for completing with open blockers..."
                  className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900">
              All required checklist tasks and approvals (HR, Manager, Finance) are satisfied. Ready to finalize exit and revoke all workspace access.
            </div>
          )}
        </div>
      </Modal>

      {/* Cancel Case Modal */}
      <Modal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title={`Cancel ${caseData.caseNumber}?`}
        subtitle="Cancelling closes the offboarding workflow without modifying employee access or status."
        maxWidth="480px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCancelModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Keep Case
            </button>
            <button
              type="button"
              disabled={busy || cancelReason.trim().length < 3}
              onClick={() => void handleCancelCase()}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white disabled:opacity-50"
            >
              Cancel Offboarding Case
            </button>
          </>
        }
      >
        <textarea
          rows={3}
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder="Mandatory reason for cancelling this offboarding case..."
          className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-xs text-slate-900"
        />
      </Modal>

      {uploadOpen && (
        <HrDocumentUploadModal
          key={replacingDoc?.id ?? `offboarding-doc-${caseData.employeeId}`}
          open={uploadOpen}
          onClose={() => {
            setUploadOpen(false);
            setReplacingDoc(null);
          }}
          onSuccess={reloadDetail}
          storageConfigured={storageConfigured}
          storageNotice={storageNotice}
          hrMode
          fixedEmployeeId={caseData.employeeId}
          replacingDocument={replacingDoc}
        />
      )}

      {drawerDocId && (
        <HrDocumentDetailsDrawer
          documentId={drawerDocId}
          onClose={() => setDrawerDocId(null)}
          onUpdated={reloadDetail}
          onRequestReplace={(doc) => {
            setDrawerDocId(null);
            setReplacingDoc(doc);
            setUploadOpen(true);
          }}
          hrMode
          canUpload={context.canUploadDocuments}
          canVerify={context.canVerifyDocuments}
          canArchive={context.canArchiveDocuments}
          canManage={context.canManageDocuments}
        />
      )}
    </div>
  );
}
