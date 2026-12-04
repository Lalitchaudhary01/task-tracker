'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  History,
  Link2,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { cn } from '@/lib/utils';
import {
  createMilestoneAction,
  getMilestoneDetailAction,
  listMilestonesAction,
} from '../../actions/milestone.actions';
import { mapMilestoneInstallmentsAction } from '../../actions/milestone-payment-mapping.actions';
import { runMilestoneReleaseAction } from '../../actions/milestone-release.actions';
import type {
  MilestoneClearanceRule,
  MilestonesListResponseDTO,
  ProjectMilestoneDetailDTO,
} from '../../types';

interface MilestonesClientProps {
  initialData: MilestonesListResponseDTO;
}

export function MilestonesClient({ initialData }: MilestonesClientProps) {
  const [data, setData] = useState<MilestonesListResponseDTO>(initialData);
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [releaseState, setReleaseState] = useState('ALL');
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newProjectId, setNewProjectId] = useState(
    initialData.projects[0]?.id ?? ''
  );
  const [newScheduleId, setNewScheduleId] = useState('');
  const [newSeq, setNewSeq] = useState(1);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [newRule, setNewRule] = useState<MilestoneClearanceRule>(
    'FULL_MAPPED_INSTALLMENTS'
  );
  const [newExpectedAmount, setNewExpectedAmount] = useState('0.00');
  const [newMinPercent, setNewMinPercent] = useState('50.00');
  const [newMinAmount, setNewMinAmount] = useState('10000.00');
  const [newMappedIds, setNewMappedIds] = useState<string[]>([]);
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);

  // Detail Drawer state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ProjectMilestoneDetailDTO | null>(null);
  const [editingMapping, setEditingMapping] = useState(false);
  const [drawerMappedIds, setDrawerMappedIds] = useState<string[]>([]);
  const [savingMapping, setSavingMapping] = useState(false);

  const [releaseActionModal, setReleaseActionModal] = useState<{
    action: 'RELEASE' | 'OVERRIDE' | 'HOLD' | 'REVOKE' | 'COMPLETE' | 'CANCEL';
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'primary' | 'danger' | 'success';
    requireNote: boolean;
  } | null>(null);

  const fetchMilestones = useCallback(
    async (overrides?: {
      search?: string;
      projectId?: string;
      status?: string;
      releaseState?: string;
      page?: number;
      pageSize?: number;
    }) => {
      setLoading(true);
      const res = await listMilestonesAction({
        workspaceId: data.context.workspaceId,
        search: overrides?.search ?? search,
        projectId: overrides?.projectId ?? projectId,
        status: overrides?.status ?? status,
        releaseState: overrides?.releaseState ?? releaseState,
        page: overrides?.page ?? page,
        pageSize: overrides?.pageSize ?? pageSize,
      });
      if (res.ok) {
        setData(res.data);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
      setLoading(false);
    },
    [
      data.context.workspaceId,
      search,
      projectId,
      status,
      releaseState,
      page,
      pageSize,
    ]
  );

  const openDetailDrawer = async (milestoneId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setEditingMapping(false);
    const res = await getMilestoneDetailAction({
      workspaceId: data.context.workspaceId,
      milestoneId,
    });
    if (res.ok) {
      setDetail(res.data);
      setDrawerMappedIds(
        res.data.mappedInstallments.map((i) => i.installmentId)
      );
    } else {
      setBanner({ type: 'error', text: res.error });
      setDetailOpen(false);
    }
    setDetailLoading(false);
  };

  const openCreateModal = () => {
    setNewProjectId(data.projects[0]?.id ?? '');
    setNewScheduleId('');
    setNewSeq(data.items.length + 1);
    setNewName('');
    setNewDescription('');
    setNewStartDate('');
    setNewEndDate('');
    setNewRule('FULL_MAPPED_INSTALLMENTS');
    setNewExpectedAmount('0.00');
    setNewMinPercent('50.00');
    setNewMinAmount('10000.00');
    setNewMappedIds([]);
    setNewNotes('');
    setCreateOpen(true);
  };

  const createEligibleInstallments = useMemo(() => {
    if (!newScheduleId) return data.availableInstallments;
    return data.availableInstallments.filter(
      (i) => i.paymentScheduleId === newScheduleId
    );
  }, [data.availableInstallments, newScheduleId]);

  const drawerEligibleInstallments = useMemo(() => {
    if (!detail?.paymentScheduleId) return data.availableInstallments;
    return data.availableInstallments.filter(
      (i) => i.paymentScheduleId === detail.paymentScheduleId
    );
  }, [data.availableInstallments, detail]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setBanner(null);

    const res = await createMilestoneAction({
      workspaceId: data.context.workspaceId,
      projectId: newProjectId,
      paymentScheduleId: newScheduleId || null,
      sequenceNumber: newSeq,
      name: newName,
      description: newDescription,
      plannedStartDate: newStartDate || null,
      plannedCompletionDate: newEndDate || null,
      clearanceRule: newRule,
      expectedAmount: newExpectedAmount || '0.00',
      requiredMinPercent:
        newRule === 'MIN_PERCENTAGE' ? newMinPercent : null,
      requiredMinAmount: newRule === 'MIN_AMOUNT' ? newMinAmount : null,
      currency: data.profile.defaultCurrency,
      mappedInstallmentIds: newMappedIds,
      completionNotes: newNotes,
    });

    if (res.ok) {
      setCreateOpen(false);
      setBanner({
        type: 'success',
        text: `Created milestone ${res.data.milestoneReference} (${res.data.releaseState}).`,
      });
      await fetchMilestones({ page: 1 });
      setDetail(res.data);
      setDrawerMappedIds(
        res.data.mappedInstallments.map((i) => i.installmentId)
      );
      setDetailOpen(true);
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setCreating(false);
  };

  const handleSaveMapping = async () => {
    if (!detail) return;
    setSavingMapping(true);
    const res = await mapMilestoneInstallmentsAction({
      workspaceId: data.context.workspaceId,
      milestoneId: detail.id,
      installmentIds: drawerMappedIds,
    });
    if (res.ok) {
      setDetail(res.data);
      setEditingMapping(false);
      setBanner({
        type: 'success',
        text: `Updated installment mappings for ${res.data.milestoneReference}. Clearance re-evaluated.`,
      });
      await fetchMilestones();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSavingMapping(false);
  };

  const handleConfirmReleaseAction = async (reason?: string) => {
    if (!detail || !releaseActionModal) return;
    const res = await runMilestoneReleaseAction({
      workspaceId: data.context.workspaceId,
      milestoneId: detail.id,
      action: releaseActionModal.action,
      reason: reason ?? '',
    });
    if (res.ok) {
      setDetail(res.data);
      setReleaseActionModal(null);
      setBanner({
        type: 'success',
        text: `Milestone ${res.data.milestoneReference} updated: ${res.data.releaseState} (${res.data.status.replace(/_/g, ' ')}).`,
      });
      await fetchMilestones();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Milestone Payment Tracking & Work Release"
        subtitle="Connect project delivery milestones to payment schedules, enforce financial clearance gates, and audit work releases."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchMilestones()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            {data.context.canCreateMilestones && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Milestone
              </button>
            )}
          </div>
        }
      />

      {banner && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Total Milestones
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {data.summary.totalCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Ready for Release
          </p>
          <p className="mt-1 text-2xl font-bold text-[#5249C9] tabular-nums">
            {data.summary.readyForReleaseCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Payment Pending
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {data.summary.paymentPendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Released</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {data.summary.releasedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">On Hold</p>
          <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
            {data.summary.onHoldCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
            void fetchMilestones({ search: val, page: 1 });
          }}
          placeholder="Search ref, milestone, project, client..."
          className="w-full sm:w-72"
        />

        <select
          aria-label="Filter milestones by project"
          value={projectId}
          onChange={(e) => {
            const val = e.target.value;
            setProjectId(val);
            setPage(1);
            void fetchMilestones({ projectId: val, page: 1 });
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="ALL">Project: All</option>
          {data.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter milestones by status"
          value={status}
          onChange={(e) => {
            const val = e.target.value;
            setStatus(val);
            setPage(1);
            void fetchMilestones({ status: val, page: 1 });
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="ALL">Status: All</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="PAYMENT_PENDING">Payment Pending</option>
          <option value="PAYMENT_CLEARED">Payment Cleared</option>
          <option value="READY_FOR_RELEASE">Ready for Release</option>
          <option value="COMPLETED">Completed</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="CANCELLED">Cancelled</option>
        </select>

        <select
          aria-label="Filter milestones by release gate state"
          value={releaseState}
          onChange={(e) => {
            const val = e.target.value;
            setReleaseState(val);
            setPage(1);
            void fetchMilestones({ releaseState: val, page: 1 });
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="ALL">Release Gate: All</option>
          <option value="BLOCKED">Blocked</option>
          <option value="READY">Ready</option>
          <option value="RELEASED">Released</option>
          <option value="OVERRIDDEN">Overridden</option>
        </select>
      </div>

      {/* Milestones Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6 text-slate-400" />}
            title="No payment milestones configured yet"
            description="Create a project milestone and map payment installments to enforce financial clearance before releasing delivery work."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Milestone</th>
                    <th className="px-4 py-3">Project &amp; Client</th>
                    <th className="px-4 py-3">Payment Clearance</th>
                    <th className="px-4 py-3">Milestone Status</th>
                    <th className="px-4 py-3">Release Gate</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((ms) => (
                    <tr key={ms.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-[#5249C9]">
                          {ms.milestoneReference} • Seq #{ms.sequenceNumber}
                        </p>
                        <p className="font-semibold text-slate-900">
                          {ms.name}
                        </p>
                        {ms.plannedCompletionDate && (
                          <p className="text-[11px] text-slate-400">
                            Target: {ms.plannedCompletionDate}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {ms.projectCode} — {ms.projectName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {ms.clientName ?? 'No client linked'}
                          {ms.scheduleReference
                            ? ` • ${ms.scheduleReference}`
                            : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-44 space-y-1">
                          <div className="flex justify-between text-[11px] tabular-nums">
                            <span className="font-semibold text-slate-800">
                              {ms.clearance.mappedNetPaidDisplay}
                            </span>
                            <span className="text-slate-500">
                              {ms.clearance.clearancePercent}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                ms.clearance.cleared
                                  ? 'bg-emerald-500'
                                  : 'bg-[#635BDB]'
                              )}
                              style={{
                                width: `${ms.clearance.clearancePercent}%`,
                              }}
                            />
                          </div>
                          <p className="text-[10.5px] text-slate-400">
                            {ms.mappedInstallmentsCount} mapped •{' '}
                            {ms.clearanceRule.replace(/_/g, ' ')}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                            ms.status === 'COMPLETED' ||
                              ms.status === 'PAYMENT_CLEARED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ms.status === 'READY_FOR_RELEASE'
                                ? 'bg-indigo-50 text-[#5249C9]'
                                : ms.status === 'ON_HOLD' ||
                                    ms.status === 'CANCELLED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                          )}
                        >
                          {ms.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold',
                            ms.releaseState === 'RELEASED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ms.releaseState === 'OVERRIDDEN'
                                ? 'bg-amber-100 text-amber-900'
                                : ms.releaseState === 'READY'
                                  ? 'bg-indigo-100 text-[#5249C9]'
                                  : 'bg-rose-100 text-rose-800'
                          )}
                        >
                          {ms.releaseState === 'BLOCKED' && (
                            <Lock className="h-3 w-3" />
                          )}
                          {ms.releaseState}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openDetailDrawer(ms.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5 text-slate-500" />
                          Inspect &amp; Release
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.totalCount}
              itemLabel="milestones"
              onPageChange={(nextPage) => {
                setPage(nextPage);
                void fetchMilestones({ page: nextPage });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
                void fetchMilestones({ pageSize: nextSize, page: 1 });
              }}
            />
          </>
        )}
      </div>

      {/* Create Milestone Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Project Milestone"
        subtitle="Define delivery milestone and financial work-release conditions."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">
                Project <span className="text-rose-500">*</span>
              </label>
              <select
                value={newProjectId}
                onChange={(e) => setNewProjectId(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="">Select project...</option>
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name} ({p.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Sequence # <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                required
                value={newSeq}
                onChange={(e) => setNewSeq(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700">
                Milestone Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Phase 1 Design & Architecture Sign-off"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Linked Payment Schedule (Optional)
              </label>
              <select
                value={newScheduleId}
                onChange={(e) => {
                  setNewScheduleId(e.target.value);
                  setNewMappedIds([]);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="">Any workspace schedule</option>
                {data.schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.scheduleReference} — {s.clientName} ({s.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Payment Clearance Rule
              </label>
              <select
                value={newRule}
                onChange={(e) =>
                  setNewRule(e.target.value as MilestoneClearanceRule)
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="FULL_MAPPED_INSTALLMENTS">
                  Full Payment of Mapped Installments (100%)
                </option>
                <option value="MIN_PERCENTAGE">
                  Minimum Cleared Percentage (%)
                </option>
                <option value="MIN_AMOUNT">Minimum Cleared Amount</option>
                <option value="NO_PAYMENT_REQUIRED">
                  No Payment Gate Required
                </option>
              </select>
            </div>

            {newRule === 'MIN_PERCENTAGE' && (
              <div>
                <label className="block font-medium text-slate-700">
                  Required Minimum Percentage (%)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={newMinPercent}
                  onChange={(e) => setNewMinPercent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            )}

            {newRule === 'MIN_AMOUNT' && (
              <div>
                <label className="block font-medium text-slate-700">
                  Required Minimum Amount
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={newMinAmount}
                  onChange={(e) => setNewMinAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-700">
                Planned Start Date
              </label>
              <input
                type="date"
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Planned Completion Date
              </label>
              <input
                type="date"
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700">
                Expected Milestone Value (Optional Reference)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={newExpectedAmount}
                onChange={(e) => setNewExpectedAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700">
                Map Required Installments ({newMappedIds.length} selected)
              </label>
              <div className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2 space-y-1.5">
                {createEligibleInstallments.length === 0 ? (
                  <p className="p-2 text-[11px] text-slate-400">
                    No active installments available for selection.
                  </p>
                ) : (
                  createEligibleInstallments.map((inst) => {
                    const checked = newMappedIds.includes(inst.id);
                    return (
                      <label
                        key={inst.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setNewMappedIds((prev) =>
                                e.target.checked
                                  ? [...prev, inst.id]
                                  : prev.filter((id) => id !== inst.id)
                              );
                            }}
                          />
                          <span className="truncate font-medium text-slate-800">
                            {inst.installmentReference} — {inst.name} ({inst.clientName})
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-slate-500">
                          {inst.amountDisplay} (Due {inst.dueDate})
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700">
                Description / Deliverables
              </label>
              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white"
            >
              {creating ? 'Creating...' : 'Create Milestone'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Milestone Detail & Release Drawer */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        variant="drawer"
        title={
          detail
            ? `${detail.milestoneReference} • ${detail.name}`
            : 'Milestone Details'
        }
        subtitle={
          detail
            ? `${detail.projectCode} — ${detail.projectName} (${detail.projectStatus})`
            : 'Loading milestone...'
        }
        maxWidth="max-w-3xl"
      >
        {detailLoading ? (
          <p className="py-10 text-center text-xs text-slate-500">
            Loading milestone details...
          </p>
        ) : detail ? (
          <div className="space-y-6 text-xs">
            {/* Gate Banner & Release Actions */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold">
                    Status: {detail.status.replace(/_/g, ' ')}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                      detail.releaseState === 'RELEASED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : detail.releaseState === 'OVERRIDDEN'
                          ? 'bg-amber-100 text-amber-900'
                          : detail.releaseState === 'READY'
                            ? 'bg-indigo-100 text-[#5249C9]'
                            : 'bg-rose-100 text-rose-800'
                    )}
                  >
                    Release: {detail.releaseState}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {data.context.canReleaseMilestones &&
                    detail.clearance.eligibleForRelease && (
                      <button
                        type="button"
                        onClick={() =>
                          setReleaseActionModal({
                            action: 'RELEASE',
                            title: 'Release Milestone Work?',
                            description:
                              'All configured financial clearance conditions are satisfied. Releasing explicitly logs an immutable audit snapshot.',
                            confirmLabel: 'Release Work',
                            variant: 'success',
                            requireNote: false,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Release Milestone
                      </button>
                    )}

                  {data.context.canOverrideMilestones &&
                    detail.releaseState === 'BLOCKED' &&
                    detail.status !== 'CANCELLED' &&
                    detail.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() =>
                          setReleaseActionModal({
                            action: 'OVERRIDE',
                            title: 'Override Financial Block & Release?',
                            description:
                              'Financial clearance conditions are NOT fully met. An explicit justification reason is mandatory and permanently audited.',
                            confirmLabel: 'Approve Override',
                            variant: 'danger',
                            requireNote: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Override &amp; Release
                      </button>
                    )}

                  {data.context.canReleaseMilestones &&
                    (detail.releaseState === 'RELEASED' ||
                      detail.releaseState === 'OVERRIDDEN') && (
                      <>
                        {detail.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() =>
                              setReleaseActionModal({
                                action: 'COMPLETE',
                                title: 'Mark Milestone Completed?',
                                description:
                                  'Marks this released milestone as COMPLETED.',
                                confirmLabel: 'Mark Completed',
                                variant: 'primary',
                                requireNote: false,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-3 py-1.5 text-[11px] font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Complete
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReleaseActionModal({
                              action: 'REVOKE',
                              title: 'Revoke Work Release?',
                              description:
                                'Revokes release status without rewriting prior audit history.',
                              confirmLabel: 'Revoke Release',
                              variant: 'danger',
                              requireNote: true,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Revoke
                        </button>
                      </>
                    )}

                  {data.context.canUpdateMilestones &&
                    detail.status !== 'ON_HOLD' &&
                    detail.status !== 'CANCELLED' &&
                    detail.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() =>
                          setReleaseActionModal({
                            action: 'HOLD',
                            title: 'Place Milestone On Hold?',
                            description:
                              'Places delivery release on HOLD pending review.',
                            confirmLabel: 'Place On Hold',
                            variant: 'danger',
                            requireNote: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Hold
                      </button>
                    )}
                </div>
              </div>

              {/* Financial Progress */}
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div>
                  <p className="text-[10.5px] text-slate-400">Mapped Total</p>
                  <p className="font-bold text-slate-900">
                    {detail.clearance.mappedScheduledDisplay}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-slate-400">Net Cleared</p>
                  <p className="font-bold text-emerald-700">
                    {detail.clearance.mappedNetPaidDisplay} (
                    {detail.clearance.clearancePercent}%)
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-slate-400">Remaining</p>
                  <p className="font-bold text-[#5249C9]">
                    {detail.clearance.mappedRemainingDisplay}
                  </p>
                </div>
              </div>
            </div>

            {/* Release Conditions Checklist */}
            <div className="space-y-2">
              <h3 className="font-semibold text-slate-900">
                Work-Release Conditions Checklist
              </h3>
              <div className="space-y-1.5">
                {detail.clearance.conditionsChecklist.map((cond) => (
                  <div
                    key={cond.key}
                    className={cn(
                      'flex items-start justify-between gap-2 rounded-lg border px-3 py-2',
                      cond.passed
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-rose-200 bg-rose-50/40'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      {cond.passed ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-800">
                          {cond.label}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {cond.detail}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Mapped Installments + Mapping Editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Link2 className="h-4 w-4 text-[#635BDB]" />
                  Mapped Payment Installments ({detail.mappedInstallments.length})
                </h3>
                {data.context.canMapMilestonePayments &&
                  detail.status !== 'CANCELLED' &&
                  detail.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => setEditingMapping((v) => !v)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-[#5249C9]"
                    >
                      {editingMapping ? 'Cancel Mapping' : 'Edit Mapping'}
                    </button>
                  )}
              </div>

              {editingMapping ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 space-y-2">
                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {drawerEligibleInstallments.map((inst) => (
                      <label
                        key={inst.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={drawerMappedIds.includes(inst.id)}
                            onChange={(e) =>
                              setDrawerMappedIds((prev) =>
                                e.target.checked
                                  ? [...prev, inst.id]
                                  : prev.filter((id) => id !== inst.id)
                              )
                            }
                          />
                          <span className="font-medium text-slate-800">
                            {inst.installmentReference} — {inst.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {inst.amountDisplay}
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingMapping}
                      onClick={handleSaveMapping}
                      className="rounded-lg bg-[#635BDB] px-3.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {savingMapping ? 'Saving...' : 'Save Installment Mapping'}
                    </button>
                  </div>
                </div>
              ) : detail.mappedInstallments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-500">
                  No installments mapped to this milestone yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.mappedInstallments.map((inst) => (
                    <div
                      key={inst.mapId}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[#5249C9]">
                          {inst.installmentReference} • {inst.scheduleReference}
                        </p>
                        <p className="font-semibold text-slate-800">
                          {inst.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Due {inst.dueDate} • Net Cleared: {inst.netPaidDisplay} /{' '}
                          {inst.scheduledDisplay} (Remaining {inst.remainingDisplay})
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700">
                        {inst.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Immutable Release History */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 font-semibold text-slate-900">
                <History className="h-4 w-4 text-[#635BDB]" />
                Immutable Release &amp; Audit History (
                {detail.releaseHistory.length})
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3">
                {detail.releaseHistory.map((h) => (
                  <div key={h.id} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-bold text-[#5249C9]">
                        {h.actionType} ({h.previousReleaseState} → {h.newReleaseState})
                      </span>
                      <time className="text-[10.5px] text-slate-400 tabular-nums">
                        {new Date(h.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p className="text-slate-800">{h.reason}</p>
                    <p className="text-[10.5px] text-slate-400">
                      Actor: {h.actorName} ({h.actorEmail})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(releaseActionModal)}
        onClose={() => setReleaseActionModal(null)}
        onConfirm={handleConfirmReleaseAction}
        title={releaseActionModal?.title ?? ''}
        description={releaseActionModal?.description ?? ''}
        confirmLabel={releaseActionModal?.confirmLabel ?? 'Confirm'}
        variant={releaseActionModal?.variant ?? 'primary'}
        requireNote={releaseActionModal?.requireNote}
        noteLabel="Reason / Justification"
        notePlaceholder="Enter mandatory financial/governance note..."
      />
    </div>
  );
}
