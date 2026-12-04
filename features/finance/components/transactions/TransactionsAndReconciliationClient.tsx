'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { cn } from '@/lib/utils';
import { listUnifiedTransactionsAction } from '../../actions/gateway-transactions.actions';
import {
  getReconciliationDataAction,
  resolveReconciliationIssueAction,
  runReconciliationScanAction,
} from '../../actions/reconciliation.actions';
import type {
  GatewayTransactionsResponseDTO,
  PaymentReconciliationIssueDTO,
  ReconciliationResponseDTO,
} from '../../types';

interface TransactionsAndReconciliationClientProps {
  initialTransactions: GatewayTransactionsResponseDTO;
  initialReconciliation: ReconciliationResponseDTO;
  initialTab?: 'LEDGER' | 'RECONCILIATION';
}

export function TransactionsAndReconciliationClient({
  initialTransactions,
  initialReconciliation,
  initialTab = 'LEDGER',
}: TransactionsAndReconciliationClientProps) {
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'RECONCILIATION'>(
    initialTab
  );
  const [txData, setTxData] =
    useState<GatewayTransactionsResponseDTO>(initialTransactions);
  const [reconData, setReconData] =
    useState<ReconciliationResponseDTO>(initialReconciliation);

  const [search, setSearch] = useState('');
  const [entryType, setEntryType] = useState<
    'ALL' | 'MANUAL' | 'RAZORPAY' | 'REFUND'
  >('ALL');
  const [page, setPage] = useState(initialTransactions.page);
  const [pageSize, setPageSize] = useState(initialTransactions.pageSize);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [resolveTarget, setResolveTarget] =
    useState<PaymentReconciliationIssueDTO | null>(null);
  const [resolveStatus, setResolveStatus] = useState<
    'INVESTIGATING' | 'RESOLVED' | 'DISMISSED'
  >('RESOLVED');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [savingResolve, setSavingResolve] = useState(false);

  const fetchLedger = useCallback(
    async (overrides?: {
      search?: string;
      entryType?: 'ALL' | 'MANUAL' | 'RAZORPAY' | 'REFUND';
      page?: number;
      pageSize?: number;
    }) => {
      setLoading(true);
      const res = await listUnifiedTransactionsAction({
        workspaceId: txData.context.workspaceId,
        search: overrides?.search ?? search,
        entryType: overrides?.entryType ?? entryType,
        page: overrides?.page ?? page,
        pageSize: overrides?.pageSize ?? pageSize,
      });
      if (res.ok) setTxData(res.data);
      else setBanner({ type: 'error', text: res.error });
      setLoading(false);
    },
    [txData.context.workspaceId, search, entryType, page, pageSize]
  );

  const handleRunReconScan = async () => {
    setScanning(true);
    setBanner(null);
    const res = await runReconciliationScanAction({
      workspaceId: reconData.context.workspaceId,
    });
    if (res.ok) {
      setReconData(res.data.data);
      setBanner({
        type: 'success',
        text: `Reconciliation scan completed. ${res.data.createdCount} new discrepancy record${res.data.createdCount === 1 ? '' : 's'} flagged.`,
      });
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setScanning(false);
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setSavingResolve(true);
    const res = await resolveReconciliationIssueAction({
      workspaceId: reconData.context.workspaceId,
      issueId: resolveTarget.id,
      status: resolveStatus,
      resolutionNotes,
    });
    if (res.ok) {
      setResolveTarget(null);
      setResolutionNotes('');
      const refreshed = await getReconciliationDataAction({
        workspaceId: reconData.context.workspaceId,
      });
      if (refreshed.ok) setReconData(refreshed.data);
      setBanner({
        type: 'success',
        text: `Updated ${res.data.issueReference} to ${res.data.status}.`,
      });
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setSavingResolve(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transactions & Reconciliation"
        subtitle="Immutable unified ledger separating Manual Receipts, Razorpay Captures, and Refunds alongside reconciliation exceptions."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchLedger()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            {txData.context.canResolveReconciliation && (
              <button
                type="button"
                onClick={handleRunReconScan}
                disabled={scanning}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {scanning ? 'Scanning...' : 'Run Reconciliation Scan'}
              </button>
            )}
          </div>
        }
      />

      {banner && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Online Captured (Razorpay)
          </p>
          <p className="mt-1 text-xl font-bold text-[#5249C9] tabular-nums">
            {txData.summary.onlineCapturedDisplay}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Manual Verified Receipts
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
            {txData.summary.manualVerifiedDisplay}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Refunds Processed
          </p>
          <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
            {txData.summary.refundsProcessedDisplay}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Open Reconciliation Issues
          </p>
          <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
            {reconData.summary.openCount + reconData.summary.investigatingCount}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('LEDGER')}
          className={cn(
            'border-b-2 px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'LEDGER'
              ? 'border-[#635BDB] text-[#5249C9]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          )}
        >
          Unified Transaction Ledger ({txData.totalCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('RECONCILIATION')}
          className={cn(
            'border-b-2 px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'RECONCILIATION'
              ? 'border-[#635BDB] text-[#5249C9]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          )}
        >
          Reconciliation &amp; Webhooks ({reconData.issues.length})
        </button>
      </div>

      {activeTab === 'LEDGER' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
                void fetchLedger({ search: val, page: 1 });
              }}
              placeholder="Search reference, pay_ID, client, schedule..."
              className="w-full sm:w-72"
            />
            <select
              aria-label="Filter by ledger entry source"
              value={entryType}
              onChange={(e) => {
                const val = e.target.value as
                  | 'ALL'
                  | 'MANUAL'
                  | 'RAZORPAY'
                  | 'REFUND';
                setEntryType(val);
                setPage(1);
                void fetchLedger({ entryType: val, page: 1 });
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Source: All Entries</option>
              <option value="RAZORPAY">Online Gateway (Razorpay)</option>
              <option value="MANUAL">Manual Payments</option>
              <option value="REFUND">Refunds</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {txData.items.length === 0 ? (
              <EmptyState
                icon={<CreditCard className="h-6 w-6 text-slate-400" />}
                title="No transactions recorded yet"
                description="Captured Razorpay payments, verified manual receipts, and refunds will appear here."
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3">Source &amp; Method</th>
                        <th className="px-4 py-3">Client / Installment</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Gateway Ref</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {txData.items.map((item) => (
                        <tr key={`${item.entryType}-${item.id}`} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-mono font-semibold text-[#5249C9]">
                              {item.internalReference}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {item.occurredAt}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                'inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold',
                                item.entryType === 'RAZORPAY'
                                  ? 'bg-indigo-50 text-[#5249C9]'
                                  : item.entryType === 'REFUND'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-emerald-50 text-emerald-700'
                              )}
                            >
                              {item.entryType}
                            </span>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {item.paymentMethod}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {item.clientName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {item.scheduleReference} • {item.installmentReference}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                            {item.amountDisplay}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                            {item.referenceNumber}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700">
                              {item.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {item.entryType === 'RAZORPAY' &&
                              item.refundableRemainingPaise > 0 &&
                              txData.context.canRequestRefunds && (
                                <Link
                                  href="/finance/refunds"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Refund
                                </Link>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  page={txData.page}
                  pageSize={txData.pageSize}
                  total={txData.totalCount}
                  itemLabel="entries"
                  onPageChange={(nextPage) => {
                    setPage(nextPage);
                    void fetchLedger({ page: nextPage });
                  }}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                    void fetchLedger({ pageSize: nextSize, page: 1 });
                  }}
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Exceptions */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Payment Reconciliation Exceptions ({reconData.issues.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Discrepancies are never auto-modified silently; every resolution is explicitly audited.
            </p>

            {reconData.issues.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                No reconciliation discrepancies detected.
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {reconData.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#5249C9]">
                          {issue.issueReference}
                        </span>
                        <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          {issue.issueType}
                        </span>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {issue.status}
                      </span>
                    </div>
                    <p className="text-slate-700">{issue.description}</p>
                    {issue.resolutionNotes && (
                      <p className="text-[11px] text-emerald-700">
                        Resolution ({issue.resolvedByName}): {issue.resolutionNotes}
                      </p>
                    )}
                    {reconData.context.canResolveReconciliation &&
                      (issue.status === 'OPEN' ||
                        issue.status === 'INVESTIGATING') && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setResolveTarget(issue);
                              setResolveStatus('RESOLVED');
                              setResolutionNotes('');
                            }}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-100"
                          >
                            Investigate / Resolve
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Verified Webhook Log */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Razorpay Webhook Events ({reconData.recentWebhooks.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Idempotent event log deduplicated by X-Razorpay-Event-Id.
            </p>
            {reconData.recentWebhooks.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No verified webhook deliveries received yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {reconData.recentWebhooks.map((evt) => (
                  <div key={evt.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800">
                        {evt.eventType}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          evt.processingStatus === 'PROCESSED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : evt.processingStatus === 'FAILED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {evt.processingStatus}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[10.5px] text-slate-400 truncate">
                      {evt.eventId} • {evt.entityId || 'No entity'}
                    </p>
                    {evt.failureReason && (
                      <p className="text-[11px] text-rose-600">
                        {evt.failureReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title="Update Reconciliation Exception"
        subtitle={resolveTarget?.issueReference}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResolveSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Status</label>
            <select
              value={resolveStatus}
              onChange={(e) =>
                setResolveStatus(
                  e.target.value as 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED'
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700">
              Resolution Notes (Required)
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Document investigation findings and audit basis..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResolveTarget(null)}
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingResolve}
              className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white"
            >
              {savingResolve ? 'Saving...' : 'Save Resolution'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
