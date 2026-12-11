import React from 'react';
import { cn } from '@/lib/utils';

interface HrmsStatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  accentClass?: string;
}

export function HrmsStatCard({
  label,
  value,
  hint,
  icon,
  accentClass,
}: HrmsStatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        <span className={cn('shrink-0', accentClass)}>{icon}</span>
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
        {value}
      </div>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}
