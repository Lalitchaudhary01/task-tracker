'use client';

import React, { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  CalendarClock,
  Eye,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { cn } from '@/lib/utils';
import { listPaymentSchedulesAction } from '../../actions/schedules.actions';
import type { PaymentSchedulesListResponseDTO } from '../../types';

const CreatePaymentScheduleModal = dynamic(
  () =>
    import('./CreatePaymentScheduleModal').then(
      (m) => m.CreatePaymentScheduleModal
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const PaymentScheduleDetailDrawer = dynamic(
  () =>
    import('./PaymentScheduleDetailDrawer').then(
      (m) => m.PaymentScheduleDetailDrawer
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

interface PaymentSchedulesClientProps {
  initialData: PaymentSchedulesListResponseDTO;
  initialScheduleId?: string | null;
}

export function PaymentSchedulesClient({
  initialData,
  initialScheduleId = null,
}: PaymentSchedulesClientProps) {
  const [data, setData] = useState<PaymentSchedulesListResponseDTO>(initialData);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [service, setService] = useState('ALL');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'totalAmount' | 'nextDueDate'>(
    'createdAt'
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailScheduleId, setDetailScheduleId] = useState<string | null>(
    initialScheduleId
  );

  const fetchSchedules = useCallback(
    async (overrides?: {
      search?: string;
      status?: string;
      service?: string;
      assignedEmployeeId?: string;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: 'createdAt' | 'totalAmount' | 'nextDueDate';
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    }) => {
      setLoading(true);
      setErrorMsg(null);
      const nextQuery = {
        workspaceId: data.context.workspaceId,
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
        service: overrides?.service ?? service,
        assignedEmployeeId: overrides?.assignedEmployeeId ?? assignedEmployeeId,
        dateFrom: overrides?.dateFrom ?? dateFrom,
        dateTo: overrides?.dateTo ?? dateTo,
        sortBy: overrides?.sortBy ?? sortBy,
        sortDir: overrides?.sortDir ?? sortDir,
        page: overrides?.page ?? page,
        pageSize: overrides?.pageSize ?? pageSize,
      };
      const res = await listPaymentSchedulesAction(nextQuery);
      if (res.ok) {
        setData(res.data);
      } else {
        setErrorMsg(res.error);
      }
      setLoading(false);
    },
    [
      data.context.workspaceId,
      search,
      status,
      service,
      assignedEmployeeId,
      dateFrom,
      dateTo,
      sortBy,
      sortDir,
      page,
      pageSize,
    ]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Schedules"
        subtitle="Manage structured client payment plans, installment splits, and billing lifecycle governance."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchSchedules()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            {data.context.canCreateSchedules && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Payment Schedule
              </button>
            )}
          </div>
        }
      />

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search, Filters & Sort Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
              void fetchSchedules({ search: val, page: 1 });
            }}
            placeholder="Search reference, client, deal ref, or service..."
            className="w-full sm:w-72"
          />

          <select
            aria-label="Filter by schedule status"
            value={status}
            onChange={(e) => {
              const val = e.target.value;
              setStatus(val);
              setPage(1);
              void fetchSchedules({ status: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Status: All</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            aria-label="Filter by service"
            value={service}
            onChange={(e) => {
              const val = e.target.value;
              setService(val);
              setPage(1);
              void fetchSchedules({ service: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Service: All</option>
            {data.services.map((svc) => (
              <option key={svc} value={svc}>
                {svc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by assigned employee"
            value={assignedEmployeeId}
            onChange={(e) => {
              const val = e.target.value;
              setAssignedEmployeeId(val);
              setPage(1);
              void fetchSchedules({ assignedEmployeeId: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Owner: All</option>
            {data.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Created from date"
            value={dateFrom}
            onChange={(e) => {
              const val = e.target.value;
              setDateFrom(val);
              setPage(1);
              void fetchSchedules({ dateFrom: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          />

          <input
            type="date"
            aria-label="Created to date"
            value={dateTo}
            onChange={(e) => {
              const val = e.target.value;
              setDateTo(val);
              setPage(1);
              void fetchSchedules({ dateTo: val, page: 1 });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          />

          <select
            aria-label="Sort payment schedules"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':') as [
                'createdAt' | 'totalAmount' | 'nextDueDate',
                'asc' | 'desc',
              ];
              setSortBy(sb);
              setSortDir(sd);
              void fetchSchedules({ sortBy: sb, sortDir: sd });
            }}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="createdAt:desc">Sort: Newest First</option>
            <option value="createdAt:asc">Sort: Oldest First</option>
            <option value="totalAmount:desc">Sort: Highest Deal Value</option>
            <option value="totalAmount:asc">Sort: Lowest Deal Value</option>
            <option value="nextDueDate:asc">Sort: Earliest Due Date</option>
          </select>
        </div>
      </div>

      {/* Schedules Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="h-6 w-6 text-slate-400" />}
            title="No payment schedules match your filters"
            description="Create a structured payment schedule from active clients to begin tracking installments and manual settlements."
            action={
              data.context.canCreateSchedules ? (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Payment Schedule
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3">Client / Deal</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3 text-right">Deal Value</th>
                    <th className="px-4 py-3 text-right">Verified / Remaining</th>
                    <th className="px-4 py-3">Next Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((sch) => (
                    <tr
                      key={sch.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-[#5249C9]">
                          {sch.scheduleReference}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {sch.installmentsCount} installment
                          {sch.installmentsCount === 1 ? '' : 's'} •{' '}
                          {sch.templateType.replace('_', ' ')}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {sch.clientName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {sch.clientCode}
                          {sch.dealReference ? ` • ${sch.dealReference}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">
                          {sch.serviceName}
                        </p>
                        {sch.assignedEmployeeName && (
                          <p className="text-[11px] text-slate-400">
                            Owner: {sch.assignedEmployeeName}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {sch.totalAmountDisplay}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <p className="font-semibold text-emerald-700">
                          {sch.verifiedPaidDisplay}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Rem: {sch.remainingDisplay}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                        {sch.nextDueDate ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                            sch.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sch.status === 'PARTIALLY_PAID'
                                ? 'bg-amber-50 text-amber-800'
                                : sch.status === 'CANCELLED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : sch.status === 'DRAFT'
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-indigo-50 text-[#5249C9]'
                          )}
                        >
                          {sch.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailScheduleId(sch.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5 text-slate-500" />
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.totalCount}
              itemLabel="schedules"
              onPageChange={(nextPage) => {
                setPage(nextPage);
                void fetchSchedules({ page: nextPage });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
                void fetchSchedules({ pageSize: nextSize, page: 1 });
              }}
            />
          </>
        )}
      </div>

      {createOpen && (
        <CreatePaymentScheduleModal
          open={createOpen}
          workspaceId={data.context.workspaceId}
          defaultCurrency={data.profile.defaultCurrency}
          currencyFormat={data.profile.currencyFormat}
          timezone={data.profile.timezone}
          clients={data.clients}
          projects={data.projects}
          employees={data.employees}
          onClose={() => setCreateOpen(false)}
          onCreated={(detail) => {
            void fetchSchedules({ page: 1 });
            setDetailScheduleId(detail.id);
          }}
        />
      )}

      {Boolean(detailScheduleId) && (
        <PaymentScheduleDetailDrawer
          open={Boolean(detailScheduleId)}
          scheduleId={detailScheduleId}
          context={data.context}
          profile={data.profile}
          projects={data.projects}
          employees={data.employees}
          onClose={() => setDetailScheduleId(null)}
          onUpdated={() => void fetchSchedules()}
        />
      )}
    </div>
  );
}
