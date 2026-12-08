# Global Notification Centre — Phase 5 Implementation & Verification Report

**Project:** ArthoVista Task Manager (`/Users/lalit-m4/arthovista/task-tracker`)  
**Phase:** Phase 5 — Real-Time Updates, Live Synchronization & Notification Reliability  
**Status:** Complete Locally (All Automated Checks Passing; Live Browser E2E Verification Pending Clean Staging/QA Run; Zero Production Deployment, DB Push, or Git Push)

---

## 1. Initial Real-Time Architecture Audit

Inspection of the Phase 1–4 codebase (`features/notifications/`, `features/providers/components/WorkspaceProvider.tsx`, `components/layout/Header.tsx`, `HrLayout.tsx`, `FinanceLayout.tsx`, `AnalyticsPortalLayout.tsx`, `DrivePortalLayout.tsx`, `next.config.ts`, and `vercel.json`) confirmed:
1. **Fetching & State Before Phase 5:** Notifications were hydrated on initial page load (`loadWorkspaceBundleSingleQuery` / `loadHrWorkspaceReferenceBundle`) or manually fetched inside `PortalNotificationBell` / `NotificationsClient` via `getNotificationFeedAction` / `getUnreadNotificationSummaryAction`. No periodic, focus-triggered, visibility-gated, or cross-tab live updates existed.
2. **Existing Mutations:** Mark-read, mark-unread, mark-all-read, archive, restore, and archive-all-read already returned authoritative PostgreSQL counts (`NotificationMutationResult`), making delta synchronization natural to layer on top.
3. **Standalone Portal Isolation:** Finance (`/finance/*`), Business Analytics (`/analytics/*`), and Drive (`/admin/drive-management/*`) portals intentionally do not mount `WorkspaceProvider` and instead render `PortalNotificationBell`. Any shared real-time engine needed to operate seamlessly with or without `WorkspaceProvider`.
4. **Hosting & Infrastructure Profile:** `vercel.json` targets Vercel serverless (`regions: ["sin1"]`) with PostgreSQL/Prisma and zero Redis/Upstash/WebSocket servers.

---

## 2. Architecture Decision & Justification

**Selected Architecture:** **Visibility-Aware Delta Polling + Same-Origin `BroadcastChannel` Cross-Tab Synchronization**

Why this is optimal for ArthoVista's current infrastructure:
- **Serverless compatibility:** On Vercel Serverless Functions (`nodejs26.x`), long-lived SSE/WebSocket streams occupy stateful lambdas across cold/warm instances and cannot synchronize state across multiple serverless workers without external pub/sub (Redis/Upstash/Kafka), which is prohibited here without approval.
- **Efficiency:** Visibility-aware delta polling fetches only notifications newer than `(sinceCursor.createdAt, sinceCursor.id)` plus status deltas for currently rendered IDs (`trackedIds`) and indexed `GROUP BY` unread counts — never re-downloading full history.
- **Zero idle load:** Timers automatically pause when the browser tab is hidden or offline, coalesce focus/visibility wakeups within a `4s` window, serialize overlapping requests, and apply exponential backoff (`25s -> 50s -> 100s -> 120s` cap) on transient errors.
- **Instant multi-tab responsiveness:** Same-origin `BroadcastChannel` propagates read/unread/archive mutations across open tabs immediately while confirming authoritative state via server delta sync.

---

## 3. Polling & Coordinator Implementation (`NotificationRealtimeEngine`)

Implemented in [`features/notifications/lib/realtime-sync.ts`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/lib/realtime-sync.ts) and wrapped in [`useNotificationRealtimeSync.ts`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/hooks/useNotificationRealtimeSync.ts):
- **Shared Singleton Coordinator:** One ref-counted `NotificationRealtimeEngine` per browser tab ensures `WorkspaceProvider`, `WorkspaceNotificationBell`, `PortalNotificationBell`, and `NotificationsClient` share a single poll timer, listener set, and in-flight mutex without duplicate requests.
- **Cadence & Jitter:** `25,000 ms` base interval with bounded `±3,000 ms` jitter (`22s–28s`) via `computePollDelayWithJitter`.
- **Visibility, Focus & Network Hooks:**
  - `visibilitychange`: cancels timers (`paused`) when hidden; refreshes (`coalesceMs: 4s`) when restored.
  - `focus`: refreshes smoothly when window regains focus (respecting coalesce window).
  - `online`/`offline`: halts network polling when offline (`offline`) and resumes automatically on reconnection.
- **Strict Lifecycle Teardown:** React Strict Mode safe reference counting disconnects timers and listeners cleanly when the final subscriber unmounts.

---

## 4. Delta Synchronization Implementation

