'use client';

import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  Minus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExecutiveKpiCardDTO } from '../../types';
import { formatIntegerCount, formatInrCurrencyPaise } from '../../utils';

interface ExecutiveKpiCardProps {
  card: ExecutiveKpiCardDTO;
  currency: string;
}

export function ExecutiveKpiCard({ card, currency }: ExecutiveKpiCardProps) {
  const isRestricted = card.status === 'RESTRICTED';
  const isUnavailable = card.status === 'UNAVAILABLE';
  const comparison = card.comparison;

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

  const trendBadgeClass =
    comparison?.isPositive === true
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : comparison?.isPositive === false
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : 'border-slate-200 bg-slate-50 text-slate-600';

  const content = (
    <div
      className={cn(
        'flex h-full flex-col justify-between rounded-xl border bg-white p-4 transition-colors',
        card.href
          ? 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20'
          : 'border-slate-200',
        isRestricted && 'bg-slate-50/70'
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            {card.label}
          </span>
          {card.href ? (
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-[#5249C9]" />
          ) : isRestricted ? (
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : null}
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          <span
            className={cn(
              'text-xl font-semibold tracking-tight tabular-nums',
              isRestricted || isUnavailable ? 'text-slate-400' : 'text-slate-900'
            )}
          >
            {card.formattedValue}
          </span>
        </div>

        <div className="mt-2 min-h-[22px]">
          {comparison && deltaLabel ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums',
                  trendBadgeClass
                )}
              >
                {comparison.trend === 'UP' && (
                  <ArrowUpRight className="h-3 w-3" />
                )}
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
            <span className="inline-block text-[11px] text-slate-500">
              {card.statusNote}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-2.5">
        <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-500">
          {card.description}
        </p>
      </div>
    </div>
  );

  if (card.href) {
    return (
      <Link href={card.href} className="group block h-full">
        {content}
      </Link>
    );
  }

  return content;
}
