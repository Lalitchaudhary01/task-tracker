'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FilterOption {
  label: string;
  value: string;
}

interface FilterDropdownProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  icon?: React.ReactNode;
  className?: string;
}

export function FilterDropdown({
  label,
  value,
  onChange,
  options,
  icon,
  className,
}: FilterDropdownProps) {
  const isActive = value !== 'all' && value !== '';

  return (
    <div className={cn('relative inline-flex items-center', className)}>
      {icon && (
        <span className="pointer-events-none absolute left-2.5 text-slate-400">
          {icon}
        </span>
      )}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'h-9 appearance-none rounded-[10px] border bg-white text-xs font-medium transition-colors focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15 cursor-pointer',
          icon ? 'pl-8 pr-7' : 'pl-3 pr-7',
          isActive
            ? 'border-[#635BDB]/50 bg-indigo-50/40 text-[#5249C9]'
            : 'border-slate-200 text-slate-700 hover:border-slate-300'
        )}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.value === 'all' ? `${label}: All` : opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
    </div>
  );
}

