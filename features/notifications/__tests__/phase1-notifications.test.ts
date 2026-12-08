import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NotificationDispatcherService } from '../services/notification-dispatcher.service';
import {
  dispatchNotificationActionSchema,
  listNotificationsQuerySchema,
  notificationTemplateUpsertSchema,
  upsertUserNotificationPreferenceSchema,
} from '../schemas';
import {
  renderNotificationTemplateString,
  resolveEffectiveChannelPreference,
  sanitizeNotificationLink,
  sanitizeNotificationMetadata,
} from '../utils';
import {
  dispatchSystemNotificationAction,
  getMyNotificationPreferencesAction,
  listNotificationsAction,
  listNotificationTemplatesAction,
  upsertMyNotificationPreferenceAction,
  upsertNotificationTemplateAction,
} from '../actions';
import type { NotificationCreateRowInput } from '../repositories';
import type {
  NotificationTemplateDTO,
  UserNotificationPreferenceDTO,
  WorkspaceNotificationPolicyFlags,
} from '../types';

const REPO_ROOT = process.cwd();

function makePreference(
  overrides: Partial<UserNotificationPreferenceDTO> = {}
): UserNotificationPreferenceDTO {
  return {
    id: 'pref-1',
    workspaceId: 'ws-alpha',
    userId: 'user-2',
    preferenceScope: 'GLOBAL',
    category: 'GENERAL',
    eventType: '*',
    enabled: true,
    inAppEnabled: true,
    emailEnabled: true,
    whatsAppEnabled: false,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    ...overrides,
  };
}

const DEFAULT_POLICY: WorkspaceNotificationPolicyFlags = {
  emailNotifications: true,
  deadlineReminders: true,
  commentMentions: true,
};

test('Notification creation, metadata sanitization, link sanitization, and actor exclusion work', async () => {
  const createdRows: NotificationCreateRowInput[] = [];

  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      actorId: 'actor-1',
      recipientIds: ['actor-1', 'user-2'],
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      severity: 'INFO',
      title: 'Task assigned: AV-101',
      message: 'Alice assigned "Audit logging" to you.',
      link: 'https://evil.example/phish',
      targetId: 'task-101',
      targetType: 'task',
      metadata: {
        taskId: 'task-101',
        token: 'secret-token-must-strip',
        nested: { apiKey: 'strip-me', safeField: 'kept' },
      },
      useRetry: false,
    },
    {
      findActiveUsers: async (_db, workspaceId, ids) => {
        assert.equal(workspaceId, 'ws-alpha');
        return ids;
      },
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
    }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(createdRows.length, 1);
  assert.equal(createdRows[0]?.userId, 'user-2');
  assert.equal(createdRows[0]?.workspaceId, 'ws-alpha');
  assert.equal(createdRows[0]?.actorId, 'actor-1');
  assert.equal(createdRows[0]?.category, 'TASKS');
  assert.equal(createdRows[0]?.eventType, 'TASK_ASSIGNED');
  assert.equal(createdRows[0]?.link, '/dashboard/notifications');

  const parsedMeta = JSON.parse(createdRows[0]!.metadataJson);
  assert.equal(parsedMeta.taskId, 'task-101');
  assert.equal('token' in parsedMeta, false);
  assert.equal('apiKey' in parsedMeta.nested, false);
  assert.equal(parsedMeta.nested.safeField, 'kept');
});

test('Workspace isolation excludes cross-workspace, inactive, and soft-deleted recipients', async () => {
  const createdRows: NotificationCreateRowInput[] = [];

  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      actorId: 'actor-1',
      recipientIds: ['user-ws-alpha', 'user-ws-beta', 'user-deleted'],
      category: 'PROJECTS',
      eventType: 'PROJECT_MEMBER_ADDED',
      title: 'Added to project PRJ-1',
      message: 'You were added.',
      link: '/dashboard/projects/p1',
      useRetry: false,
    },
    {
      findActiveUsers: async (_db, workspaceId) => {
        assert.equal(workspaceId, 'ws-alpha');
        return ['user-ws-alpha'];
      },
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
    }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(res.skippedInvalidRecipientCount, 2);
  assert.equal(createdRows.length, 1);
  assert.equal(createdRows[0]?.userId, 'user-ws-alpha');
});

