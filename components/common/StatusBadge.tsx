import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Eye,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import {
  AvailabilityStatus,
  ProjectStatus,
  TaskStatus,
} from '@/types';
import { cn } from '@/lib/utils';

type AnyStatus =
  | TaskStatus
  | ProjectStatus
  | AvailabilityStatus;

interface StatusBadgeProps {
  status: AnyStatus;
  size?: 'sm' | 'md';
  className?: string;
}

const STATUS_STYLE: Record<
  AnyStatus,
  { bg: string; text: string; border: string; dot: string }
> = {
  // Task statuses
  Todo: {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
  },
  'In Progress': {
    bg: 'bg-indigo-50',
    text: 'text-[#5249C9]',
    border: 'border-indigo-200/80',
    dot: 'bg-[#635BDB]',
  },
  'In Review': {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200/80',
    dot: 'bg-amber-500',
  },
  Completed: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  Blocked: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200/80',
    dot: 'bg-rose-500',
  },

  // Project statuses
  Active: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  Planning: {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
  },
  'On Hold': {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200/80',
    dot: 'bg-amber-500',
  },

  // Availability
  Available: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  'In Meeting': {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200/80',
    dot: 'bg-amber-500',
  },
  'Focus Mode': {
    bg: 'bg-indigo-50',
    text: 'text-[#5249C9]',
    border: 'border-indigo-200/80',
    dot: 'bg-[#635BDB]',
  },
  'On Leave': {
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
  },
};

function renderStatusIcon(status: AnyStatus) {
  switch (status) {
    case 'Completed':
      return <CheckCircle2 className="h-3 w-3 shrink-0" />;
    case 'Blocked':
      return <XCircle className="h-3 w-3 shrink-0" />;
    case 'In Review':
      return <Eye className="h-3 w-3 shrink-0" />;
    case 'On Hold':
      return <PauseCircle className="h-3 w-3 shrink-0" />;
    case 'Todo':
      return <Circle className="h-3 w-3 shrink-0" />;
    default:
      return null;
  }
}

export function StatusBadge({
  status,
  size = 'sm',
  className,
}: StatusBadgeProps) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.Todo;
  const icon = renderStatusIcon(status);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        style.bg,
        style.text,
        style.border,
        className
      )}
    >
      {icon ?? <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', style.dot)} />}
      <span>{status}</span>
    </span>
  );
}

export function OverduePill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
      <AlertCircle className="h-2.5 w-2.5" />
      Overdue
    </span>
  );
}

