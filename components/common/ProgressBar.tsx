'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  value: number;
  label?: string;
  size?: 'sm' | 'md';
  trackClassName?: string;
  barClassName?: string;
  className?: string;
}

/**
 * Accessible horizontal progress bar primitive with clamped 0–100 percentage width.
 */
export function ProgressBar({
  value,
  label = 'Progress',
  size = 'sm',
  trackClassName,
  barClassName,
  className,
}: ProgressBarProps) {
  const clamped = Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className={cn(
        'w-full overflow-hidden rounded-full bg-slate-100',
        size === 'md' ? 'h-2' : 'h-1.5',
        trackClassName,
        className
      )}
    >
      <div
        className={cn(
          'h-full rounded-full bg-[#635BDB] transition-all',
          barClassName
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