test('User preference precedence (EVENT > CATEGORY > GLOBAL) and workspace policy gates are enforced', async () => {
  // Workspace policy blocks comment mentions & deadline reminders & emails
  assert.equal(
    resolveEffectiveChannelPreference({
      channel: 'IN_APP',
      category: 'TASKS',
      eventType: 'TASK_COMMENT_ADDED',
      workspacePolicy: { ...DEFAULT_POLICY, commentMentions: false },
      userPreferences: [],
    }).allowed,
    false
  );

  assert.equal(
    resolveEffectiveChannelPreference({
      channel: 'IN_APP',
      category: 'HR',
      eventType: 'HR_DOCUMENT_EXPIRY_REMINDER',
      workspacePolicy: { ...DEFAULT_POLICY, deadlineReminders: false },
      userPreferences: [],
    }).allowed,
    false
  );

  assert.equal(
    resolveEffectiveChannelPreference({
      channel: 'EMAIL',
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      workspacePolicy: { ...DEFAULT_POLICY, emailNotifications: false },
      userPreferences: [],
    }).allowed,
    false
  );

  // User precedence: GLOBAL enabled, CATEGORY(TASKS) disabled, EVENT(TASK_ASSIGNED) enabled
  const prefs: UserNotificationPreferenceDTO[] = [
    makePreference({
      preferenceScope: 'GLOBAL',
      category: 'GENERAL',
      eventType: '*',
      enabled: true,
    }),
    makePreference({
      preferenceScope: 'CATEGORY',
      category: 'TASKS',
      eventType: '*',
      enabled: false,
    }),
    makePreference({
      preferenceScope: 'EVENT',
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      enabled: true,
      inAppEnabled: true,
    }),
  ];

  assert.equal(
    resolveEffectiveChannelPreference({
      channel: 'IN_APP',
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      workspacePolicy: DEFAULT_POLICY,
      userPreferences: prefs,
    }).allowed,
    true
  );

  assert.equal(
    resolveEffectiveChannelPreference({
      channel: 'IN_APP',
      category: 'TASKS',
      eventType: 'TASK_REASSIGNED',
      workspacePolicy: DEFAULT_POLICY,
      userPreferences: prefs,
    }).allowed,
    false
  );

  // Dispatcher end-to-end filtering of opted-out recipients
  const deliveredUserIds: string[] = [];
  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      recipientIds: ['user-enabled', 'user-opted-out'],
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      title: 'Task assigned',
      message: 'Please review',
      useRetry: false,
    },
    {
      findActiveUsers: async () => ['user-enabled', 'user-opted-out'],
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [
        makePreference({
          userId: 'user-opted-out',
          preferenceScope: 'EVENT',
          category: 'TASKS',
          eventType: 'TASK_ASSIGNED',
          enabled: true,
          inAppEnabled: false,
        }),
      ],
      createBatch: async (_db, rows) => {
        deliveredUserIds.push(...rows.map((r) => r.userId));
        return rows.length;
      },
    }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(res.skippedPreferenceCount, 1);
  assert.deepEqual(deliveredUserIds, ['user-enabled']);
});

