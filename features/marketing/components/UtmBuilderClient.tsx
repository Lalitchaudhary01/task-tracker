'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { Check, Copy, Save } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { updateMarketingCampaignAction } from '../actions';
import { hasMarketingPermission } from '../lib/permissions-client';
import { buildUtmTrackingUrl } from '../lib/formulas';
import type { MarketingCampaignDTO, MarketingPortalContextDTO } from '../types';
import { SchemaSyncPendingBanner } from './MarketingBadges';

export function UtmBuilderClient({
  context,
  campaigns,
}: {
  context: MarketingPortalContextDTO;
  campaigns: MarketingCampaignDTO[];
}) {
  const { pushToast } = useGlobalToasts();
  const [selectedCampaignId, setSelectedCampaignId] = useState(
    campaigns[0]?.id ?? ''
  );
  const [baseUrl, setBaseUrl] = useState(
    campaigns[0]?.landingPageUrl || 'https://arthovista.com'
  );
  const [utmSource, setUtmSource] = useState(campaigns[0]?.utmSource || 'google');
  const [utmMedium, setUtmMedium] = useState(campaigns[0]?.utmMedium || 'cpc');
  const [utmCampaign, setUtmCampaign] = useState(
    campaigns[0]?.utmCampaign || campaigns[0]?.code.toLowerCase() || ''
  );
  const [utmTerm, setUtmTerm] = useState(campaigns[0]?.utmTerm || '');
  const [utmContent, setUtmContent] = useState(campaigns[0]?.utmContent || '');
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  const canUpdateCampaign = hasMarketingPermission(
    context,
    'marketing.campaigns.manage'
  );

  const built = useMemo(
    () =>
      buildUtmTrackingUrl({
        baseUrl,
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
      }),
    [baseUrl, utmSource, utmMedium, utmCampaign, utmTerm, utmContent]
  );

  const handleCampaignPick = (id: string) => {
    setSelectedCampaignId(id);
    const c = campaigns.find((item) => item.id === id);
    if (!c) return;
    if (c.landingPageUrl) setBaseUrl(c.landingPageUrl);
    if (c.utmSource) setUtmSource(c.utmSource);
    if (c.utmMedium) setUtmMedium(c.utmMedium);
    setUtmCampaign(c.utmCampaign || c.code.toLowerCase());
    setUtmTerm(c.utmTerm || '');
    setUtmContent(c.utmContent || '');
  };

  const handleCopy = async () => {
    if (!built.ok) return;
    try {
      await navigator.clipboard.writeText(built.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      pushToast({ title: 'UTM URL copied to clipboard', variant: 'success' });
    } catch {
      pushToast({ title: 'Unable to copy automatically', variant: 'danger' });
    }
  };

  const handleSaveToCampaign = () => {
    if (!selectedCampaignId) return;
    startTransition(async () => {
      const res = await updateMarketingCampaignAction({
        campaignId: selectedCampaignId,
        landingPageUrl: baseUrl,
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
      });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      pushToast({
        title: 'Campaign UTM defaults updated',
        variant: 'success',
      });
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="UTM Tracking Link Builder"
        subtitle="Standardize utm_source, utm_medium, utm_campaign, utm_term, and utm_content parameters for accurate campaign attribution."
      />

      <SchemaSyncPendingBanner show={context.schemaPendingSync} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-4 lg:col-span-2 text-xs">
          {campaigns.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Prefill from Existing Campaign (Optional)
              </label>
              <select
                value={selectedCampaignId}
                onChange={(e) => handleCampaignPick(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-slate-900"
              >
                <option value="">Custom UTM Link</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Landing Page URL *
            </label>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://arthovista.com/pricing"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                utm_source
              </label>
              <input
                type="text"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                placeholder="google, meta, linkedin, newsletter"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                utm_medium
              </label>
              <input
                type="text"
                value={utmMedium}
                onChange={(e) => setUtmMedium(e.target.value)}
                placeholder="cpc, paid_social, email, organic"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                utm_campaign
              </label>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                placeholder="q4_brand_search"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                utm_term
              </label>
              <input
                type="text"
                value={utmTerm}
                onChange={(e) => setUtmTerm(e.target.value)}
                placeholder="task+management+saas"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              utm_content
            </label>
            <input
              type="text"
              value={utmContent}
              onChange={(e) => setUtmContent(e.target.value)}
              placeholder="hero_cta_variant_a"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            Generated Tracking URL
          </h2>
          {built.ok ? (
            <div className="break-all rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800">
              {built.url}
            </div>
          ) : (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700">
              {built.error}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={!built.ok}
              onClick={handleCopy}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied URL' : 'Copy Tracking URL'}
            </button>

            {canUpdateCampaign && selectedCampaignId && (
              <button
                type="button"
                disabled={isPending || !built.ok}
                onClick={handleSaveToCampaign}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save UTM Defaults to Campaign
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
