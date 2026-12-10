'use client';

import React, { useState, useTransition } from 'react';
import { Info, Plus } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import {
  getMarketingBudgetRoiAction,
  upsertMarketingBudgetAction,
} from '../actions';
import {
  ROAS_FORMULA_DISCLOSURE,
  ROI_FORMULA_DISCLOSURE,
} from '../constants/policies';
import { hasMarketingPermission } from '../lib/permissions-client';
import { formatMarketingCurrency } from '../lib/formulas';
import type { BudgetRoiResponseDTO } from '../services';
import {
  MarketingKpiCard,
  PlatformBadge,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function BudgetRoiClient({
  initialData,
}: {
  initialData: BudgetRoiResponseDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [modalOpen, setModalOpen] = useState(false);
  const [campaignId, setCampaignId] = useState(
    initialData.campaignRows[0]?.id ?? ''
  );
  const [periodMonth, setPeriodMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [plannedRupees, setPlannedRupees] = useState('50000');
  const [actualRupees, setActualRupees] = useState('0');
  const [revenueRupees, setRevenueRupees] = useState('0');
  const [notes, setNotes] = useState('');
  const [isPending, startTransition] = useTransition();

  const canManage = hasMarketingPermission(
    data.context,
    'marketing.budget.manage'
  );

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertMarketingBudgetAction({
        campaignId,
        periodMonth,
        plannedBudgetAmount: Number(plannedRupees || 0),
        actualSpendAmount: Number(actualRupees || 0),
        attributedRevenueAmount: Number(revenueRupees || 0),
        notes,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      const fresh = await getMarketingBudgetRoiAction();
      if (fresh.ok) setData(fresh.data);
      pushToast({ title: 'Monthly campaign budget saved', variant: 'success' });
      setModalOpen(false);
    });
  };

  const s = data.summary;
  const currency = data.context.currency;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Budget & ROI"
        subtitle="Compare planned budget, actual daily/monthly spend, CPL, CPA, attributed revenue, ROAS, and net ROI across campaigns and platforms."
        actions={
          canManage && data.campaignRows.length > 0 ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Allocate Monthly Budget
            </button>
          ) : null
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 text-xs text-slate-700 sm:grid-cols-2">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#635BDB]" />
          <span>{ROAS_FORMULA_DISCLOSURE}</span>
        </div>
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{ROI_FORMULA_DISCLOSURE}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:grid-cols-6">
        <MarketingKpiCard
          label="Planned Budget"
          value={formatMarketingCurrency(s.plannedBudgetPaise, currency)}
        />
        <MarketingKpiCard
          label="Actual Spend"
          value={formatMarketingCurrency(s.actualSpendPaise, currency)}
          sublabel={`Daily avg: ${formatMarketingCurrency(s.dailySpendPaise, currency)}`}
        />
        <MarketingKpiCard
          label="Remaining Budget"
          value={formatMarketingCurrency(s.remainingBudgetPaise, currency)}
          sublabel={`Monthly avg: ${formatMarketingCurrency(s.monthlySpendPaise, currency)}`}
        />
        <MarketingKpiCard
          label="CPL / CPA"
          value={
            s.cplPaise !== null
              ? formatMarketingCurrency(s.cplPaise, currency)
              : 'N/A'
          }
          sublabel={`CPA: ${s.cpaPaise !== null ? formatMarketingCurrency(s.cpaPaise, currency) : 'N/A'}`}
        />
        <MarketingKpiCard
          label="ROAS (Gross Ratio)"
          value={s.roasRatio !== null ? `${s.roasRatio}x` : 'N/A'}
          sublabel={`Revenue: ${formatMarketingCurrency(s.attributedRevenuePaise, currency)}`}
        />
        <MarketingKpiCard
          label="ROI (Net %)"
          value={s.roiPct !== null ? `${s.roiPct}%` : 'N/A'}
          sublabel={`${s.conversionsCount} acquisitions`}
        />
      </div>

      {/* Platform Comparison */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Platform Comparison (ROAS vs. ROI)
        </h2>
        {data.platformComparisons.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No platform budget or spend data available yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Platform</th>
                  <th className="px-3 py-2 text-right">Campaigns</th>
                  <th className="px-3 py-2 text-right">Planned</th>
                  <th className="px-3 py-2 text-right">Actual Spend</th>
                  <th className="px-3 py-2 text-right">CPL</th>
                  <th className="px-3 py-2 text-right">CPA</th>
                  <th className="px-3 py-2 text-right">Revenue</th>
                  <th className="px-3 py-2 text-right">ROAS</th>
                  <th className="px-3 py-2 text-right">ROI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.platformComparisons.map((row) => (
                  <tr key={row.platform}>
                    <td className="px-3 py-2.5">
                      <PlatformBadge platform={row.platform} />
                    </td>
                    <td className="px-3 py-2.5 text-right">{row.campaignCount}</td>
                    <td className="px-3 py-2.5 text-right">
                      {formatMarketingCurrency(row.plannedBudgetPaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium">
                      {formatMarketingCurrency(row.actualSpendPaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {row.cplPaise !== null
                        ? formatMarketingCurrency(row.cplPaise, currency)
                        : 'N/A'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {row.cpaPaise !== null
                        ? formatMarketingCurrency(row.cpaPaise, currency)
                        : 'N/A'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">
                      {formatMarketingCurrency(row.attributedRevenuePaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {row.roasRatio !== null ? `${row.roasRatio}x` : 'N/A'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {row.roiPct !== null ? `${row.roiPct}%` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Campaign-Wise Budget Table */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Campaign-Wise Budget &amp; Profitability
        </h2>
        {data.campaignRows.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No campaigns found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Campaign</th>
                  <th className="px-3 py-2 text-right">Budget</th>
                  <th className="px-3 py-2 text-right">Spend</th>
                  <th className="px-3 py-2 text-right">Remaining</th>
                  <th className="px-3 py-2 text-right">Revenue</th>
                  <th className="px-3 py-2 text-right">ROAS</th>
                  <th className="px-3 py-2 text-right">ROI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.campaignRows.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {c.code} · {c.name}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {formatMarketingCurrency(c.budgetPaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {formatMarketingCurrency(c.actualSpendPaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {formatMarketingCurrency(
                        c.budgetPaise - c.actualSpendPaise,
                        currency
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">
                      {formatMarketingCurrency(c.attributedRevenuePaise, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {c.roasRatio !== null ? `${c.roasRatio}x` : 'N/A'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {c.roiPct !== null ? `${c.roiPct}%` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Allocate / Update Monthly Campaign Budget"
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="budget-alloc-form"
              disabled={isPending}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              {isPending ? 'Saving...' : 'Save Budget'}
            </button>
          </>
        }
      >
        <form
          id="budget-alloc-form"
          onSubmit={handleSaveBudget}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Campaign</label>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3"
            >
              {data.campaignRows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Period Month (YYYY-MM)
            </label>
            <input
              type="month"
              required
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
            />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Planned</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={plannedRupees}
                onChange={(e) => setPlannedRupees(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Spend</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={actualRupees}
                onChange={(e) => setActualRupees(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Revenue</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={revenueRupees}
                onChange={(e) => setRevenueRupees(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