test('Template rendering safely substitutes allowlisted variables and prevents injection', async () => {
  const rendered = renderNotificationTemplateString(
    'Task {{taskCode}}: {{actorName}} assigned "{{taskTitle}}" {{missingVar}}',
    {
      taskCode: 'AV-204',
      actorName: 'Priya\n\r\t{{evilNested}}',
      taskTitle: 'Audit Core',
    }
  );
  assert.equal(
    rendered,
    'Task AV-204: Priya { {evilNested} } assigned "Audit Core"'
  );
  assert.equal(rendered.includes('{{evilNested}}'), false);

  const template: NotificationTemplateDTO = {
    id: 'tpl-1',
    workspaceId: 'ws-alpha',
    name: 'Task Assigned Template',
    key: 'tasks.assigned.default',
    category: 'TASKS',
    eventType: 'TASK_ASSIGNED',
    channel: 'IN_APP',
    subjectTemplate: 'Assigned {{taskCode}}',
    messageTemplate: '{{actorName}} assigned {{taskTitle}} to your queue.',
    defaultLink: '/dashboard/tasks',
    isActive: true,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
  };

  const createdRows: NotificationCreateRowInput[] = [];
  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      recipientIds: ['user-2'],
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      title: 'Fallback Title',
      message: 'Fallback Message',
      templateKey: 'tasks.assigned.default',
      templateVariables: {
        taskCode: 'AV-204',
        actorName: 'Priya',
        taskTitle: 'Security Audit',
      },
      useRetry: false,
    },
    {
      findActiveTemplate: async () => template,
      findActiveUsers: async () => ['user-2'],
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
    }
  );

  assert.equal(res.usedTemplateKey, 'tasks.assigned.default');
  assert.equal(createdRows[0]?.title, 'Assigned AV-204');
  assert.equal(
    createdRows[0]?.message,
    'Priya assigned Security Audit to your queue.'
  );
  assert.equal(createdRows[0]?.link, '/dashboard/tasks');

  assert.equal(sanitizeNotificationLink('//evil.com'), '/dashboard/notifications');
  assert.equal(sanitizeNotificationLink('/dashboard/tasks\\bad'), '/dashboard/notifications');
  assert.equal(
    sanitizeNotificationMetadata({ password: 'abc', action: 'ok' }),
    '{"action":"ok"}'
  );
});

test('Deduplication suppresses already-existing and intra-batch duplicate notifications', async () => {
  const createdRows: NotificationCreateRowInput[] = [];

  const res = await NotificationDispatcherService.dispatchBatch(
    {
      workspaceId: 'ws-alpha',
      deduplicate: 'UNREAD_OR_SAME_DAY',
      items: [
        {
          recipientId: 'u-1',
          category: 'HR',
          eventType: 'HR_TRAINING_REMINDER',
          title: 'Upcoming training deadline: Security 101',
          message: 'Due soon',
          link: '/dashboard/my-training',
          targetId: 'assign-1',
          targetType: 'TRAINING_ASSIGNMENT',
        },
        {
          recipientId: 'u-2',
          category: 'HR',
          eventType: 'HR_TRAINING_REMINDER',
          title: 'Upcoming training deadline: Security 101',
          message: 'Due soon',
          link: '/dashboard/my-training',
          targetId: 'assign-2',
          targetType: 'TRAINING_ASSIGNMENT',
        },
        // Intra-batch duplicate for u-2 / assign-2
        {
          recipientId: 'u-2',
          category: 'HR',
          eventType: 'HR_TRAINING_REMINDER',
          title: 'Upcoming training deadline: Security 101',
          message: 'Due soon',
          link: '/dashboard/my-training',
          targetId: 'assign-2',
          targetType: 'TRAINING_ASSIGNMENT',
        },
      ],
      useRetry: false,
    },
    {
      findActiveUsers: async () => ['u-1', 'u-2'],
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      findExistingDedup: async () => [
        {
          userId: 'u-1',
          targetId: 'assign-1',
          targetType: 'TRAINING_ASSIGNMENT',
          title: 'Upcoming training deadline: Security 101',
        },
      ],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
    }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(res.skippedDeduplicatedCount, 2);
  assert.equal(createdRows.length, 1);
  assert.equal(createdRows[0]?.userId, 'u-2');
});

test('Multi-recipient batching executes one createBatch write without N+1 queries', async () => {
  let userLookupCalls = 0;
  let prefLookupCalls = 0;
  let createBatchCalls = 0;
  let insertedCount = 0;

  const recipients = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'];
  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      actorId: 'u1',
      recipientIds: [...recipients, 'u2', 'u3'],
      category: 'PROJECTS',
      eventType: 'PROJECT_MEMBER_ADDED',
      title: 'Added to project PRJ-9',
      message: 'Welcome to PRJ-9',
      link: '/dashboard/projects/p9',
      useRetry: false,
    },
    {
      findActiveUsers: async (_db, _ws, ids) => {
        userLookupCalls += 1;
        return ids;
      },
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => {
        prefLookupCalls += 1;
        return [];
      },
      createBatch: async (_db, rows) => {
        createBatchCalls += 1;
        insertedCount = rows.length;
        return rows.length;
      },
    }
  );

  assert.equal(userLookupCalls, 1);
  assert.equal(prefLookupCalls, 1);
  assert.equal(createBatchCalls, 1);
  assert.equal(insertedCount, 7); // u1 excluded as actor, duplicates collapsed
  assert.equal(res.createdCount, 7);
});

