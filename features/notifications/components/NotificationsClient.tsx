'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 20;

function getSafeNotificationHref(rawLink: string): string {
  const trimmed = rawLink.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\r\n]/.test(trimmed)
  ) {
    return '/dashboard';
  }
  return trimmed;
}

export function NotificationsClient() {
  const router = useRouter();
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    openTaskDrawer,
  } = useWorkspace();

  const [page, setPage] = useState(1);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const totalPages = Math.max(1, Math.ceil(notifications.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedNotifications = useMemo(
    () => notifications.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [notifications, safePage]
  );

  return (
    <div className="mx-auto max-w-[960px] space-y-5">
      <PageHeader
        title="Notifications"
        subtitle="Task assignments, deadline reminders, and workspace updates."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {unreadCount} unread
          </span>
        }
        actions={
          unreadCount > 0 ? (
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <CheckCheck className="h-3.5 w-3.5 text-[#635BDB]" />
              Mark All Read
            </button>
          ) : undefined
        }
      />

      {notifications.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Notifications for newly assigned tasks and updates will appear here."
          icon={<Bell className="h-5 w-5" />}
        />
      ) : (
        <div className="space-y-3">
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {pagedNotifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  void markNotificationRead(n.id);
                  if (n.targetType === 'task' && n.targetId) {
                    openTaskDrawer(n.targetId);
                  } else {
                    router.push(getSafeNotificationHref(n.link));
                  }
                }}
                className={cn(
                  'flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50',
                  !n.read && 'bg-indigo-50/30'
                )}
              >
                <span
                  className={cn(
                    'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                    n.read ? 'bg-slate-200' : 'bg-[#635BDB]'
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {n.title}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {n.timestamp}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                </div>
              </button>
            ))}
          </div>
          {notifications.length > PAGE_SIZE && (
            <PaginationBar
              page={safePage}
              total={notifications.length}
              pageSize={PAGE_SIZE}
              itemLabel="notifications"
              onPageChange={setPage}
            />
          )}
        </div>
      )}
    </div>
  );
}

