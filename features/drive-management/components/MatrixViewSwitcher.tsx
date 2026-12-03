'use client';

import React from 'react';
import { Building2, FolderTree, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MatrixViewMode } from '../types';

interface MatrixViewSwitcherProps {
  value: MatrixViewMode;
  onChange: (mode: MatrixViewMode) => void;
}

const MODES: Array<{
  id: MatrixViewMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'employee',
    label: 'Employee View',
    description: 'Sorted by employee',
    icon: Users,
  },
  {
    id: 'client',
    label: 'Client View',
    description: 'Grouped by client',
    icon: Building2,
  },
  {
    id: 'folder',
    label: 'Folder View',
    description: 'Grouped by folder',
    icon: FolderTree,
  },
];

export function MatrixViewSwitcher({ value, onChange }: MatrixViewSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Permission matrix view mode"
      className="inline-flex rounded-[12px] border border-slate-200 bg-slate-50 p-1"
    >
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const active = value === mode.id;
        return (
          <button
            key={mode.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(mode.id)}
            title={mode.description}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
              active
                ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Icon className={cn('h-3.5 w-3.5', active ? 'text-[#635BDB]' : 'text-slate-400')} />
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
