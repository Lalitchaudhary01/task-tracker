import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NotificationRealtimeEngine } from '../lib/realtime-sync';
import { notificationDeltaSyncQuerySchema } from '../schemas';
import { syncNotificationDeltaService } from '../services';
import type {
  NotificationDeltaSyncResult,
  NotificationRecordDTO,
} from '../types';
import {
  applyDeltaToNotificationList,
  buildSanitizedBroadcastMessage,
  computeExponentialBackoffMs,
  computePollDelayWithJitter,
  createEmptyCategoryUnreadMap,
  encodeNotificationCursor,
  parseSanitizedBroadcastMessage,
} from '../utils';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function makeRecord(
  overrides: Partial<NotificationRecordDTO>
): NotificationRecordDTO {
  return {
    id: 'notif-1',
    workspaceId: 'ws-alpha',
    userId: 'user-1',
    actorId: 'actor-1',
    category: 'TASKS',
    eventType: 'TASK_ASSIGNED',
    severity: 'INFO',
    title: 'Task Assigned',
    message: 'You have a new task',
    timestamp: '2026-12-08T10:00:00.000Z',
    read: false,
    readAt: null,
    archivedAt: null,
    link: '/dashboard/tasks',
    targetId: 'task-1',
    targetType: 'task',
    metadataJson: '{}',
    createdAt: '2026-12-08T10:00:00.000Z',
    ...overrides,
  };
}

function makeDeltaResult(
  overrides: Partial<NotificationDeltaSyncResult> = {}
): NotificationDeltaSyncResult {
  return {
    newItems: [],
    stateUpdates: [],
    latestCursor: null,
    unreadCount: 0,
    byCategory: createEmptyCategoryUnreadMap(),
    hasMoreNew: false,
    syncedAt: '2026-12-08T10:05:00.000Z',
    ...overrides,
  };
}

test('Polling starts when visible, pauses when hidden, resumes on visible/focus, and handles offline/online transitions', async () => {
  let visible = true;
  let online = true;
  let visCb: (() => void) | undefined;
  let focusCb: (() => void) | undefined;
  let onlineCb: ((state: boolean) => void) | undefined;
  let nowMs = 100_000;
  let fetchCount = 0;

  const scheduledTimers = new Map<number, { delay: number; fn: () => void }>();
  let nextTimerId = 1;

  const engine = new NotificationRealtimeEngine({
    basePollMs: 25_000,
    coalesceMs: 4_000,
    now: () => nowMs,
    random: () => 0.5,
    isDocumentVisible: () => visible,
    isNavigatorOnline: () => online,
    onVisibilityChange: (cb) => {
      visCb = cb;
      return () => {
        visCb = undefined;
      };
    },
    onWindowFocus: (cb) => {
      focusCb = cb;
      return () => {
        focusCb = undefined;
      };
    },
    onOnlineChange: (cb) => {
      onlineCb = cb;
      return () => {
        onlineCb = undefined;
      };
    },
    createBroadcastChannel: () => null,
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      scheduledTimers.set(id, { delay: ms, fn });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (handle) => {
      scheduledTimers.delete(handle as unknown as number);
    },
    fetchDelta: async () => {
      fetchCount += 1;
      return {
        ok: true,
        data: makeDeltaResult({ unreadCount: 2 }),
      };
    },
  });

  // Two subscribers share ONE poll loop
  const unsub1 = engine.subscribe(() => {});
  const unsub2 = engine.subscribe(() => {});
  assert.equal(scheduledTimers.size, 1);

  // Hide tab -> timer must cancel and state become paused
  visible = false;
  visCb?.();
  assert.equal(scheduledTimers.size, 0);
  assert.equal(engine.getSnapshot().connectionState, 'paused');

  // Show tab again -> triggers immediate refresh & reschedules timer
  visible = true;
  visCb?.();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 1);
  assert.equal(scheduledTimers.size, 1);

  // Coalesce guard: rapid window focus within 4s must NOT trigger duplicate fetch
  nowMs += 1_000;
  focusCb?.();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 1);

  // Focus after coalesce window refreshes cleanly
  nowMs += 5_000;
  focusCb?.();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 2);

  // Go offline -> pauses timers and skips sync requests
  online = false;
  onlineCb?.(false);
  assert.equal(scheduledTimers.size, 0);
  assert.equal(engine.getSnapshot().connectionState, 'offline');
  await engine.refreshNow({ force: true });
  assert.equal(fetchCount, 2);

  // Come back online -> refreshes automatically
  online = true;
  nowMs += 5_000;
  onlineCb?.(true);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 3);

  // Unsubscribing first keeps shared engine active; unsubscribing last stops everything
  unsub1();
  assert.equal(scheduledTimers.size, 1);
  unsub2();
  assert.equal(scheduledTimers.size, 0);
  assert.equal(visCb, undefined);
});

