'use client';

import { CreditCard, RotateCcw, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import type {
  PaymentChannelStatusSummaryDTO,
  PaymentMethodBreakdownDTO,
  RefundStatusSummaryDTO,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';

interface PaymentAndRefundAnalysisPanelProps {
  currency: string;
  channelStatuses: PaymentChannelStatusSummaryDTO;
  refundSummary: RefundStatusSummaryDTO;
  byPaymentMethod?: PaymentMethodBreakdownDTO[];
}

export function PaymentAndRefundAnalysisPanel({
  currency,
  channelStatuses,
  refundSummary,
  byPaymentMethod = [],
}: PaymentAndRefundAnalysisPanelProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Manual & Razorpay Channel Verification States */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#5249C9]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Receipt & Gateway Statuses
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Manual verification and Razorpay gateway outcome breakdown.
        </p>

        <div className="mt-4 space-y-2.5 text-xs">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2 flex items-center justify-between">
            <span className="text-emerald-900 font-medium">
              Manual Verified ({channelStatuses.manualVerifiedCount})
            </span>
            <span className="font-semibold text-emerald-700 tabular-nums">
              {formatInrCurrencyPaise(channelStatuses.manualVerifiedPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 flex items-center justify-between">
            <span className="text-amber-900 font-medium">
              Manual Pending Verification ({channelStatuses.manualPendingCount})
            </span>
            <span className="font-semibold text-amber-800 tabular-nums">
              {formatInrCurrencyPaise(channelStatuses.manualPendingPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between">
            <span className="text-slate-700">
              Manual Rejected ({channelStatuses.manualRejectedCount})
            </span>
            <span className="font-medium text-slate-700 tabular-nums">
              {formatInrCurrencyPaise(channelStatuses.manualRejectedPaise, currency)}
            </span>
          </div>

          <div className="my-2 border-t border-slate-100" />

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2 flex items-center justify-between">
            <span className="text-emerald-900 font-medium">
              Razorpay Captured ({channelStatuses.gatewayCapturedCount})
            </span>
            <span className="font-semibold text-emerald-700 tabular-nums">
              {formatInrCurrencyPaise(channelStatuses.gatewayCapturedPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/40 px-3 py-2 flex items-center justify-between">
            <span className="text-rose-900 font-medium">
              Razorpay Failed ({channelStatuses.gatewayFailedCount})
            </span>
            <span className="font-semibold text-rose-700 tabular-nums">
              {formatInrCurrencyPaise(channelStatuses.gatewayFailedPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between">
            <span className="text-slate-700">
              Gateway Authorized ({channelStatuses.gatewayAuthorizedCount})
            </span>
            <span className="font-medium text-slate-700 tabular-nums">
              {formatInrCurrencyPaise(
                channelStatuses.gatewayAuthorizedPaise,
                currency
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Refund Analytics */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-rose-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Refund Status Analysis
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Only <strong>PROCESSED</strong> refunds reduce Net Revenue Collected.
        </p>

        <div className="mt-4 space-y-2.5 text-xs">
          <div className="rounded-lg border border-rose-200 bg-rose-50/40 px-3 py-2.5 flex items-center justify-between">
            <div>
              <span className="font-medium text-rose-900">
                Processed Refunds ({refundSummary.processedCount})
              </span>
              <p className="text-[11px] text-rose-700">
                Deducted from gross collections
              </p>
            </div>
            <span className="font-semibold text-rose-700 tabular-nums">
              {formatInrCurrencyPaise(refundSummary.processedPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2.5 flex items-center justify-between">
            <div>
              <span className="font-medium text-amber-900">
                Pending Queue ({refundSummary.pendingCount})
              </span>
              <p className="text-[11px] text-amber-800">
                Requested, approved, or processing
              </p>
            </div>
            <span className="font-semibold text-amber-800 tabular-nums">
              {formatInrCurrencyPaise(refundSummary.pendingPaise, currency)}
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center justify-between">
            <div>
              <span className="font-medium text-slate-700">
                Rejected / Failed ({refundSummary.rejectedOrFailedCount})
              </span>
              <p className="text-[11px] text-slate-500">
                Excluded from cash deductions
              </p>
            </div>
            <span className="font-medium text-slate-700 tabular-nums">
              {formatInrCurrencyPaise(
                refundSummary.rejectedOrFailedPaise,
                currency
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Payment Method Distribution */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-[#5249C9]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Payment Method Mix
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Verified & captured receipts split by payment rail.
        </p>

        {byPaymentMethod.length === 0 ? (
          <EmptyState
            className="mt-4 py-8"
            title="No verified or captured receipts"
            description="Verified manual records and captured Razorpay payments in this date range will break down by method here."
          />
        ) : (
          <div className="mt-4 space-y-3">
            {byPaymentMethod.map((item) => (
              <div key={`${item.source}-${item.method}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    {item.label} ({item.count})
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatInrCurrencyPaise(item.amountPaise, currency)}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      item.source === 'RAZORPAY'
                        ? 'bg-[#635BDB]'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, item.percent)}%` }}
                  />
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  {item.percent.toFixed(1)}% of gross receipts
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
