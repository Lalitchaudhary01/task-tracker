'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  itemLabel?: string;
  pageSizeOptions?: number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextPageSize: number) => void;
  className?: string;
}

export function PaginationBar({
  page,
  pageSize,
  total,
  itemLabel = 'records',
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  className,
}: PaginationBarProps) {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const startIndex = total === 0 ? 0 : Math.min((page - 1) * safePageSize + 1, total);
  const endIndex = Math.min(page * safePageSize, total);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600',
        className
      )}
    >
      <div className="flex items-center gap-2">
        <span>
          Showing{' '}
          <span className="font-semibold text-slate-900">
            {startIndex}–{endIndex}
          </span>{' '}
          of <span className="font-semibold text-slate-900">{total}</span> {itemLabel}
        </span>

        {pageSizeOptions && onPageSizeChange && (
          <select
            aria-label={`${itemLabel} per page`}
            value={String(safePageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-7 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={String(size)}>
                {size} / page
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <span className="px-2 font-medium text-slate-700">
          Page {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
