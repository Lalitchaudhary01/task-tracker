'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, IndianRupee, Info, Lock } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import type { RevenueTrendDTO, RevenueTrendPointDTO } from '../../types';
import { formatInrCurrencyPaise } from '../../utils';

interface RevenueTrendChartProps {
  trend: RevenueTrendDTO | null;
  canLinkRevenue: boolean;
  canLinkCollections: boolean;
}

export function RevenueTrendChart({
  trend,
  canLinkRevenue,
  canLinkCollections,
}: RevenueTrendChartProps) {
  const [hovered, setHovered] = useState<RevenueTrendPointDTO | null>(null);

  const { maxPaise, hasAnyValues } = useMemo(() => {
    let max = 1;
    let hasValues = false;
    for (const p of trend?.points ?? []) {
      if (p.bookedPaise > 0 || p.collectedNetPaise > 0) hasValues = true;
      const pointMax = Math.max(p.bookedPaise, p.collectedNetPaise);
      if (pointMax > max) max = pointMax;
    }
    return { maxPaise: max, hasAnyValues: hasValues };
  }, [trend]);

  if (!trend) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900">
            Revenue Overview (Booked vs Collected)
          </h2>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Your role does not include <code>analytics.revenue.view</code>. Request
          revenue access from a Workspace Admin to inspect financial trends.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {/* Main Monthly Trend Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-[#5249C9]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Monthly Revenue Booked vs Net Collected ({trend.currency})
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Activated schedules (booked) tracked separately from verified
              manual + captured Razorpay receipts net of processed refunds.
            </p>
          </div>
          {canLinkRevenue && (
            <Link
              href="/analytics/revenue"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Revenue Drilldown
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {/* Period Totals */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">
              Booked in Period
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {formatInrCurrencyPaise(trend.totals.bookedPaise, trend.currency)}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <p className="text-[11px] font-medium text-emerald-800">
              Net Collected
            </p>
            <p className="mt-1 text-sm font-semibold text-emerald-700 tabular-nums">
              {formatInrCurrencyPaise(
                trend.totals.collectedNetPaise,
                trend.currency
              )}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">
              Gross Receipts
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {formatInrCurrencyPaise(
                trend.totals.collectedGrossPaise,
                trend.currency
              )}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">
              Processed Refunds
            </p>
            <p className="mt-1 text-sm font-semibold text-rose-700 tabular-nums">
              {formatInrCurrencyPaise(
                trend.totals.refundsProcessedPaise,
                trend.currency
              )}
            </p>
          </div>
        </div>

        {/* Legend & Hover Readout */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#635BDB]" />
              Booked Revenue
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              Collected (Net of Refunds)
            </span>
          </div>
          {hovered && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 tabular-nums">
              <span className="font-semibold">{hovered.monthLabel}:</span>{' '}
              Booked {formatInrCurrencyPaise(hovered.bookedPaise, trend.currency)}{' '}
              • Collected{' '}
              {formatInrCurrencyPaise(hovered.collectedNetPaise, trend.currency)}
            </div>
          )}
        </div>

        {/* Responsive Grouped Bar Chart */}
        {!hasAnyValues ? (
          <EmptyState
            className="mt-4 py-10"
            title="No financial bookings or receipts in this date range"
            description="No activated PaymentSchedules, verified ManualPaymentRecords, or captured PaymentTransactions fall inside the selected period."
          />
        ) : (
          <div className="mt-4 overflow-x-auto pb-1">
            <div className="flex min-w-[420px] items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/40 px-4 pt-6 pb-3 h-56">
              {trend.points.map((point) => {
                const bookedPct = Math.max(
                  point.bookedPaise > 0 ? 4 : 0,
                  Math.round((point.bookedPaise / maxPaise) * 100)
                );
                const collectedPct = Math.max(
                  point.collectedNetPaise > 0 ? 4 : 0,
                  Math.round((point.collectedNetPaise / maxPaise) * 100)
                );
                return (
                  <button
                    key={point.monthKey}
                    type="button"
                    onMouseEnter={() => setHovered(point)}
                    onFocus={() => setHovered(point)}
                    onMouseLeave={() => setHovered(null)}
                    className="group flex flex-1 flex-col items-center justify-end h-full outline-none"
                    aria-label={`${point.monthLabel}: Booked ${formatInrCurrencyPaise(
                      point.bookedPaise,
                      trend.currency
                    )}, Collected ${formatInrCurrencyPaise(
                      point.collectedNetPaise,
                      trend.currency
                    )}`}
                  >
                    <div className="flex w-full max-w-[52px] items-end justify-center gap-1.5 h-36">
                      <div
                        className="w-4 rounded-t-sm bg-[#635BDB] transition-opacity group-hover:opacity-85"
                        style={{ height: `${bookedPct}%` }}
                        title={`Booked: ${formatInrCurrencyPaise(
                          point.bookedPaise,
                          trend.currency
                        )}`}
                      />
                      <div
                        className="w-4 rounded-t-sm bg-emerald-500 transition-opacity group-hover:opacity-85"
                        style={{ height: `${collectedPct}%` }}
                        title={`Net Collected: ${formatInrCurrencyPaise(
                          point.collectedNetPaise,
                          trend.currency
                        )}`}
                      />
                    </div>
                    <span className="mt-2 text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      {point.monthLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Payment Collection Status Breakdown */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Payment Collection Status
            </h2>
            {canLinkCollections && (
              <Link
                href="/analytics/collections"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5249C9] hover:underline"
              >
                Collections
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Active schedule receivable posture across the workspace.
          </p>

          <div className="mt-4 space-y-3">
            {trend.collectionStatusBreakdown.map((item) => {
              const barColor =
                item.tone === 'emerald'
                  ? 'bg-emerald-500'
                  : item.tone === 'rose'
                    ? 'bg-rose-500'
                    : item.tone === 'amber'
                      ? 'bg-amber-500'
                      : 'bg-[#635BDB]';

              return (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {item.label}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatInrCurrencyPaise(
                        item.amountPaise ?? 0,
                        trend.currency
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, item.percent)}%` }}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    {item.percent.toFixed(1)}% of active billing posture
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5249C9]" />
          <span>
            Booked schedule totals and unverified manual receipts are never
            counted inside Net Collected cash.
          </span>
        </div>
      </div>
    </div>
  );
}