test('Overlapping poll requests are deduplicated and exponential backoff caps at 120s then resets', async () => {
  const slowGate: { resolve: (() => void) | null } = { resolve: null };
  let fetchCalls = 0;
  let shouldFail = false;
  const delays: number[] = [];

  const engine = new NotificationRealtimeEngine({
    basePollMs: 25_000,
    maxBackoffMs: 120_000,
    random: () => 0,
    isDocumentVisible: () => true,
    isNavigatorOnline: () => true,
    createBroadcastChannel: () => null,
    setTimer: (_fn, ms) => {
      delays.push(ms);
      return 1 as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => {},
    fetchDelta: async () => {
      fetchCalls += 1;
      if (shouldFail) {
        return { ok: false, error: 'Upstream 503' };
      }
      await new Promise<void>((resolve) => {
        slowGate.resolve = resolve;
      });
      return {
        ok: true,
        data: makeDeltaResult({ unreadCount: 1 }),
      };
    },
  });

  const unsub = engine.subscribe(() => {});

  // Overlap test: two concurrent non-forced refreshes trigger only 1 fetch
  const p1 = engine.refreshNow({ force: true });
  const p2 = engine.refreshNow({ force: false });
  assert.equal(fetchCalls, 1);
  slowGate.resolve?.();
  await Promise.all([p1, p2]);
  assert.equal(fetchCalls, 1);

  // Repeated failures trigger exponential backoff (50s -> 100s -> 120s cap)
  shouldFail = true;
  await engine.refreshNow({ force: true });
  assert.equal(engine.getSnapshot().consecutiveFailures, 1);
  assert.equal(engine.getSnapshot().connectionState, 'reconnecting');

  await engine.refreshNow({ force: true });
  assert.equal(engine.getSnapshot().consecutiveFailures, 2);

  await engine.refreshNow({ force: true });
  assert.equal(engine.getSnapshot().consecutiveFailures, 3);

  assert.equal(computeExponentialBackoffMs(1, 25_000, 120_000, () => 0), 50_000);
  assert.equal(computeExponentialBackoffMs(2, 25_000, 120_000, () => 0), 100_000);
  assert.equal(computeExponentialBackoffMs(3, 25_000, 120_000, () => 0), 120_000);
  assert.ok(delays.includes(50_000));
  assert.ok(delays.includes(100_000));
  assert.ok(delays.includes(120_000));

  const jitterLow = computePollDelayWithJitter(25_000, 3_000, () => 0);
  const jitterHigh = computePollDelayWithJitter(25_000, 3_000, () => 1);
  assert.equal(jitterLow, 22_000);
  assert.equal(jitterHigh, 28_000);

  // Success resets failure counter cleanly
  shouldFail = false;
  const okPromise = engine.refreshNow({ force: true });
  await new Promise((r) => setTimeout(r, 5));
  slowGate.resolve?.();
  await okPromise;
  assert.equal(engine.getSnapshot().consecutiveFailures, 0);
  assert.equal(engine.getSnapshot().connectionState, 'idle');

  unsub();
});

test('Delta merge prevents duplicates, updates read/archived state, respects filters, and buffers paginated new items', () => {
  const sameTs = '2026-12-08T10:00:00.000Z';
  const existing1 = makeRecord({ id: 'n-2', createdAt: sameTs, title: 'Task Beta' });
  const existing2 = makeRecord({ id: 'n-1', createdAt: '2026-12-08T09:59:00.000Z', title: 'Old Archive Me', read: true });
  const newSameTs = makeRecord({ id: 'n-3', createdAt: sameTs, category: 'FINANCE', severity: 'URGENT', title: 'Refund Alert' });
  const nonMatchingNew = makeRecord({ id: 'n-4', createdAt: '2026-12-08T10:01:00.000Z', category: 'HR', title: 'HR Doc Verified' });

  // 1. State transition + archive removal + matching filter preservation
  const filteredMerge = applyDeltaToNotificationList({
    currentItems: [existing1, existing2],
    newItems: [existing1, newSameTs, nonMatchingNew], // existing1 repeated -> must deduplicate
    stateUpdates: [
      { id: 'n-2', read: true, readAt: '2026-12-08T10:02:00.000Z', archivedAt: null },
      { id: 'n-1', read: true, readAt: '2026-12-08T09:59:30.000Z', archivedAt: '2026-12-08T10:02:00.000Z' },
    ],
    filters: {
      status: 'ALL',
      category: '',
      severity: '',
      sort: 'newest',
    },
    prependNewItems: true,
  });

  // n-1 was archived so removed from ALL; n-2 updated to read=true; n-3 + n-4 added without duplicate n-2
  assert.deepEqual(
    filteredMerge.items.map((i) => i.id),
    ['n-4', 'n-3', 'n-2']
  );
  assert.equal(filteredMerge.items.find((i) => i.id === 'n-2')?.read, true);

  // 2. Active category filter excludes non-matching new items and buffered paginated mode
  const bufferedPaginated = applyDeltaToNotificationList({
    currentItems: [existing1],
    newItems: [newSameTs, nonMatchingNew],
    stateUpdates: [],
    filters: {
      status: 'ALL',
      category: 'FINANCE',
      severity: '',
      sort: 'newest',
    },
    prependNewItems: false,
  });

  // Only existing items matching filter remain; existing1 is TASKS so excluded; nonMatchingNew (HR) excluded; only newSameTs (FINANCE) buffered
  assert.equal(bufferedPaginated.items.length, 0);
  assert.deepEqual(
    bufferedPaginated.deferredNewItems.map((i) => i.id),
    ['n-3']
  );
});

test('BroadcastChannel sync shares minimal sanitized envelopes across tabs and falls back when unsupported', async () => {
  const listeners = new Map<string, (ev: MessageEvent) => void>();
  const postedPayloads: unknown[] = [];

  const mockFactory = (tabKey: string) => () => {
    const channelObj = {
      onmessage: null as ((event: MessageEvent) => void) | null,
      postMessage(msg: unknown) {
        postedPayloads.push(msg);
        for (const [k, cb] of listeners.entries()) {
          if (k !== tabKey) {
            cb({ data: msg } as MessageEvent);
          }
        }
      },
      close() {
        listeners.delete(tabKey);
      },
    };
    listeners.set(tabKey, (ev) => channelObj.onmessage?.(ev));
    return channelObj;
  };

  let tabBFetchCount = 0;
  const tabA = new NotificationRealtimeEngine({
    isDocumentVisible: () => true,
    isNavigatorOnline: () => true,
    createBroadcastChannel: mockFactory('A'),
    setTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
    clearTimer: () => {},
    fetchDelta: async () => ({ ok: true, data: makeDeltaResult() }),
  });

  const tabB = new NotificationRealtimeEngine({
    isDocumentVisible: () => true,
    isNavigatorOnline: () => true,
    createBroadcastChannel: mockFactory('B'),
    setTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
    clearTimer: () => {},
    fetchDelta: async () => {
      tabBFetchCount += 1;
      return {
        ok: true,
        data: makeDeltaResult({
          unreadCount: 0,
          stateUpdates: [
            {
              id: 'n-secret-title',
              read: true,
              readAt: '2026-12-08T10:10:00.000Z',
              archivedAt: null,
            },
          ],
        }),
      };
    },
  });

  tabB.seedInitialState({
    items: [makeRecord({ id: 'n-secret-title', read: false, message: 'Confidential HR info' })],
    unreadCount: 1,
  });

  const unsubA = tabA.subscribe(() => {});
  const unsubB = tabB.subscribe(() => {});

  tabA.applyLocalMutation({
    operation: 'MARK_READ',
    notificationIds: ['n-secret-title'],
    unreadCount: 0,
  });

  assert.equal(postedPayloads.length, 1);
  const serializedPayload = JSON.stringify(postedPayloads[0]);
  assert.equal(serializedPayload.includes('Confidential'), false);
  assert.equal(serializedPayload.includes('token'), false);
  assert.equal(serializedPayload.includes('workspaceId'), false);

  await new Promise((r) => setTimeout(r, 15));
  assert.equal(tabB.getSnapshot().unreadCount, 0);
  assert.equal(tabB.getSnapshot().items[0]?.read, true);
  assert.equal(tabBFetchCount, 1);

  // Sanitization rejects malformed or hostile payloads
  assert.equal(parseSanitizedBroadcastMessage(null), null);
  assert.equal(parseSanitizedBroadcastMessage({ channel: 'other', operation: 'MARK_READ', unreadCount: 1, tabId: 'x' }), null);
  assert.equal(parseSanitizedBroadcastMessage({ channel: 'arthovista_notifications_sync', operation: 'DROP_ALL', unreadCount: 1, tabId: 'x' }), null);

  const sanitized = buildSanitizedBroadcastMessage({
    tabId: 'tab-1',
    operation: 'ARCHIVE',
    notificationIds: ['n-1'],
    unreadCount: -5,
  });
  assert.equal(sanitized.unreadCount, 0);

  // Unsupported BroadcastChannel falls back cleanly
  const fallbackEngine = new NotificationRealtimeEngine({
    createBroadcastChannel: () => {
      throw new Error('BroadcastChannel unsupported');
    },
    setTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
    clearTimer: () => {},
    fetchDelta: async () => ({ ok: true, data: makeDeltaResult() }),
  });
  const unsubFallback = fallbackEngine.subscribe(() => {});
  fallbackEngine.publishBroadcast({ operation: 'MARK_ALL_READ', unreadCount: 0 });
  unsubFallback();

  unsubA();
  unsubB();
});

test('Delta sync security rejects invalid cursors, enforces server context isolation, and leaves Email/WhatsApp untouched', async () => {
  const invalidParsed = notificationDeltaSyncQuerySchema.safeParse({
    limit: 500,
  });
  assert.equal(invalidParsed.success, false);

  await assert.rejects(
    () =>
      syncNotificationDeltaService(
        { id: 'u-1', workspaceId: 'ws-a' },
        { sinceCursor: 'not-valid-base64!', limit: 20 },
        { bypassRateLimit: true }
      ),
    (err: unknown) => err instanceof Error && err.message.includes('Invalid synchronization cursor')
  );

  let capturedWorkspace = '';
  let capturedUser = '';
  const validCursor = encodeNotificationCursor({
    createdAt: '2026-12-08T09:00:00.000Z',
    id: 'n-0',
  });

  const synced = await syncNotificationDeltaService(
    { id: 'user-scoped', workspaceId: 'ws-scoped' },
    { sinceCursor: validCursor, trackedIds: ['n-1'], limit: 15 },
    {
      bypassRateLimit: true,
      fetchDeltaFn: async (params) => {
        capturedWorkspace = params.workspaceId;
        capturedUser = params.userId;
        return makeDeltaResult({ unreadCount: 3 });
      },
    }
  );

  assert.equal(capturedWorkspace, 'ws-scoped');
  assert.equal(capturedUser, 'user-scoped');
  assert.equal(synced.unreadCount, 3);

  // Static invariant checks across actions, repository, cron pause, and all portals
  const actionsSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/actions/notification.actions.ts'),
    'utf8'
  );
  assert.ok(actionsSrc.includes('syncNotificationDeltaAction'));
  assert.ok(actionsSrc.includes('requireAuth'));

  const repoSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/repositories/notification.repository.ts'),
    'utf8'
  );
  assert.ok(repoSrc.includes('fetchNotificationDeltaRecords'));
  assert.ok(repoSrc.includes('workspaceId: params.workspaceId'));
  assert.ok(repoSrc.includes('userId: params.userId'));
  assert.equal(repoSrc.includes('sendWorkspaceNotificationEmail'), false);
  assert.equal(repoSrc.includes('sendWorkspaceNotificationWhatsApp'), false);

  const finCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/finance-reminders/route.ts'),
    'utf8'
  );
  const analyticsCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/analytics-reports/route.ts'),
    'utf8'
  );
  assert.ok(finCron.includes('PAUSED'));
  assert.ok(analyticsCron.includes('PAUSED'));

  const vercelJson = fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8');
  assert.equal(vercelJson.includes('crons'), false);
});