test('Drive admin notification broadcast enforces workspace isolation and excludes soft-deleted users', async () => {
  let capturedAdminLookupWorkspace = '';
  const createdRows: NotificationCreateRowInput[] = [];

  const res = await NotificationDispatcherService.dispatchToWorkspaceAdmins(
    {
      workspaceId: 'ws-enterprise',
      actorId: 'emp-1',
      category: 'DRIVE',
      eventType: 'DRIVE_ACCESS_REQUEST_SUBMITTED',
      title: 'New Drive Access Request',
      message: 'Employee requested access.',
      link: '/admin/drive-management/requests',
      targetId: 'req-1',
      targetType: 'drive_access_request',
      deduplicate: 'UNREAD',
      findAdminIdsFn: async (wsId) => {
        capturedAdminLookupWorkspace = wsId;
        return ['admin-ws-enterprise'];
      },
      useRetry: false,
    },
    {
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      findExistingDedup: async () => [],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
    }
  );

  assert.equal(capturedAdminLookupWorkspace, 'ws-enterprise');
  assert.equal(res.createdCount, 1);
  assert.equal(createdRows[0]?.workspaceId, 'ws-enterprise');
  assert.equal(createdRows[0]?.userId, 'admin-ws-enterprise');

  const notifRepoSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/repositories/notification.repository.ts'),
    'utf8'
  );
  assert.ok(notifRepoSrc.includes('deletedAt: null'));
  assert.ok(notifRepoSrc.includes('role: { isAdmin: true }'));
  assert.ok(notifRepoSrc.includes("status: 'ACTIVE'"));

  const driveNotifSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/drive-management/lib/notifications.ts'),
    'utf8'
  );
  assert.ok(driveNotifSrc.includes('dispatchToWorkspaceAdmins'));
  assert.equal(driveNotifSrc.includes('prisma.notification'), false);
});

test('Existing mark-as-read compatibility and WorkspaceSettings create fallback persist cleanly', () => {
  const workspaceRepoSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/providers/repositories/workspace.repository.ts'),
    'utf8'
  );
  const createIdx = workspaceRepoSrc.indexOf('create: {');
  const endCreateIdx = workspaceRepoSrc.indexOf(
    'export async function markUserNotificationRead'
  );
  assert.ok(createIdx !== -1 && endCreateIdx > createIdx);
  const createBlock = workspaceRepoSrc.slice(createIdx, endCreateIdx);
  assert.ok(createBlock.includes('id: workspaceId'));
  assert.ok(createBlock.includes('emailNotifications'));
  assert.ok(createBlock.includes('deadlineReminders'));
  assert.ok(createBlock.includes('commentMentions'));
  assert.ok(createBlock.includes('defaultTaskView'));
  assert.ok(createBlock.includes('density'));
  assert.ok(workspaceRepoSrc.includes('readAt: new Date()'));

  const workspaceSvcSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/providers/services/workspace.service.ts'),
    'utf8'
  );
  assert.ok(workspaceSvcSrc.includes('markFeedNotificationReadService'));
  assert.ok(workspaceSvcSrc.includes('markAllFeedNotificationsReadService'));

  const feedSvcSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/services/notification-feed.service.ts'),
    'utf8'
  );
  assert.ok(feedSvcSrc.includes('user.workspaceId'));
  assert.ok(feedSvcSrc.includes('user.id'));
});

