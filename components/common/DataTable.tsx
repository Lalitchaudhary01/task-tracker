'use client';

import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ColumnDef<T> {
  key: string;
  header: string;
  sortable?: boolean;
  className?: string;
  headerClassName?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T) => string;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
  onSort?: (key: string) => void;
  onRowClick?: (row: T) => void;
  expandedRowKeys?: Set<string>;
  renderExpandedRow?: (row: T) => React.ReactNode;
  caption?: string;
  emptyState?: React.ReactNode;
  compact?: boolean;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  sortKey,
  sortDir = 'asc',
  onSort,
  onRowClick,
  expandedRowKeys,
  renderExpandedRow,
  caption,
  emptyState,
  compact = false,
}: DataTableProps<T>) {
  if (data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div
        tabIndex={0}
        role="region"
        aria-label={caption ?? 'Data table'}
        className="table-scroll-region"
      >
        <table className="w-full border-collapse text-left">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/90 backdrop-blur-xs">
            <tr>
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      isSorted
                        ? sortDir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    className={cn(
                      'px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap',
                      compact ? 'py-2.5' : 'py-3',
                      col.headerClassName
                    )}
                  >
                    {col.sortable && onSort ? (
                      <button
                        type="button"
                        onClick={() => onSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#635BDB]" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#635BDB]" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-400" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row) => {
              const rowKey = keyExtractor(row);
              const isExpanded = Boolean(
                expandedRowKeys?.has(rowKey) && renderExpandedRow
              );
              return (
                <React.Fragment key={rowKey}>
                  <tr
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(
                      'transition-colors',
                      isExpanded && 'bg-slate-50/70',
                      onRowClick
                        ? 'cursor-pointer hover:bg-slate-50/80'
                        : 'hover:bg-slate-50/50'
                    )}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          'px-3 text-sm text-slate-700 align-middle',
                          compact ? 'py-2.5' : 'py-3',
                          col.className
                        )}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                  {isExpanded && renderExpandedRow && (
                    <tr className="bg-slate-50/60">
                      <td colSpan={columns.length} className="px-4 py-3.5">
                        {renderExpandedRow(row)}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
