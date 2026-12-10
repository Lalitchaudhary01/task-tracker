# ArthoVista Marketing & Campaign Management Portal — Implementation Report

**Date:** 2026-12-09  
**Project Path:** `/Users/lalit-m4/arthovista/task-tracker/`  
**Stack:** Next.js 16.4.6 (App Router + Turbopack), TypeScript, Tailwind CSS v4, Prisma 6.19.3, PostgreSQL, Zod

---

## 1. Architecture Audit & Reuse

Inspection of the existing Finance, HR, Drive Management, Business Analytics, Notification Centre, and RBAC subsystems established the conventions followed across this portal:

- **Layered Backend Pattern:** Thin Next.js Server Actions (`features/marketing/actions/`) -> Zod Schemas (`features/marketing/schemas/`) -> Domain Services (`features/marketing/services/`) -> Workspace-Isolated Prisma Repositories (`features/marketing/repositories/`).
- **Dynamic RBAC Integration:** Integrated directly into [permissions-catalog.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/permissions-catalog.ts), [RolesClient.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/roles/components/RolesClient.tsx), [RoleFormModal.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/roles/components/RoleFormModal.tsx), and [Sidebar.tsx](file:///Users/lalit-m4/arthovista/task-tracker/components/layout/Sidebar.tsx). No separate authorization or role table was created.
- **UI & Chrome Reuse:** Reused [PortalNotificationBell.tsx](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/PortalNotificationBell.tsx), [ToastProvider.tsx](file:///Users/lalit-m4/arthovista/task-tracker/components/providers/ToastProvider.tsx) (`useGlobalToasts` — zero `WorkspaceProvider` bundle leakage), `PageHeader`, `PaginationBar`, `SearchInput`, `Modal`, `EmptyState`, and `triggerBrowserCsvDownload` (`lib/utils.ts`).
- **Existing Business Analytics Compatibility:** Left existing [marketing-analytics.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/business-analytics/services/marketing-analytics.service.ts) and [custom-report-registry.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/business-analytics/services/custom-report-registry.service.ts) untouched so all Phase 1–10 Business Analytics regression tests remain green until schema sync is approved.
- **No Duplicate CRM Lead Module:** Audited `.env` and [analytics-data-source.service.ts](file:///Users/lalit-m4/arthovista/task-tracker/features/business-analytics/services/analytics-data-source.service.ts): no external Sales CRM tables reside in `task-tracker` (`PaymentSchedule.crmDealId` and `DriveClient` are the workspace client/deal links). Accordingly, `MarketingAttribution` stores attribution/UTM touchpoints linked to `externalLeadId`, `crmDealId`, and `DriveClient` without duplicating a CRM leads database.

---

## 2. Modules Implemented (`/marketing/**`)

| Module | Route | Permissions | Capabilities Implemented |
| :--- | :--- | :--- | :--- |
| **Marketing Overview** | `/marketing` | `marketing.portal.view` | Database-driven KPIs (campaigns, spend, impressions, clicks, leads, qualified leads, CPL, conversion rate, conversions, ROAS), date range & platform filters, spend vs. revenue trend bars, platform readiness, top campaigns, attention alerts, recent activity. |
| **Campaign Management** | `/marketing/campaigns` & `/marketing/campaigns/[id]` | `marketing.campaigns.view`, `marketing.campaigns.manage` | Full CRUD (name, description, platform, objective, status, budget, start/end dates, audience, landing URL, UTM defaults, manager assignment, notes), search, filters, pagination, budget utilization, daily metrics recording, detail history timeline, manager assignment notification. |
| **Google Ads Integration** | `/marketing/google-ads` | `marketing.integrations.manage` | Server OAuth 2.0 flow (`https://accounts.google.com/o/oauth2/v2/auth`), `/api/marketing/google-ads/callback`, AES-256-GCM encrypted token storage, refresh-token renewal, Customer ID & MCC management, official Google Ads API v18 GAQL sync with retry/rate-limit handling, manual sync trigger, sync log history. |
| **Meta Ads Integration** | `/marketing/meta-ads` | `marketing.integrations.manage` | Meta Business OAuth 2.0 (`ads_read`, `business_management`, `pages_show_list`), `/api/marketing/meta-ads/callback`, Facebook Page & Ad Account selection, Graph API v21.0 campaign & ad-level insights fetcher (`x-business-use-case-usage` awareness, App Review transparency), manual sync trigger, sync logs. |
| **Leads & Attribution** | `/marketing/leads` | `marketing.leads.view`, `marketing.leads.manage` | First-Touch vs. Last-Touch switcher, Unknown/Unattributed filter, New/Qualified/Converted/Lost KPIs & conversion rate, CPL, campaign-wise & source-wise breakdowns, CRM/Client attribution modal, `/api/marketing/attribution/ingest` webhook. |
| **UTM Link Builder** | `/marketing/utm-builder` | `marketing.leads.manage` | Interactive UTM URL constructor (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`), `http`/`https` validation, campaign prefill, clipboard copy, save UTMs directly back to campaign. |
| **Budget & ROI** | `/marketing/budget` | `marketing.budget.view`, `marketing.budget.manage` | Planned Budget vs. Actual Spend vs. Remaining, daily & monthly average spend, CPL, CPA, Attributed Revenue, strictly separated **ROAS** (ratio `Rev / Spend`) vs. **ROI** (`(Rev - Spend) / Spend * 100`), campaign & platform comparisons, monthly allocation modal. |
| **Reports & Exports** | `/marketing/reports` | `marketing.reports.view`, `marketing.reports.export` | 7 report views (Campaign Performance, Google Ads, Meta Ads, Lead Attribution, Marketing Spend, ROI & ROAS, Monthly Summary), date/platform filters, formula-safe CSV download (`triggerBrowserCsvDownload`), print stylesheet support (`window.print()`). |
| **Integrations Hub & Settings** | `/marketing/integrations`, `/marketing/settings` | `marketing.integrations.manage`, `marketing.settings.manage` | Unified OAuth/CRM readiness cards, sync logs, callback/webhook reference endpoints, user permission matrix inspection, Marketing activity log feed. |

---

## 3. Database Schema Changes Proposed (Not Synchronized — Awaiting Approval)

Added purely **additive, workspace-isolated** enums and models in [prisma/schema.prisma](file:///Users/lalit-m4/arthovista/task-tracker/prisma/schema.prisma) (`npx prisma validate` and local `npx prisma generate` succeeded; **no `prisma db push` or migration was run**):

- **Enums:** `MarketingPlatform`, `MarketingCampaignStatus`, `MarketingAccountStatus`, `MarketingSyncStatus`, `MarketingAttributionModel`, `MarketingLeadStage`
- **Models:**
  1. `MarketingPlatformAccount` (`@@unique([workspaceId, platform, externalAccountId])` — stores AES-256-GCM ciphertext/IV/auth-tag tokens only)
  2. `MarketingCampaign` (`@@unique([workspaceId, code])`, indexes on `[workspaceId, status, platform]`, `[workspaceId, managerId]`, `[platformAccountId, externalCampaignId]`)
  3. `MarketingCampaignMetric` (`@@unique([workspaceId, campaignId, metricDate, sourceType, adExternalId])` for idempotent manual + API sync upserts)
  4. `MarketingAttribution` (`@@unique([workspaceId, externalLeadId, attributionModel])`, indexes on `[workspaceId, campaignId, leadStage]`, `[workspaceId, utmSource, utmMedium]`)
  5. `MarketingBudget` (`@@unique([workspaceId, campaignId, periodMonth])`)
  6. `MarketingSyncLog` (`@@unique([workspaceId, idempotencyKey])`, index on `[workspaceId, platform, startedAt]`)
  7. `MarketingActivityLog` (indexes on `[workspaceId, createdAt]`, `[campaignId, createdAt]`)

**Graceful Pre-Sync Behavior:** All Marketing repository/service reads catch Prisma `P2021` (missing table prior to `prisma db push`) and render clean empty states with a `SchemaSyncPendingBanner` (zero mock data, zero 500 crashes).

---

## 4. Dynamic RBAC Permissions Implemented

Added 12 granular permissions under resource `'marketing'` in [permissions-catalog.ts](file:///Users/lalit-m4/arthovista/task-tracker/lib/permissions-catalog.ts):
- `marketing.portal.view`
- `marketing.campaigns.view`, `marketing.campaigns.manage`
- `marketing.leads.view`, `marketing.leads.manage`
- `marketing.budget.view`, `marketing.budget.manage`
- `marketing.reports.view`, `marketing.reports.export`
- `marketing.integrations.manage`
- `marketing.settings.manage`
- `marketing.audit.view`

Default non-admin system roles (`MANAGER`, `TEAM_LEAD`, `EMPLOYEE`, `VIEWER`) receive **zero** Marketing permissions automatically; Workspace `ADMIN` receives full oversight via `DEFAULT_ADMIN_PERMISSION_KEYS`, and custom Marketing roles receive explicit opt-in grants via Roles & Permissions.

---

## 5. Integrations Status (Completed Architecture vs. Pending External Credentials)

- **Completed Backend + UI Integration Boundaries:**
  - Google Ads OAuth 2.0 + GAQL sync (`features/marketing/lib/google-ads/client.ts`)
  - Meta Marketing API OAuth 2.0 + Graph v21.0 insights (`features/marketing/lib/meta-ads/client.ts`)
  - Workspace-bound AES-256-GCM token encryption & HMAC-SHA256 CSRF OAuth states (`features/marketing/lib/token-crypto.ts`)
  - Sales CRM & DriveClient attribution bridge (`features/marketing/lib/crm-connector/client.ts` & `/api/marketing/attribution/ingest`)
- **Pending Environment Credentials & External Approvals:**
  - Google Ads API requires `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REDIRECT_URI`, `GOOGLE_ADS_DEVELOPER_TOKEN`, and `MARKETING_ENCRYPTION_KEY`.
  - Meta Marketing API requires `META_APP_ID`, `META_APP_SECRET`, `META_ADS_REDIRECT_URI`, `MARKETING_ENCRYPTION_KEY`, and Meta App Review (`ads_read`).
  - Automated CRM polling requires optional `SALES_CRM_API_URL` + `SALES_CRM_API_KEY`; inbound webhook capture requires `MARKETING_ATTRIBUTION_WEBHOOK_SECRET`.
  - Neither provider displays fake connected accounts or simulated sync metrics.

---

## 6. Files Created and Modified

### Modified Existing Files
- `prisma/schema.prisma` (additive Marketing enums, models, and inverse relations)
- `types/index.ts` (added `marketing.*` permission union & `'marketing'` resource)
- `lib/permissions-catalog.ts` (added `MARKETING_PERMISSION_KEYS` to `PERMISSION_CATALOG`)
- `lib/audit.ts` (added `MARKETING_*` target types to `AuditLogInput`)
- `features/roles/components/RolesClient.tsx` & `features/roles/components/RoleFormModal.tsx` (added `marketing` permission resource group)
- `components/layout/Sidebar.tsx` (added `Marketing Portal` link for Admins & delegated Marketing users)

### Created Marketing Feature Files & App Routes
- `features/marketing/types/*`, `features/marketing/constants/*`, `features/marketing/schemas/*`
- `features/marketing/lib/`: `authorization.ts`, `permissions-client.ts`, `token-crypto.ts`, `formulas.ts`, `google-ads/client.ts`, `meta-ads/client.ts`, `crm-connector/client.ts`, `index.ts`
- `features/marketing/repositories/`: `marketing.repository.ts`, `index.ts`
- `features/marketing/services/`: `marketing-dashboard.service.ts`, `campaign.service.ts`, `attribution.service.ts`, `budget-roi.service.ts`, `integrations.service.ts`, `reports.service.ts`, `index.ts`
- `features/marketing/actions/`: `marketing.actions.ts`, `index.ts`
- `features/marketing/components/`: `MarketingPortalLayout.tsx`, `MarketingBadges.tsx`, `MarketingOverviewClient.tsx`, `CampaignsClient.tsx`, `CampaignDetailClient.tsx`, `PlatformIntegrationClient.tsx`, `LeadsAttributionClient.tsx`, `UtmBuilderClient.tsx`, `BudgetRoiClient.tsx`, `MarketingReportsClient.tsx`, `IntegrationsHubClient.tsx`, `MarketingSettingsClient.tsx`, `index.ts`
- `features/marketing/__tests__/marketing-portal.test.ts`
- `app/api/marketing/`: `google-ads/callback/route.ts`, `meta-ads/callback/route.ts`, `attribution/ingest/route.ts`
- `app/marketing/`: `_components/MarketingSectionGate.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `page.tsx`, `campaigns/page.tsx`, `campaigns/[id]/page.tsx`, `google-ads/page.tsx`, `meta-ads/page.tsx`, `leads/page.tsx`, `utm-builder/page.tsx`, `budget/page.tsx`, `reports/page.tsx`, `integrations/page.tsx`, `settings/page.tsx`

---

## 7. Verification Results (Post-Final Edit)

| Verification Command | Result |
| :--- | :--- |
| `npx prisma validate` | Passed (exit `0`) |
| `npx tsc --noEmit` | Passed (exit `0`, 0 errors) |
| `npm run lint` | Passed (exit `0`, 0 errors, 0 warnings) |
| Full Unit Test Run (`npx tsx --test ...`) | **`298/298` passed** (`0` failed, `0` skipped — includes `5/5` Marketing test suites) |
| `npm run build` (`BypassSandbox: true`) | Passed (`110/110` routes built cleanly in `5.1s` compile + `12.3s` TS, exit `0`) |

---

## 8. Known Limitations & Safety Confirmations

1. **Pending Schema Push:** `prisma db push` has **not** been run; PostgreSQL tables for Marketing await your explicit approval.
2. **External Ad APIs:** Google Ads & Meta Ads OAuth exchanges and real sync tests used mocked `fetch` transports in unit tests (`marketing-portal.test.ts`), as live API tokens/developer tokens are not configured in `.env`.
3. **Cron Jobs Remain Paused:** Both [finance-reminders route](file:///Users/lalit-m4/arthovista/task-tracker/app/api/cron/finance-reminders/route.ts) and [analytics-reports route](file:///Users/lalit-m4/arthovista/task-tracker/app/api/cron/analytics-reports/route.ts) remain `PAUSED`, `vercel.json` is unmodified, no scheduled sync cron jobs were added, and no Git push or production deployment occurred.
