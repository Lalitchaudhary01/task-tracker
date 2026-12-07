'use client';

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Phase3KpiCardDTO } from '../../types';
import { formatIntegerCount, formatInrCurrencyPaise } from '../../utils';

interface Phase3KpiCardProps {
  card: Phase3KpiCardDTO;
  currency: string;
}

export function Phase3KpiCard({ card, currency }: Phase3KpiCardProps) {
  const comparison = card.comparison;
  const isUnavailable = card.status === 'UNAVAILABLE';

  const formatDelta = () => {
    if (!comparison) return null;
    if (comparison.deltaPercent !== null) {
      const sign = comparison.deltaPercent > 0 ? '+' : '';
      return `${sign}${comparison.deltaPercent.toFixed(1)}%`;
    }
    if (comparison.deltaAbsolute !== null) {
      const sign = comparison.deltaAbsolute > 0 ? '+' : '';
      if (card.unit === 'CURRENCY') {
        return `${sign}${formatInrCurrencyPaise(
          Math.abs(comparison.deltaAbsolute),
          currency,
          { compact: true }
        )}`;
      }
      return `${sign}${formatIntegerCount(comparison.deltaAbsolute)}`;
    }
    return null;
  };

  const deltaLabel = formatDelta();
  const badgeClass =
    comparison?.isPositive === true
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : comparison?.isPositive === false
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : 'border-slate-200 bg-slate-50 text-slate-600';

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <p className="text-xs font-medium text-slate-500">{card.label}</p>
        <p
          className={cn(
            'mt-2 text-xl font-semibold tracking-tight tabular-nums',
            isUnavailable ? 'text-slate-400' : 'text-slate-900'
          )}
        >
          {card.formattedValue}
        </p>

        <div className="mt-2 min-h-[22px]">
          {comparison && deltaLabel ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums',
                  badgeClass
                )}
              >
                {comparison.trend === 'UP' && <ArrowUpRight className="h-3 w-3" />}
                {comparison.trend === 'DOWN' && (
                  <ArrowDownRight className="h-3 w-3" />
                )}
                {comparison.trend === 'FLAT' && <Minus className="h-3 w-3" />}
                {deltaLabel}
              </span>
              {card.previousFormattedValue && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  vs {card.previousFormattedValue}
                </span>
              )}
            </div>
          ) : card.statusNote ? (
            <span className="text-[11px] text-slate-500">{card.statusNote}</span>
          ) : null}
        </div>
      </div>

      <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] leading-relaxed text-slate-500">
        {card.description}
      </p>
    </div>
  );
}
