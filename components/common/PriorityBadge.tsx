import React from 'react';
import {
  AlertOctagon,
  ArrowDown,
  ArrowRight,
  ArrowUp,
} from 'lucide-react';
import { Priority } from '@/types';
import { cn } from '@/lib/utils';

interface PriorityBadgeProps {
  priority: Priority;
  compact?: boolean;
  className?: string;
}

const PRIORITY_STYLE: Record<
  Priority,
  { text: string; bg: string; border: string; icon: React.ReactNode }
> = {
  Urgent: {
    text: 'text-rose-700',
    bg: 'bg-rose-50',
    border: 'border-rose-200/80',
    icon: <AlertOctagon className="h-3 w-3 shrink-0 text-rose-600" />,
  },
  High: {
    text: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200/80',
    icon: <ArrowUp className="h-3 w-3 shrink-0 text-orange-600" />,
  },
  Medium: {
    text: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200/80',
    icon: <ArrowRight className="h-3 w-3 shrink-0 text-amber-600" />,
  },
  Low: {
    text: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <ArrowDown className="h-3 w-3 shrink-0 text-slate-500" />,
  },
};

export function PriorityBadge({
  priority,
  compact = false,
  className,
}: PriorityBadgeProps) {
  const style = PRIORITY_STYLE[priority];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-medium whitespace-nowrap',
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-[11px]',
        style.bg,
        style.text,
        style.border,
        className
      )}
    >
      {style.icon}
      <span>{priority}</span>
    </span>
  );
}

