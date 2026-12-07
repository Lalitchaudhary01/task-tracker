# ArthoVista Cron Jobs — Usage, Pause Status & Re-Enable Guide

Date: December 7, 2026  
Reason Paused: Vercel Hobby Plan limit (`Hobby accounts are limited to daily cron jobs. This cron expression (0 * * * *) would run more than once per day.`)

---

## 1. Why Vercel Deployment Blocked

[`vercel.json`](../../vercel.json) previously registered an hourly Vercel Cron job (`"schedule": "0 * * * *"` -> 24 runs/day) for `/api/cron/finance-reminders`.  
Vercel's **Hobby** tier restricts scheduled crons to at most once per day (`0 0 * * *`). Because standard JSON files cannot contain `//` or `/* ... */` comments without failing deployment JSON parsing, the `"crons"` array was removed from `vercel.json` (backup saved below) and the two cron route handlers were temporarily paused with comments in code.

Previously active `vercel.json` block (disabled):
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [
    {
      "path": "/api/cron/finance-reminders",
      "schedule": "0 * * * *"
    }
  ]
}
```

---

## 2. Complete Cron Job Inventory & Where Each Is Used

There are **two background cron endpoints** in this repository:

### A. Finance Collections Reminder Cron
- **Route Endpoint:** `app/api/cron/finance-reminders/route.ts` (`GET` and `POST`)
- **Auth Guard:** Requires `Authorization: Bearer <CRON_SECRET>` using `timingSafeEqual` (HTTP `503` if `CRON_SECRET` is unset, HTTP `401` on bad token).
- **What It Normally Does:**
  1. Queries all workspaces with `prisma.financeReminderSettings` (`isEnabled: true`).
  2. Loads each workspace's Finance profile via `getOrInitializeFinanceProfile` (`features/finance/services/finance-profile.service.ts`).
  3. Runs `runReminderSchedulerBatch` (`features/finance/services/reminder-scheduler.service.ts`) to dispatch due/overdue installment reminders via Email and WhatsApp.
- **UI Hint Location:**
  - `features/finance/services/collection.service.ts` (`cronConfiguredHint`) -> displayed inside `features/finance/components/collections/ReminderSettingsClient.tsx` (`/finance/collections/reminders`).
- **Tests:** `features/finance/__tests__/phase5-collections-reminders.test.ts` (verifies `timingSafeEqual` & `CRON_SECRET` checks remain intact).
- **Current Status:** `handleCronExecution` in `app/api/cron/finance-reminders/route.ts` is commented out after auth checks and returns `{ ok: true, paused: true, status: 'PAUSED' }`.

### B. Business Analytics Scheduled Reports Cron
- **Route Endpoint:** `app/api/cron/analytics-reports/route.ts` (`GET` and `POST`)
- **Auth Guard:** Requires `Authorization: Bearer <CRON_SECRET>` using `timingSafeEqual` (HTTP `503` if `CRON_SECRET` is unset, HTTP `401` on bad token).
- **What It Normally Does:**
  1. Calls `runDueScheduledReportsCron({ batchLimit: 20 })` (`features/business-analytics/services/scheduled-reports.service.ts`).
  2. Finds due active `AnalyticsScheduledReport` records (`nextRunAt <= now`) and retries failed deliveries (`nextRetryAt <= now`).
  3. Renders CSV/HTML/PDF artifacts and dispatches via Email/Webhook or in-app notifications (`features/business-analytics/services/scheduled-report-delivery.service.ts`).
- **UI Hint & Modals:**
  - `features/business-analytics/services/scheduled-report-delivery.service.ts` (`cronMessage`) -> displayed in `features/business-analytics/components/scheduled-reports/ScheduledReportsClient.tsx` and `CreateScheduleWizardModal.tsx` (`/analytics/scheduled-reports`).
- **Tests:** `features/business-analytics/__tests__/phase9-scheduled-reports.test.ts` (verifies HTTP `503` when secret missing and HTTP `401` on invalid bearer token).
- **Current Status:** `runDueScheduledReportsCron` in `app/api/cron/analytics-reports/route.ts` is commented out after auth checks and returns `{ ok: true, paused: true, status: 'PAUSED' }`.

---

## 3. What Still Works Right Now (While Cron Is Paused)

Even with Vercel background cron paused, all manual triggers still work normally inside the app:
- **Business Analytics Scheduled Reports (`/analytics/scheduled-reports`):** Clicking **"Run Now"** (`runScheduledReportNowAction`) or **"Retry"** (`retryScheduledExecutionAction`) executes reports immediately.
- **Finance Collections (`/finance/collections` & `/finance/collections/reminders`):** Manual reminder triggers and collection workflows still operate directly without `vercel.json` cron.

---

## 4. How to Re-Enable Cron Jobs Later

1. **Uncomment handlers** in:
   - `app/api/cron/finance-reminders/route.ts` (uncomment the top `prisma` / service imports, the `enabledWorkspaces` loop, and remove the `PAUSED` early return).
   - `app/api/cron/analytics-reports/route.ts` (uncomment the `runDueScheduledReportsCron` import and `try/catch` block, and remove the `PAUSED` early return).
2. **Update UI hints (optional)** in:
   - `features/finance/services/collection.service.ts`
   - `features/business-analytics/services/scheduled-report-delivery.service.ts`
3. **Choose a scheduling option:**
   - **Option 1 — Vercel Hobby (Once Per Day Only):** Add `"crons"` back to `vercel.json` using a daily schedule such as `"0 9 * * *"` (9:00 AM UTC daily — note Hobby tier limits total cron count and restricts frequency to daily).
   - **Option 2 — Vercel Pro (Hourly or Custom Frequency):** Add `"crons"` back to `vercel.json` with `"0 * * * *"` for both `/api/cron/finance-reminders` and `/api/cron/analytics-reports`.
   - **Option 3 — External Free Cron Trigger (Works on Vercel Hobby Too!):** Keep `"crons"` omitted from `vercel.json`, set `CRON_SECRET` in Vercel Environment Variables, uncomment the two route handlers, and trigger `GET` or `POST` on `/api/cron/finance-reminders` and `/api/cron/analytics-reports` from GitHub Actions or cron-job.org with header `Authorization: Bearer <CRON_SECRET>`.