Implemented across `notification.types.ts`, `notification.schemas.ts`, `notification.repository.ts`, `notification-feed.service.ts`, and `notification.actions.ts`:
- **Endpoint:** `syncNotificationDeltaAction` → `syncNotificationDeltaService` → `fetchNotificationDeltaRecords`.
- **Seek Cursor + Same-Millisecond Completeness:** Fetches non-archived notifications with `(createdAt > since.createdAt) OR (createdAt === since.createdAt AND id NOT IN trackedIds)` ordered deterministically by `(createdAt DESC, id DESC)`. Multiple notifications created inside the same millisecond are never dropped or duplicated.
- **Tracked State Diffs:** Returns `stateUpdates` (`{ id, read, readAt, archivedAt }`) for up to `100` client-visible IDs so read/unread toggles and archival actions performed elsewhere propagate accurately without refetching the full feed.
- **Read-Only Isolation:** Delta synchronization performs PostgreSQL reads and category unread aggregations only — it never invokes external Email or WhatsApp channels.

---

## 5. Notification Bell Updates

Upgraded [`WorkspaceNotificationBell.tsx`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/WorkspaceNotificationBell.tsx), [`PortalNotificationBell.tsx`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/PortalNotificationBell.tsx), [`NotificationBellDropdown.tsx`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/NotificationBellDropdown.tsx), and [`WorkspaceProvider.tsx`](file:///Users/lalit-m4/arthovista/task-tracker/features/providers/components/WorkspaceProvider.tsx):
- All 5 portals (`Header.tsx` Main Dashboard, `HrLayout.tsx`, `FinanceLayout.tsx`, `AnalyticsPortalLayout.tsx`, and `DrivePortalLayout.tsx`) share the identical underlying real-time synchronization engine.
- Badge counts (`unreadNotificationCount` with `99+` cap) update live without full page reloads.
- Open dropdowns preserve their open state and adjust `scrollTop` via `useLayoutEffect` when new notifications prepend while scrolled down.
- Header status badges cleanly indicate `Offline` or `Reconnecting` states without blocking user interactions.

---

## 6. Notification Centre Page Updates

Upgraded [`NotificationsClient.tsx`](file:///Users/lalit-m4/arthovista/task-tracker/features/notifications/components/NotificationsClient.tsx):
- Subscribes to real-time deltas while tracking currently rendered IDs (`trackedIds`).
- Applies read/unread/archive state transitions in place using `applyDeltaToNotificationList` while keeping active status tabs (`ALL | UNREAD | READ | ARCHIVED`), category, severity, search query, and sort order intact.
- Only merges/queues notifications matching active filter criteria (`matchesNotificationFeedFilter`).
- **Scroll & Pagination Stability:** When viewing older paginated pages (`loadedPageCount > 1`), `oldest` sort, or scrolled down (`scrollY > 120`), newly arrived notifications buffer into `pendingNewItems` with an accessible `role="status" aria-live="polite"` `"Show latest"` banner instead of jumping the list or reordering loaded rows.

---

## 7. Cross-Tab Synchronization

Implemented inside `NotificationRealtimeEngine` and `notification-sync.utils.ts`:
- Uses same-origin `BroadcastChannel('arthovista_notifications_sync')` with a graceful `try/catch` / feature-check fallback for unsupported browsers.
- Emits minimal sanitized metadata payloads (`{ channel, tabId, operation, notificationIds, unreadCount, sentAt }`) validated strictly by `parseSanitizedBroadcastMessage`.
- Never transmits authentication tokens, workspace secrets, notification titles/bodies, or sensitive metadata, and never writes notification authorization or data to `localStorage`.
- Cross-tab broadcasts update local badges/lists immediately while triggering an authenticated background server delta verification so PostgreSQL remains the source of truth.

---

## 8. Security & Workspace Isolation

- `syncNotificationDeltaAction` authenticates strictly with `requireAuth()`, deriving `userId` and `workspaceId` exclusively server-side (never accepted from client payloads).
- `notificationDeltaSyncQuerySchema` bounds `limit` (`1..50`) and `trackedIds` (`<= 100`), and `syncNotificationDeltaService` rejects tampered/malformed cursors (`Invalid synchronization cursor.`, HTTP `400`).
- Per-user sliding-window rate throttling (`45` sync calls per `60s`, HTTP `429`) protects database concurrency against runaway client loops.
- `fetchNotificationDeltaRecords` scopes every SQL query by `{ workspaceId, userId }` and excludes `archivedAt != null` from the active feed.

---

## 9. Performance Improvements

- Avoids downloading full history on every poll (`sinceCursor` seek + `trackedIds` PK lookup + `GROUP BY` unread summary).
- Single shared timer & BroadcastChannel per tab prevents O(components) polling overhead when `Header`, `Sidebar`, and `NotificationsClient` mount simultaneously.
- React Compiler compliance (`useNotificationRealtimeSync` callback subscriptions instead of cascading `useEffect` `setState` calls).

---

## 10. Failure & Reconnection Handling

- Transient server errors or network drops increment `consecutiveFailures`, transition connection state to `reconnecting` (or `offline`), apply capped exponential backoff (`25s -> 50s -> 100s -> 120s`), and recover back to `idle` on first success.
- Manual `Refresh` / `Retry` buttons remain operational in both the Bell dropdown and `/dashboard/notifications` regardless of background sync errors.

---

## 11. Browser Verification Results

- **Status:** **Pending Manual / Controlled Staging Browser Run.**
- Automated headless Chromium/Playwright automation against the live environment was intentionally **not** executed in accordance with Phase 5 safety rules (*do not mutate real production business records just to perform tests*).
- All runtime state transitions, visibility gating, focus coalescing, offline/online handling, cross-tab `BroadcastChannel`, cursor security, and component invariants were verified via automated unit & integration suites below.

**Manual Verification Checklist for Staging QA:**
1. Sign in across Tab A (`/dashboard/tasks`) and Tab B (`/dashboard/notifications`).
2. Assign or update a task in Tab A; verify the notification arrives automatically in Tab B and updates the bell badge within one poll interval (~25s) or window focus.
3. Mark a notification read in Tab B; confirm Tab A's bell unread count and dropdown item synchronize immediately via `BroadcastChannel`.
4. Archive a notification in Tab A and verify it disappears from the active feed cleanly.
5. Navigate to `/hr`, `/finance`, `/analytics`, and `/admin/drive-management`; verify the notification bell updates identically across portals (desktop & mobile viewports).
6. Switch away from the browser tab (`document.visibilityState === 'hidden'`), wait 30s verifying zero `/dashboard` or action sync traffic in DevTools Network tab, then restore the tab and verify immediate catch-up sync.

---

## 12. Automated Test & Build Results (Observed)

| Verification Command / Suite | Result | Notes |
| :--- | :--- | :--- |
| `npx prisma validate` | **Passed** | Schema valid; zero unapproved schema changes. |
| `npx tsc --noEmit` | **Passed** | Exit `0`, zero TypeScript errors. |
| `npm run lint` | **Passed** | Exit `0`, zero ESLint errors/warnings (React Compiler clean). |
| Notification Suites (`phase1`–`phase5`) | **31 / 31 Passed** | Includes mocked engine tests for visibility/offline/backoff/BroadcastChannel + service/schema security & CRON pause checks. |
| Core, Tasks, Projects, HR, Auth, Team, Passwords, Lib | **116 / 116 Passed** | Full regression verification across core modules (`0` failed/skipped). |
| Finance, Drive, Business Analytics Suites | **144 / 144 Passed** | Full regression verification across standalone portal modules (`0` failed/skipped). |
| `npm run build` | **Passed** | Compiled in `3.1s`; TypeScript in `5.1s`; `96/96` static/server routes built cleanly (run unsandboxed for macOS Keychain access). |

---

## 13. Exact Files Created & Modified

### Created
- `features/notifications/utils/notification-sync.utils.ts`
- `features/notifications/lib/realtime-sync.ts`
- `features/notifications/hooks/useNotificationRealtimeSync.ts`
- `features/notifications/__tests__/phase5-notifications.test.ts`
- `docs/audits/global-notification-centre-phase-5-report.md`

### Modified
- `features/notifications/types/notification.types.ts`
- `features/notifications/schemas/notification.schemas.ts`
- `features/notifications/utils/index.ts`
- `features/notifications/repositories/notification.repository.ts`
- `features/notifications/services/notification-feed.service.ts`
- `features/notifications/actions/notification.actions.ts`
- `features/notifications/components/NotificationBellDropdown.tsx`
- `features/notifications/components/WorkspaceNotificationBell.tsx`
- `features/notifications/components/PortalNotificationBell.tsx`
- `features/notifications/components/NotificationsClient.tsx`
- `features/providers/components/WorkspaceProvider.tsx`

---

## 14. Remaining Limitations

- **Real-Time Transport Latency:** Polling cadence (`~25s` + jitter when visible) balances immediate cross-tab updates (`< 100ms` via `BroadcastChannel`) against Vercel serverless PostgreSQL connection load; true sub-second remote push from other users would require SSE backed by an approved pub/sub broker (e.g., Redis/Upstash), intentionally excluded per infrastructure guardrails.
- **Browser E2E Run:** Requires a clean staging/dev database fixture to test interactively across real browser tabs without altering production records.

---

## 15. Final Global Notification Centre Completion Status

| Phase | Scope | Status |
| :--- | :--- | :--- |
| **Phase 1** | Database Foundation, Preferences, Templates & Core Dispatcher | **Complete (Locally)** |
| **Phase 2** | Cursor Pagination Feed, Unread Summary & Lifecycle Mutations | **Complete (Locally)** |
| **Phase 3** | Multi-Portal Bells, Notification Centre & Preferences UI | **Complete (Locally)** |
| **Phase 4** | Cross-Module Event Triggers & Email/WhatsApp Delivery Layer | **Complete (Locally)** |
| **Phase 5** | Visibility-Aware Delta Polling, BroadcastChannel Cross-Tab & Live UI | **Complete (Locally; Live Staging Browser QA Pending)** |

**Cron & Safety Confirmations:**
- `/api/cron/finance-reminders` and `/api/cron/analytics-reports` remain strictly `PAUSED` (`503`).
- `vercel.json` contains zero cron schedules.
- No production deployment, production `db push`/migration, Sales CRM change, or Git commit/push occurred.
