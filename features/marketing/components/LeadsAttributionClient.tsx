'use client';

import React, { useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { todayYmdLocal } from '@/lib/domain-helpers';
import {
  getMarketingLeadsAttributionAction,
  upsertMarketingAttributionAction,
} from '../actions';
import { MARKETING_LEAD_STAGE_LABELS } from '../constants/policies';
import { hasMarketingPermission } from '../lib/permissions-client';
import { formatMarketingCurrency } from '../lib/formulas';
import type {
  MarketingAttributionModelType,
  MarketingLeadStageType,
  MarketingLeadsOverviewResponseDTO,
} from '../types';
import {
  LeadStageBadge,
  MarketingKpiCard,
  ReadinessStatusPill,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function LeadsAttributionClient({
  initialData,
}: {
  initialData: MarketingLeadsOverviewResponseDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [model, setModel] = useState<MarketingAttributionModelType>(
    initialData.attributionModel
  );
  const [stage, setStage] = useState<'ALL' | MarketingLeadStageType>('ALL');
  const [search, setSearch] = useState('');
  const [unattributedOnly, setUnattributedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  const canManage = hasMarketingPermission(data.context, 'marketing.leads.manage');

  // Attribution Link Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [externalLeadName, setExternalLeadName] = useState('');
  const [externalLeadId, setExternalLeadId] = useState('');
  const [crmDealId, setCrmDealId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [driveClientId, setDriveClientId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [leadStage, setLeadStage] = useState<MarketingLeadStageType>('NEW');
  const [utmSource, setUtmSource] = useState('');
  const [utmMedium, setUtmMedium] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [revenueRupees, setRevenueRupees] = useState('0');
  const [leadCreatedDate, setLeadCreatedDate] = useState(todayYmdLocal());

  const reload = (
    nextModel = model,
    nextStage = stage,
    nextSearch = search,
    nextUnattr = unattributedOnly,
    nextPage = page
  ) => {
    startTransition(async () => {
      const res = await getMarketingLeadsAttributionAction({
        attributionModel: nextModel,
        campaignId: 'ALL',
        stage: nextStage,
        search: nextSearch,
        unattributedOnly: nextUnattr,
        page: nextPage,
        pageSize: data.pageSize,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setData(res.data);
    });
  };

  const handleSaveAttribution = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertMarketingAttributionAction({
        externalLeadName,
        externalLeadId: externalLeadId.trim() || null,
        crmDealId: crmDealId.trim() || null,
        campaignId: campaignId || null,
        driveClientId: driveClientId || null,
        ownerId: ownerId || null,
        leadStage,
        attributionModel: model,
        utmSource,
        utmMedium,
        utmCampaign,
        attributedRevenueAmount: Number(revenueRupees || 0),
        leadCreatedDate,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      pushToast({ title: 'Attribution link saved', variant: 'success' });
      setModalOpen(false);
      reload();
    });
  };

  const s = data.summary;
  const currency = data.context.currency;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads & UTM Attribution"
        subtitle="First-touch and last-touch attribution linked to Sales CRM leads, UTM sources, and converted clients."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Attribution Model"
              value={model}
              onChange={(e) => {
                const next = e.target.value as MarketingAttributionModelType;
                setModel(next);
                setPage(1);
                reload(next, stage, search, unattributedOnly, 1);
              }}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="LAST_TOUCH">Last-Touch Attribution</option>
              <option value="FIRST_TOUCH">First-Touch Attribution</option>
            </select>
            {canManage && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Link Lead Attribution
              </button>
            )}
          </div>
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3 text-xs">
        <div>
          <span className="font-semibold text-slate-800">
            {data.crmReadiness.label}:
          </span>{' '}
          <span className="text-slate-600">{data.crmReadiness.statusDetail}</span>
        </div>
        <ReadinessStatusPill status={data.crmReadiness.status} />
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        <MarketingKpiCard label="Total Leads" value={String(s.totalLeads)} />
        <MarketingKpiCard label="New Leads" value={String(s.newLeads)} />
        <MarketingKpiCard label="Qualified" value={String(s.qualifiedLeads)} />
        <MarketingKpiCard label="Converted" value={String(s.convertedLeads)} />
        <MarketingKpiCard
          label="Conversion Rate"
          value={
            s.leadConversionRatePct !== null ? `${s.leadConversionRatePct}%` : 'N/A'
          }
          sublabel={`Lost: ${s.lostLeads} · Unattributed: ${s.unattributedLeads}`}
        />
        <MarketingKpiCard
          label="Cost Per Lead"
          value={
            s.costPerLeadPaise !== null
              ? formatMarketingCurrency(s.costPerLeadPaise, currency)
              : 'N/A'
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
            reload(model, stage, val, unattributedOnly, 1);
          }}
          placeholder="Search lead label, CRM deal ID, UTM..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter Lead Stage"
          value={stage}
          onChange={(e) => {
            const st = e.target.value as 'ALL' | MarketingLeadStageType;
            setStage(st);
            setPage(1);
            reload(model, st, search, unattributedOnly, 1);
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
        >
          <option value="ALL">All Lead Stages</option>
          {(Object.keys(MARKETING_LEAD_STAGE_LABELS) as MarketingLeadStageType[]).map(
            (st) => (
              <option key={st} value={st}>
                {MARKETING_LEAD_STAGE_LABELS[st]}
              </option>
            )
          )}
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={unattributedOnly}
            onChange={(e) => {
              const checked = e.target.checked;
              setUnattributedOnly(checked);
              setPage(1);
              reload(model, stage, search, checked, 1);
            }}
            className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
          />
          Unattributed / Unknown leads only
        </label>
      </div>

      {/* Attribution List */}
      {data.items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8">
          <EmptyState
            title="No attribution touchpoints recorded"
            description="Capture UTM attribution via `/api/marketing/attribution/ingest` or link existing CRM deals cleanly without duplicating lead data."
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Lead Reference</th>
                  <th className="px-4 py-3 text-left">Campaign</th>
                  <th className="px-4 py-3 text-left">UTM Source / Medium</th>
                  <th className="px-4 py-3 text-left">Stage</th>
                  <th className="px-4 py-3 text-left">CRM / Client Link</th>
                  <th className="px-4 py-3 text-right">Attributed Rev</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {a.externalLeadName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {a.leadCreatedDate} · {a.ownerName || 'Unassigned'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {a.campaignId
                        ? `${a.campaignCode} · ${a.campaignName}`
                        : 'Unattributed'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {a.utmSource || 'direct'} / {a.utmMedium || 'none'}
                    </td>
                    <td className="px-4 py-3">
                      <LeadStageBadge stage={a.leadStage} />
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      {a.crmDealId || a.externalLeadId || a.driveClientName || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatMarketingCurrency(a.attributedRevenuePaise, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={data.pageSize}
            total={data.totalCount}
            itemLabel="attribution records"
            onPageChange={(next) => {
              setPage(next);
              reload(model, stage, search, unattributedOnly, next);
            }}
          />
        </div>
      )}

      {/* Breakdown by Source */}
      {data.bySource.length > 0 && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Source-Wise Attribution Summary
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {data.bySource.map((src) => (
              <div
                key={`${src.source}-${src.medium}`}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3"
              >
                <div className="font-semibold text-slate-900">
                  {src.source} / {src.medium}
                </div>
                <div className="mt-1 text-slate-600">
                  {src.totalLeads} leads · {src.convertedLeads} converted
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
                  {formatMarketingCurrency(src.revenuePaise, currency)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Link CRM Lead / UTM Attribution"
        maxWidth="600px"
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
              form="attr-link-form"
              disabled={isPending}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              {isPending ? 'Saving...' : 'Save Attribution'}
            </button>
          </>
        }
      >
        <form
          id="attr-link-form"
          onSubmit={handleSaveAttribution}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Lead Label / Prospect Reference *
              </label>
              <input
                type="text"
                required
                value={externalLeadName}
                onChange={(e) => setExternalLeadName(e.target.value)}
                placeholder="e.g., Acme Corp Inbound Inquiry"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Associated Campaign
              </label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3"
              >
                <option value="">Unattributed (Unknown)</option>
                {data.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Stage</label>
              <select
                value={leadStage}
                onChange={(e) =>
                  setLeadStage(e.target.value as MarketingLeadStageType)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5"
              >
                {(
                  Object.keys(MARKETING_LEAD_STAGE_LABELS) as MarketingLeadStageType[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {MARKETING_LEAD_STAGE_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                External CRM Lead ID
              </label>
              <input
                type="text"
                value={externalLeadId}
                onChange={(e) => setExternalLeadId(e.target.value)}
                placeholder="crm-lead-104"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                CRM Deal Reference
              </label>
              <input
                type="text"
                value={crmDealId}
                onChange={(e) => setCrmDealId(e.target.value)}
                placeholder="deal-209"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              placeholder="utm_source"
              className="h-9 rounded-[10px] border border-slate-200 px-3"
            />
            <input
              type="text"
              value={utmMedium}
              onChange={(e) => setUtmMedium(e.target.value)}
              placeholder="utm_medium"
              className="h-9 rounded-[10px] border border-slate-200 px-3"
            />
            <input
              type="text"
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              placeholder="utm_campaign"
              className="h-9 rounded-[10px] border border-slate-200 px-3"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Converted Client
              </label>
              <select
                value={driveClientId}
                onChange={(e) => setDriveClientId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5"
              >
                <option value="">None</option>
                {data.clients.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.code} · {cl.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Owner</label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5"
              >
                <option value="">Unassigned</option>
                {data.managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Attributed Revenue (INR)
              </label>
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
            <label className="block font-medium text-slate-700 mb-1">
              Lead Creation Date
            </label>
            <input
              type="date"
              value={leadCreatedDate}
              onChange={(e) => setLeadCreatedDate(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
