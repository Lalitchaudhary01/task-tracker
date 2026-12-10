'use client';

import React, { useDeferredValue, useState, useTransition } from 'react';
import Link from 'next/link';
import { BarChart2, Edit2, Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { todayYmdLocal } from '@/lib/domain-helpers';
import {
  createMarketingCampaignAction,
  listMarketingCampaignsAction,
  recordManualCampaignMetricAction,
  updateMarketingCampaignAction,
} from '../actions';
import {
  MARKETING_OBJECTIVES,
  MARKETING_PLATFORM_LABELS,
  MARKETING_STATUS_LABELS,
} from '../constants/policies';
import { hasMarketingPermission } from '../lib/permissions-client';
import { formatMarketingCurrency } from '../lib/formulas';
import type {
  MarketingCampaignDTO,
  MarketingCampaignListResponseDTO,
  MarketingCampaignStatusType,
  MarketingPlatformType,
} from '../types';
import {
  CampaignStatusBadge,
  PlatformBadge,
  SchemaSyncPendingBanner,
} from './MarketingBadges';

export function CampaignsClient({
  initialData,
}: {
  initialData: MarketingCampaignListResponseDTO;
}) {
  const { pushToast } = useGlobalToasts();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [platform, setPlatform] = useState<'ALL' | MarketingPlatformType>('ALL');
  const [status, setStatus] = useState<'ALL' | MarketingCampaignStatusType>('ALL');
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  const canManage = hasMarketingPermission(
    data.context,
    'marketing.campaigns.manage'
  );

  // Campaign Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MarketingCampaignDTO | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formPlatform, setFormPlatform] =
    useState<MarketingPlatformType>('GOOGLE_ADS');
  const [objective, setObjective] = useState('LEAD_GENERATION');
  const [formStatus, setFormStatus] =
    useState<MarketingCampaignStatusType>('DRAFT');
  const [budgetRupees, setBudgetRupees] = useState('50000');
  const [startDate, setStartDate] = useState(todayYmdLocal());
  const [endDate, setEndDate] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [landingPageUrl, setLandingPageUrl] = useState('');
  const [utmSource, setUtmSource] = useState('');
  const [utmMedium, setUtmMedium] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [utmTerm, setUtmTerm] = useState('');
  const [utmContent, setUtmContent] = useState('');
  const [managerId, setManagerId] = useState('');
  const [notes, setNotes] = useState('');

  // Metric Modal State
  const [metricCampaign, setMetricCampaign] =
    useState<MarketingCampaignDTO | null>(null);
  const [metricDate, setMetricDate] = useState(todayYmdLocal());
  const [impressions, setImpressions] = useState('0');
  const [reach, setReach] = useState('0');
  const [clicks, setClicks] = useState('0');
  const [spendRupees, setSpendRupees] = useState('0');
  const [leadsCount, setLeadsCount] = useState('0');
  const [conversionsCount, setConversionsCount] = useState('0');
  const [revenueRupees, setRevenueRupees] = useState('0');

  const reload = (
    nextSearch = deferredSearch,
    nextPlatform = platform,
    nextStatus = status,
    nextPage = page
  ) => {
    startTransition(async () => {
      const res = await listMarketingCampaignsAction({
        search: nextSearch,
        platform: nextPlatform,
        status: nextStatus,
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

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setFormPlatform('GOOGLE_ADS');
    setObjective('LEAD_GENERATION');
    setFormStatus('DRAFT');
    setBudgetRupees('50000');
    setStartDate(todayYmdLocal());
    setEndDate('');
    setTargetAudience('');
    setLandingPageUrl('');
    setUtmSource('');
    setUtmMedium('');
    setUtmCampaign('');
    setUtmTerm('');
    setUtmContent('');
    setManagerId(data.managers[0]?.id ?? '');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (c: MarketingCampaignDTO) => {
    setEditing(c);
    setName(c.name);
    setDescription(c.description);
    setFormPlatform(c.platform);
    setObjective(c.objective);
    setFormStatus(c.status);
    setBudgetRupees(String(c.budgetPaise / 100));
    setStartDate(c.startDate);
    setEndDate(c.endDate ?? '');
    setTargetAudience(c.targetAudience);
    setLandingPageUrl(c.landingPageUrl);
    setUtmSource(c.utmSource);
    setUtmMedium(c.utmMedium);
    setUtmCampaign(c.utmCampaign);
    setUtmTerm(c.utmTerm);
    setUtmContent(c.utmContent);
    setManagerId(c.managerId ?? '');
    setNotes(c.notes);
    setModalOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetAmount = Number(budgetRupees || 0);
    if (!Number.isFinite(budgetAmount) || budgetAmount < 0) {
      pushToast({ title: 'Enter a valid budget amount.', variant: 'danger' });
      return;
    }

    startTransition(async () => {
      const payload = {
        name,
        description,
        platform: formPlatform,
        objective,
        status: formStatus,
        budgetAmount,
        startDate,
        endDate: endDate.trim() ? endDate.trim() : null,
        targetAudience,
        landingPageUrl,
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
        managerId: managerId || null,
        notes,
      };
      const res = editing
        ? await updateMarketingCampaignAction({
            campaignId: editing.id,
            ...payload,
          })
        : await createMarketingCampaignAction(payload);

      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      pushToast({
        title: editing ? 'Campaign updated' : 'Campaign created',
        variant: 'success',
      });
      setModalOpen(false);
      reload();
    });
  };

  const handleSaveMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metricCampaign) return;
    startTransition(async () => {
      const res = await recordManualCampaignMetricAction({
        campaignId: metricCampaign.id,
        metricDate,
        impressions: Number(impressions || 0),
        reach: Number(reach || 0),
        clicks: Number(clicks || 0),
        spendAmount: Number(spendRupees || 0),
        leadsCount: Number(leadsCount || 0),
        conversionsCount: Number(conversionsCount || 0),
        revenueAmount: Number(revenueRupees || 0),
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      pushToast({ title: 'Daily campaign metrics saved', variant: 'success' });
      setMetricCampaign(null);
      reload();
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Campaign Management"
        subtitle="Manage cross-channel campaigns, budgets, UTM defaults, assignments, and daily performance."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Campaign
            </button>
          ) : null
        }
      />

      <SchemaSyncPendingBanner show={data.context.schemaPendingSync} />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
            reload(val, platform, status, 1);
          }}
          placeholder="Search campaign name, code, UTM..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by Platform"
          value={platform}
          onChange={(e) => {
            const p = e.target.value as 'ALL' | MarketingPlatformType;
            setPlatform(p);
            setPage(1);
            reload(search, p, status, 1);
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
        >
          <option value="ALL">All Platforms</option>
          {(Object.keys(MARKETING_PLATFORM_LABELS) as MarketingPlatformType[]).map(
            (p) => (
              <option key={p} value={p}>
                {MARKETING_PLATFORM_LABELS[p]}
              </option>
            )
          )}
        </select>
        <select
          aria-label="Filter by Status"
          value={status}
          onChange={(e) => {
            const s = e.target.value as 'ALL' | MarketingCampaignStatusType;
            setStatus(s);
            setPage(1);
            reload(search, platform, s, 1);
          }}
          className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          {(
            Object.keys(MARKETING_STATUS_LABELS) as MarketingCampaignStatusType[]
          ).map((s) => (
            <option key={s} value={s}>
              {MARKETING_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {data.items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8">
          <EmptyState
            title="No marketing campaigns found"
            description={
              canManage
                ? 'Create your first campaign or import active campaigns from Google Ads / Meta Ads.'
                : 'No campaigns match the active filters.'
            }
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Platform / Status</th>
                  <th className="px-4 py-3">Budget &amp; Spend</th>
                  <th className="px-4 py-3">Leads / Conv</th>
                  <th className="px-4 py-3">CPL / ROAS</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/marketing/campaigns/${c.id}`}
                        className="font-semibold text-slate-900 hover:text-[#635BDB]"
                      >
                        {c.code} · {c.name}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        {c.startDate} {c.endDate ? `to ${c.endDate}` : '(ongoing)'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PlatformBadge platform={c.platform} />
                        <CampaignStatusBadge status={c.status} />
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div className="font-medium text-slate-900">
                        {formatMarketingCurrency(c.actualSpendPaise, c.currency)} spent
                      </div>
                      <div className="text-[11px] text-slate-500">
                        of {formatMarketingCurrency(c.budgetPaise, c.currency)}
                        {c.budgetUtilizationPct !== null
                          ? ` (${c.budgetUtilizationPct}%)`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div className="font-medium text-slate-900">
                        {c.leadsCount} leads
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.conversionsCount} conversions
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div>
                        CPL:{' '}
                        {c.cplPaise !== null
                          ? formatMarketingCurrency(c.cplPaise, c.currency)
                          : 'N/A'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ROAS: {c.roasRatio !== null ? `${c.roasRatio}x` : 'N/A'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {c.managerName || 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setMetricCampaign(c)}
                            title="Log daily metrics"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <BarChart2 className="h-3 w-3" />
                            Metrics
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            title="Edit campaign"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit2 className="h-3 w-3" />
                            Edit
                          </button>
                        </div>
                      )}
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
            itemLabel="campaigns"
            onPageChange={(next) => {
              setPage(next);
              reload(search, platform, status, next);
            }}
          />
        </div>
      )}

      {/* Create/Edit Campaign Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Campaign · ${editing.code}` : 'Create Marketing Campaign'}
        maxWidth="680px"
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
              form="campaign-crud-form"
              disabled={isPending}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Campaign'}
            </button>
          </>
        }
      >
        <form id="campaign-crud-form" onSubmit={handleSaveCampaign} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Campaign Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Q4 Search Lead Gen"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Platform *</label>
              <select
                value={formPlatform}
                onChange={(e) =>
                  setFormPlatform(e.target.value as MarketingPlatformType)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-slate-900"
              >
                {(Object.keys(MARKETING_PLATFORM_LABELS) as MarketingPlatformType[]).map(
                  (p) => (
                    <option key={p} value={p}>
                      {MARKETING_PLATFORM_LABELS[p]}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[10px] border border-slate-200 p-2.5 text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Objective</label>
              <select
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-slate-900"
              >
                {MARKETING_OBJECTIVES.map((obj) => (
                  <option key={obj} value={obj}>
                    {obj.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as MarketingCampaignStatusType)
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-slate-900"
              >
                {(
                  Object.keys(MARKETING_STATUS_LABELS) as MarketingCampaignStatusType[]
                ).map((s) => (
                  <option key={s} value={s}>
                    {MARKETING_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Budget (INR) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={budgetRupees}
                onChange={(e) => setBudgetRupees(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Marketing Manager
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-slate-900"
              >
                <option value="">Unassigned</option>
                {data.managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.roleTitle})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Target Audience
              </label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="e.g., B2B SaaS Founders in India"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Landing Page URL
              </label>
              <input
                type="url"
                value={landingPageUrl}
                onChange={(e) => setLandingPageUrl(e.target.value)}
                placeholder="https://arthovista.com/demo"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              placeholder="utm_source"
              className="h-9 rounded-[10px] border border-slate-200 px-3 text-slate-900"
            />
            <input
              type="text"
              value={utmMedium}
              onChange={(e) => setUtmMedium(e.target.value)}
              placeholder="utm_medium"
              className="h-9 rounded-[10px] border border-slate-200 px-3 text-slate-900"
            />
            <input
              type="text"
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              placeholder="utm_campaign"
              className="h-9 rounded-[10px] border border-slate-200 px-3 text-slate-900"
            />
          </div>
        </form>
      </Modal>

      {/* Manual Metrics Modal */}
      <Modal
        open={Boolean(metricCampaign)}
        onClose={() => setMetricCampaign(null)}
        title={`Record Metrics · ${metricCampaign?.code ?? ''}`}
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMetricCampaign(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="campaign-metric-form"
              disabled={isPending}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Save Metrics'}
            </button>
          </>
        }
      >
        <form id="campaign-metric-form" onSubmit={handleSaveMetric} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Metric Date *</label>
            <input
              type="date"
              required
              value={metricDate}
              onChange={(e) => setMetricDate(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Impressions</label>
              <input
                type="number"
                min={0}
                value={impressions}
                onChange={(e) => setImpressions(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Reach</label>
              <input
                type="number"
                min={0}
                value={reach}
                onChange={(e) => setReach(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Clicks</label>
              <input
                type="number"
                min={0}
                value={clicks}
                onChange={(e) => setClicks(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Spend (INR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={spendRupees}
                onChange={(e) => setSpendRupees(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Leads</label>
              <input
                type="number"
                min={0}
                value={leadsCount}
                onChange={(e) => setLeadsCount(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Conversions</label>
              <input
                type="number"
                min={0}
                value={conversionsCount}
                onChange={(e) => setConversionsCount(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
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
        </form>
      </Modal>
    </div>
  );
}