test('Authorization failures, Zod validation, and CRON paused restrictions hold', async () => {
  // Unauthenticated callers must fail gracefully with ok: false across all notification actions
  const listRes = await listNotificationsAction({});
  assert.equal(listRes.ok, false);

  const prefsRes = await getMyNotificationPreferencesAction();
  assert.equal(prefsRes.ok, false);

  const upsertPrefRes = await upsertMyNotificationPreferenceAction({
    preferenceScope: 'GLOBAL',
    category: 'GENERAL',
    eventType: '*',
    enabled: true,
    inAppEnabled: true,
    emailEnabled: true,
    whatsAppEnabled: false,
  });
  assert.equal(upsertPrefRes.ok, false);

  const templatesRes = await listNotificationTemplatesAction();
  assert.equal(templatesRes.ok, false);

  const upsertTplRes = await upsertNotificationTemplateAction({
    key: 'test.tpl',
    name: 'Test',
    category: 'SYSTEM',
    eventType: 'SYSTEM_ANNOUNCEMENT',
    channel: 'IN_APP',
    subjectTemplate: 'Hi',
    messageTemplate: 'Body',
    defaultLink: '/dashboard',
    isActive: true,
  });
  assert.equal(upsertTplRes.ok, false);

  const dispatchRes = await dispatchSystemNotificationAction({
    recipientIds: ['u-1'],
    category: 'SYSTEM',
    eventType: 'SYSTEM_ANNOUNCEMENT',
    severity: 'INFO',
    title: 'Hello',
    message: 'Test',
  });
  assert.equal(dispatchRes.ok, false);

  // Zod input boundaries
  assert.equal(
    upsertUserNotificationPreferenceSchema.safeParse({
      preferenceScope: 'GLOBAL',
      category: 'TASKS',
      eventType: '*',
    }).success,
    false
  );
  assert.equal(
    upsertUserNotificationPreferenceSchema.safeParse({
      preferenceScope: 'EVENT',
      category: 'TASKS',
      eventType: '*',
    }).success,
    false
  );
  assert.equal(
    upsertUserNotificationPreferenceSchema.safeParse({
      preferenceScope: 'EVENT',
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      enabled: false,
    }).success,
    true
  );
  assert.equal(
    listNotificationsQuerySchema.safeParse({ page: 0, pageSize: 500 }).success,
    false
  );
  assert.equal(
    notificationTemplateUpsertSchema.safeParse({
      key: 'bad key with spaces',
      name: 'Bad',
      category: 'SYSTEM',
      eventType: 'bad',
      subjectTemplate: 'Hi',
      messageTemplate: 'Body',
    }).success,
    false
  );
  assert.equal(
    dispatchNotificationActionSchema.safeParse({
      recipientIds: [],
      title: 'T',
      message: 'M',
    }).success,
    false
  );

  // Thin Server Actions never trust client-supplied userId/workspaceId/role
  const actionsSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/notifications/actions/notification.actions.ts'),
    'utf8'
  );
  assert.ok(actionsSrc.startsWith("'use server';"));
  assert.ok(actionsSrc.includes('requireAuth'));
  assert.ok(actionsSrc.includes('requireAdmin'));
  assert.ok(actionsSrc.includes("requirePermission('settings.manage')"));
  assert.equal(actionsSrc.includes('prisma.'), false);

  // Trigger refactor checks: zero direct prisma.notification creates outside features/notifications
  for (const rel of [
    'features/tasks/services/task.service.ts',
    'features/tasks/services/task-assignment.service.ts',
    'features/tasks/services/task-comments.service.ts',
    'features/tasks/services/task-notes.service.ts',
    'features/projects/services/project.service.ts',
    'features/hr/services/employee-document.service.ts',
    'features/hr/services/onboarding.service.ts',
    'features/business-analytics/services/scheduled-report-delivery.service.ts',
  ]) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.equal(src.includes('prisma.notification'), false, `${rel} should route via NotificationDispatcherService`);
    assert.equal(src.includes('db.notification'), false, `${rel} should route via NotificationDispatcherService`);
  }

  // Strict CRON pause checks
  const finCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/finance-reminders/route.ts'),
    'utf8'
  );
  const anaCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/analytics-reports/route.ts'),
    'utf8'
  );
  const vercelCfg = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8')
  );
  assert.ok(finCron.includes("status: 'PAUSED'"));
  assert.ok(anaCron.includes("status: 'PAUSED'"));
  assert.equal('crons' in vercelCfg, false);
});
