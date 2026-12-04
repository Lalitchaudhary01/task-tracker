'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  MessageSquareWarning,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { cn } from '@/lib/utils';
import {
  cancelPaymentLinkAction,
  createPaymentLinkAction,
  listPaymentLinksAction,
  sharePaymentLinkAction,
} from '../../actions/payment-links.actions';
import type {
  FinancePaymentLinkDTO,
  PaymentLinksListResponseDTO,
} from '../../types';

interface PaymentLinksClientProps {
  initialData: PaymentLinksListResponseDTO;
}

export function PaymentLinksClient({ initialData }: PaymentLinksClientProps) {
  const [data, setData] = useState<PaymentLinksListResponseDTO>(initialData);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedInstallmentId, setSelectedInstallmentId] = useState(
    initialData.eligibleInstallments[0]?.id ?? ''
  );
  const [acceptPartial, setAcceptPartial] = useState(false);
  const [firstMinPartialAmount, setFirstMinPartialAmount] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendSms, setSendSms] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [detailLink, setDetailLink] = useState<FinancePaymentLinkDTO | null>(
    null
  );
  const [cancelTarget, setCancelTarget] =
    useState<FinancePaymentLinkDTO | null>(null);

  const fetchLinks = useCallback(
    async (overrides?: {
      search?: string;
      status?: string;
      page?: number;
      pageSize?: number;
    }) => {
      setLoading(true);
      const res = await listPaymentLinksAction({
        workspaceId: data.context.workspaceId,
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
        page: overrides?.page ?? page,
        pageSize: overrides?.pageSize ?? pageSize,
      });
      if (res.ok) {
        setData(res.data);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
      setLoading(false);
    },
    [data.context.workspaceId, search, status, page, pageSize]
  );

  const chosenInstallment = useMemo(
    () =>
      data.eligibleInstallments.find((i) => i.id === selectedInstallmentId) ??
      null,
    [data.eligibleInstallments, selectedInstallmentId]
  );

  const openCreateModal = () => {
    const first = data.eligibleInstallments[0] ?? null;
    setSelectedInstallmentId(first?.id ?? '');
    setCustomerName(first?.clientName ?? '');
    setCustomerEmail(first?.clientEmail ?? '');
    setCustomerContact(first?.clientPhone ?? '');
    setAcceptPartial(false);
    setFirstMinPartialAmount('');
    setExpiresInDays(7);
    setSendEmail(false);
    setSendSms(false);
    setDescription('');
    setCreateOpen(true);
  };

  const handleInstallmentChange = (nextId: string) => {
    setSelectedInstallmentId(nextId);
    const match = data.eligibleInstallments.find((i) => i.id === nextId);
    if (match) {
      setCustomerName(match.clientName);
      setCustomerEmail(match.clientEmail);
      setCustomerContact(match.clientPhone);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstallmentId) return;
    setCreating(true);
    setBanner(null);

    const res = await createPaymentLinkAction({
      workspaceId: data.context.workspaceId,
      paymentInstallmentId: selectedInstallmentId,
      acceptPartial,
      ...(acceptPartial && firstMinPartialAmount
        ? { firstMinPartialAmount }
        : {}),
      expiresInDays,
      sendEmail,
      sendSms,
      customerName,
      customerEmail,
      customerContact,
      description,
    });

    if (res.ok) {
      setCreateOpen(false);
      setBanner({
        type: 'success',
        text: `Generated Razorpay Payment Link ${res.data.internalReference} (${res.data.razorpayPaymentLinkId}).`,
      });
      await fetchLinks({ page: 1 });
      setDetailLink(res.data);
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setCreating(false);
  };

  const handleCopyAndLog = async (link: FinancePaymentLinkDTO) => {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
    } catch {
      // Fallback: continue recording copy attempt cleanly
    }
    const res = await sharePaymentLinkAction({
      workspaceId: data.context.workspaceId,
      paymentLinkId: link.id,
      channel: 'COPY_LINK',
    });
    if (res.ok) {
      setBanner({
        type: 'success',
        text: `Copied ${link.shortUrl} to clipboard. Delivery attempt recorded.`,
      });
      setDetailLink(res.data.link);
      await fetchLinks();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  };

  const handleWhatsAppShare = async (link: FinancePaymentLinkDTO) => {
    const res = await sharePaymentLinkAction({
      workspaceId: data.context.workspaceId,
      paymentLinkId: link.id,
      channel: 'WHATSAPP',
    });
    if (res.ok) {
      setBanner({ type: 'success', text: res.data.deliveryMessage });
      setDetailLink(res.data.link);
      await fetchLinks();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  };

  const handleCancelConfirm = async (reason?: string) => {
    if (!cancelTarget) return;
    const res = await cancelPaymentLinkAction({
      workspaceId: data.context.workspaceId,
      paymentLinkId: cancelTarget.id,
      reason: reason || 'Cancelled via Finance Payment Links workspace',
    });
    if (res.ok) {
      setCancelTarget(null);
      setBanner({
        type: 'success',
        text: `Cancelled payment link ${res.data.internalReference}.`,
      });
      if (detailLink?.id === res.data.id) setDetailLink(res.data);
      await fetchLinks();
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Razorpay Payment Links"
        subtitle="Generate server-validated payment links from active installment balances and track delivery and expiry lifecycle."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchLinks()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
              />
              Refresh
            </button>
            {data.context.canCreatePaymentLinks && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Generate Payment Link
              </button>
            )}
          </div>
        }
      />

      {!data.razorpayStatus.isConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Razorpay Status: {data.razorpayStatus.statusLabel}
            </p>
            <p className="mt-0.5 text-amber-800">
              {data.razorpayStatus.message} Creating live or test Razorpay links requires server-side credentials.
            </p>
          </div>
        </div>
      )}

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
          <p className="text-[11px] font-medium text-slate-500">Active Links</p>
          <p className="mt-1 text-2xl font-bold text-[#5249C9] tabular-nums">
            {data.summary.activeCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Paid Links</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {data.summary.paidCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Expired Links</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {data.summary.expiredCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Cancelled</p>
          <p className="mt-1 text-2xl font-bold text-slate-600 tabular-nums">
            {data.summary.cancelledCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
            void fetchLinks({ search: val, page: 1 });
          }}
          placeholder="Search ref, plink ID, client, or schedule..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by payment link status"
          value={status}
          onChange={(e) => {
            const val = e.target.value;
            setStatus(val);
            setPage(1);
            void fetchLinks({ status: val, page: 1 });
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="ALL">Status: All</option>
          <option value="CREATED">Created (Active)</option>
          <option value="PARTIALLY_PAID">Partially Paid</option>
          <option value="PAID">Paid</option>
          <option value="EXPIRED">Expired</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="FAILED">Failed</option>
        </select>
      </div>

      {/* Payment Links Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <EmptyState
            icon={<Link2 className="h-6 w-6 text-slate-400" />}
            title="No Razorpay payment links generated yet"
            description="Select an eligible active installment to generate a backend-verified payment link."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Link Ref &amp; Razorpay ID</th>
                    <th className="px-4 py-3">Client / Installment</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Link Status</th>
                    <th className="px-4 py-3">Delivery</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((link) => (
                    <tr key={link.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-[#5249C9]">
                          {link.internalReference}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {link.razorpayPaymentLinkId ?? 'Pending ID'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {link.clientName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {link.scheduleReference} • {link.installmentReference}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <p className="font-bold text-slate-900">
                          {link.amountDisplay}
                        </p>
                        <p className="text-[10.5px] text-emerald-700">
                          Paid: {link.amountPaidDisplay}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                            link.status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700'
                              : link.status === 'PARTIALLY_PAID'
                                ? 'bg-amber-50 text-amber-800'
                                : link.status === 'EXPIRED' ||
                                    link.status === 'FAILED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : link.status === 'CANCELLED'
                                    ? 'bg-slate-100 text-slate-500'
                                    : 'bg-indigo-50 text-[#5249C9]'
                          )}
                        >
                          {link.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {link.deliveryStatus.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {link.expiresAt
                          ? link.expiresAt.slice(0, 10)
                          : 'No expiry'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {link.shortUrl && (
                            <button
                              type="button"
                              onClick={() => handleCopyAndLog(link)}
                              title="Copy link & record share"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Copy className="h-3 w-3" />
                              Copy
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailLink(link)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            Details
                          </button>
                          {data.context.canCancelPaymentLinks &&
                            (link.status === 'CREATED' ||
                              link.status === 'PARTIALLY_PAID') && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(link)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Ban className="h-3 w-3" />
                                Cancel
                              </button>
                            )}
                        </div>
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
              itemLabel="payment links"
              onPageChange={(nextPage) => {
                setPage(nextPage);
                void fetchLinks({ page: nextPage });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
                void fetchLinks({ pageSize: nextSize, page: 1 });
              }}
            />
          </>
        )}
      </div>

      {/* Create Payment Link Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate Razorpay Payment Link"
        subtitle="Payable amount is calculated automatically from the installment's verified remaining database balance."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          {data.eligibleInstallments.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              No eligible unpaid installments on active schedules exist yet.
              Activate a payment schedule first.
            </div>
          ) : (
            <>
              <div>
                <label className="block font-medium text-slate-700">
                  Select Eligible Installment
                </label>
                <select
                  value={selectedInstallmentId}
                  onChange={(e) => handleInstallmentChange(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {data.eligibleInstallments.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.installmentReference} — {inst.clientName} (Remaining:{' '}
                      {inst.remainingDisplay})
                      {inst.hasActiveLink ? ' [Active link exists]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {chosenInstallment && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Schedule:</span>
                    <span className="font-semibold text-slate-900">
                      {chosenInstallment.scheduleReference}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Authoritative Payable Amount:
                    </span>
                    <span className="font-bold text-[#5249C9]">
                      {chosenInstallment.remainingDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due Date:</span>
                    <span className="font-mono text-slate-700">
                      {chosenInstallment.dueDate}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">
                    Link Expiry (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">
                    Customer Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">
                    Customer Phone (Optional)
                  </label>
                  <input
                    type="text"
                    value={customerContact}
                    onChange={(e) => setCustomerContact(e.target.value)}
                    placeholder="+919999999999"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={acceptPartial}
                    onChange={(e) => setAcceptPartial(e.target.checked)}
                    className="rounded border-slate-300 text-[#635BDB]"
                  />
                  Allow partial payments on Razorpay checkout
                </label>
                {acceptPartial && (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={firstMinPartialAmount}
                    onChange={(e) => setFirstMinPartialAmount(e.target.value)}
                    placeholder="Optional minimum first partial amount"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                  />
                )}
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-slate-600">
                    <input
                      type="checkbox"
                      checked={sendEmail}
                      onChange={(e) => setSendEmail(e.target.checked)}
                    />
                    Razorpay Email Notify
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-600">
                    <input
                      type="checkbox"
                      checked={sendSms}
                      onChange={(e) => setSendSms(e.target.checked)}
                    />
                    Razorpay SMS Notify
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Shown on Razorpay hosted link page"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2"
            >
              Close
            </button>
            {data.eligibleInstallments.length > 0 && (
              <button
                type="submit"
                disabled={creating || !data.razorpayStatus.isConfigured}
                className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                {creating
                  ? 'Creating via Razorpay...'
                  : !data.razorpayStatus.isConfigured
                    ? 'Razorpay Credentials Required'
                    : 'Generate Link'}
              </button>
            )}
          </div>
        </form>
      </Modal>

      {/* Link Detail & Delivery Modal */}
      <Modal
        open={Boolean(detailLink)}
        onClose={() => setDetailLink(null)}
        title={
          detailLink
            ? `${detailLink.internalReference} • ${detailLink.clientName}`
            : 'Payment Link Details'
        }
        maxWidth="max-w-lg"
      >
        {detailLink && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Razorpay Link ID:</span>
                <span className="font-mono font-semibold">
                  {detailLink.razorpayPaymentLinkId ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount / Paid:</span>
                <span className="font-bold">
                  {detailLink.amountDisplay} / {detailLink.amountPaidDisplay}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Delivery Status:</span>
                <span className="font-semibold text-[#5249C9]">
                  {detailLink.deliveryStatus.replace(/_/g, ' ')}
                </span>
              </div>
              {detailLink.shortUrl && (
                <div className="pt-1">
                  <a
                    href={detailLink.shortUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all font-mono text-[11px] text-[#5249C9] underline"
                  >
                    {detailLink.shortUrl}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {detailLink.shortUrl && (
                <button
                  type="button"
                  onClick={() => handleCopyAndLog(detailLink)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 py-2 font-semibold text-white hover:bg-[#5249C9]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy URL
                </button>
              )}
              <button
                type="button"
                onClick={() => handleWhatsAppShare(detailLink)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
              >
                <MessageSquareWarning className="h-3.5 w-3.5 text-amber-600" />
                {data.razorpayStatus.whatsappConfigured
                  ? 'Share via WhatsApp'
                  : 'WhatsApp (Config Required)'}
              </button>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-slate-900">
                Delivery Attempt History ({detailLink.deliveryAttempts.length})
              </p>
              {detailLink.deliveryAttempts.length === 0 ? (
                <p className="text-slate-500">No delivery attempts recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
                  {detailLink.deliveryAttempts.map((att, idx) => (
                    <div key={idx} className="py-2">
                      <p className="font-semibold text-slate-800">
                        {att.channel} • {att.status}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {att.note} — {att.actorName} ({new Date(att.timestamp).toLocaleString()})
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
        title="Cancel Razorpay Payment Link?"
        description="This revokes the payment link via Razorpay API so no further online payments can be completed on it."
        confirmLabel="Cancel Payment Link"
        variant="danger"
        requireNote
        noteLabel="Cancellation Reason"
        notePlaceholder="e.g., Superseded by updated schedule amount..."
      />
    </div>
  );
}
