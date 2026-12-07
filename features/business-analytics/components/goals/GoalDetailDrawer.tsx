'use client';

import React, { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Ban,
  Check,
  Clock,
  Edit3,
  History,
  X,
} from 'lucide-react';
import {
  cancelGoalAction,
  getGoalDetailAction,
  updateGoalAction,
} from '../../actions';
import type {
  GoalDetailDTO,
  GoalDirectionType,
  GoalFrequencyType,
  GoalsDashboardDTO,
  GoalVisibilityType,
} from '../../types';

interface GoalDetailDrawerProps {
  workspaceId: string;
  goalId: string;
  canManageGoals: boolean;
  filterOptions: GoalsDashboardDTO['filterOptions'];
  onClose: () => void;
  onChanged: () => void;
}

export function GoalDetailDrawer({
  workspaceId,
  goalId,
  canManageGoals,
  filterOptions,
  onClose,
  onChanged,
}: GoalDetailDrawerProps) {
  const [detail, setDetail] = useState<GoalDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editDirection, setEditDirection] =
    useState<GoalDirectionType>('HIGHER_IS_BETTER');
  const [editFreq, setEditFreq] = useState<GoalFrequencyType>('MONTHLY');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editOwnerId, setEditOwnerId] = useState('');
  const [editVis, setEditVis] = useState<GoalVisibilityType>('WORKSPACE');

  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;

    getGoalDetailAction(goalId, workspaceId)
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setDetail(res.data);
          const g = res.data.goal;
          setEditTitle(g.title);
          setEditDesc(g.description);
          setEditTarget(String(g.targetValue));
          setEditDirection(g.direction);
          setEditFreq(g.frequency);
          setEditStart(g.startDate);
          setEditEnd(g.endDate);
          setEditDeptId(g.departmentId ?? '');
          setEditOwnerId(g.ownerId ?? '');
          setEditVis(g.visibility);
        } else {
          setErrorMsg(res.error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [goalId, workspaceId]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await updateGoalAction({
        workspaceId,
        goalId: detail.goal.id,
        title: editTitle.trim(),
        description: editDesc.trim(),
        targetValue: Number(editTarget),
        direction: editDirection,
        frequency: editFreq,
        startDate: editStart,
        endDate: editEnd,
        departmentId: editDeptId || null,
        ownerId: editOwnerId || null,
        visibility: editVis,
      });
      if (res.success) {
        setEditing(false);
        const refreshed = await getGoalDetailAction(detail.goal.id, workspaceId);
        if (refreshed.success) setDetail(refreshed.data);
        onChanged();
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleCancelGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelGoalAction({
        workspaceId,
        goalId: detail.goal.id,
        reason: cancelReason.trim(),
      });
      if (res.success) {
        setCancelling(false);
        const refreshed = await getGoalDetailAction(detail.goal.id, workspaceId);
        if (refreshed.success) setDetail(refreshed.data);
        onChanged();
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Goal Detail & Live KPI Progress"
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
    >
      <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
              Goal Detail & Live KPI Progress
            </p>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              {detail?.goal.title ?? 'Loading goal...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close goal detail drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading && (
          <div className="py-10 text-center text-xs text-slate-500">
            Calculating live KPI actuals & audit trail...
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {!loading && detail && (
          <div className="mt-4 space-y-5 text-xs">
            {/* Progress Box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">
                  {detail.goal.metricLabel}
                </span>
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                  {detail.goal.progress.computedStatus}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-white p-2.5 shadow-xs">
                  <div className="text-[10px] text-slate-500">Actual</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">
                    {detail.goal.progress.actualFormatted}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5 shadow-xs">
                  <div className="text-[10px] text-slate-500">Target</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">
                    {detail.goal.progress.targetFormatted}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5 shadow-xs">
                  <div className="text-[10px] text-slate-500">Remaining</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">
                    {detail.goal.progress.remainingFormatted}
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <div className="flex justify-between text-[11px] font-medium text-slate-700">
                  <span>Achievement Progress</span>
                  <span>
                    {detail.goal.progress.achievementPercent !== null
                      ? `${detail.goal.progress.achievementPercent.toFixed(1)}%`
                      : 'N/A'}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        detail.goal.progress.achievementPercent ?? 0
                      )}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-600">
                  {detail.goal.progress.statusNote}
                </p>
              </div>
            </div>

            {/* Metadata */}
            <div className="space-y-2 rounded-xl border border-slate-200 p-4">
              {detail.goal.description && (
                <p className="text-slate-700">{detail.goal.description}</p>
              )}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500">Owner:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {detail.goal.ownerName ?? 'Unassigned'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Department:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {detail.goal.departmentName ?? 'Workspace-Wide'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Window:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {detail.goal.startDate} to {detail.goal.endDate}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Visibility:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {detail.goal.visibility}
                  </span>
                </div>
                <div className="col-span-2 flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Clock className="h-3 w-3" />
                    Calculated{' '}
                    {new Date(
                      detail.goal.progress.lastCalculatedAt
                    ).toLocaleTimeString('en-IN')}
                  </span>
                  <Link
                    href={detail.goal.linkedAnalyticsHref}
                    className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 hover:underline"
                  >
                    Open Source Analytics <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Management Actions (Strictly Edit or Cancel; never fake Achieved) */}
            {canManageGoals && detail.goal.dbStatus === 'ACTIVE' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing((p) => !p);
                    setCancelling(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Target / Owner
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCancelling((p) => !p);
                    setEditing(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Ban className="h-3.5 w-3.5" />
                  Cancel Goal
                </button>
              </div>
            )}

            {editing && (
              <form
                onSubmit={handleSaveEdit}
                className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/30 p-4"
              >
                <div className="font-semibold text-slate-900">
                  Update Goal Definition
                </div>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    required
                    value={editTarget}
                    onChange={(e) => setEditTarget(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <select
                    value={editOwnerId}
                    onChange={(e) => setEditOwnerId(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  >
                    <option value="">Unassigned Owner</option>
                    {filterOptions.owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="date"
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="rounded border border-slate-300 bg-white px-3 py-1"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 font-semibold text-white"
                  >
                    <Check className="h-3 w-3" />
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {cancelling && (
              <form
                onSubmit={handleCancelGoal}
                className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/40 p-4"
              >
                <div className="font-semibold text-rose-900">
                  Cancel Goal (Audited)
                </div>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Enter reason for cancelling goal..."
                  className="w-full rounded border border-rose-300 bg-white px-2.5 py-1.5"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCancelling(false)}
                    className="rounded border border-slate-300 bg-white px-3 py-1"
                  >
                    Keep Active
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="rounded bg-rose-600 px-3 py-1 font-semibold text-white"
                  >
                    Confirm Cancellation
                  </button>
                </div>
              </form>
            )}

            {/* Audit History */}
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
                <History className="h-3.5 w-3.5 text-indigo-600" />
                Goal Audit History ({detail.history.length})
              </h4>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {detail.history.map((h) => (
                  <div key={h.id} className="p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {h.actionType}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {new Date(h.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-700">{h.summary}</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      Actor: {h.actorName}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
