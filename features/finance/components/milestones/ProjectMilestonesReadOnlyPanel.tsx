'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getProjectSideMilestonesAction } from '@/features/finance/actions/milestone.actions';
import type {
  MilestoneReleaseState,
  MilestoneStatus,
  ProjectSideMilestonesResponseDTO,
} from '@/features/finance/types';

function releaseBadgeStyle(releaseState: MilestoneReleaseState) {
  switch (releaseState) {
    case 'RELEASED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'OVERRIDDEN':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'READY':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'BLOCKED':
    default:
      return 'border-rose-200 bg-rose-50 text-rose-700';
  }
}

function statusLabel(status: MilestoneStatus) {
  return status.replace(/_/g, ' ');
}

export function ProjectMilestonesReadOnlyPanel({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ProjectSideMilestonesResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => getProjectSideMilestonesAction(projectId))
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setData(res.data);
          setError(null);
        } else if (!res.ok) {
          setError(res.error ?? 'Unable to load project milestone release status');
        } else {
          setError('Unable to load project milestone release status');
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load project milestone release status');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const items = data?.items ?? [];

  return (
    <section
      className="mt-6 rounded-xl border border-[#ecebe7] bg-white p-5 shadow-xs"
      aria-label="Project Milestone Release Visibility"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#18181b]">
            Milestone Release Conditions
          </h2>
          <p className="text-xs text-[#71717a]">
            Read-only delivery & work-release status synced from Finance milestones.
          </p>
        </div>
        {data?.hasFinanceAccess && (
          <Link
            href="/finance/milestones"
            prefetch={false}
            className="inline-flex items-center rounded-md border border-[#e4e3de] bg-[#fafaf8] px-3 py-1.5 text-xs font-medium text-[#18181b] hover:bg-[#f1f0ec]"
          >
            Manage in Finance
          </Link>
        )}
      </div>

      {loading ? (
        <div className="rounded-lg border border-[#f0efe9] bg-[#fafaf8] px-4 py-6 text-center text-xs text-[#71717a]">
          Loading milestone release status...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#e4e3de] bg-[#fafaf8] px-4 py-6 text-center text-xs text-[#71717a]">
          No project milestones configured yet.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[#ecebe7] bg-[#fdfdfc] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#f3f2ee] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#52525b]">
                      #{item.sequenceNumber} · {item.milestoneReference}
                    </span>
                    <span className="text-xs font-medium text-[#71717a]">
                      {statusLabel(item.status)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-[#18181b]">
                    {item.name}
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${releaseBadgeStyle(
                    item.releaseState
                  )}`}
                >
                  {item.releaseState}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#52525b]">
                <span>
                  Work: <strong>{item.workCompleted ? 'Completed' : 'In Progress'}</strong>
                </span>
                {item.plannedCompletionDate && (
                  <span>
                    Target: <strong>{item.plannedCompletionDate.slice(0, 10)}</strong>
                  </span>
                )}
              </div>

              {data?.hasFinanceAccess && item.financeSummary && (
                <div className="mt-3 rounded-md border border-[#ecebe7] bg-white px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#52525b]">
                      Clearance ({item.financeSummary.clearanceRule.replace(/_/g, ' ')})
                    </span>
                    <span className="font-semibold text-[#18181b]">
                      {item.financeSummary.clearancePercent.toFixed(0)}% ·{' '}
                      {item.financeSummary.paymentCleared ? 'Cleared' : 'Pending'}
                    </span>
                  </div>
                  {item.financeSummary.blockingReasons.length > 0 && (
                    <p className="mt-1 text-[11px] text-rose-700">
                      {item.financeSummary.blockingReasons[0]}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
