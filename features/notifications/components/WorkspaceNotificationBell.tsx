'use client';

import React, { useCallback, useState } from 'react';
import { useWorkspace } from '@/features/providers';
import { useNotificationRealtimeSync } from '../hooks/useNotificationRealtimeSync';
import {
  NotificationBellDropdown,
  type BellNotificationItem,
} from './NotificationBellDropdown';

export function WorkspaceNotificationBell({
  buttonClassName,
  enableTaskDrawer = true,
}: {
  buttonClassName?: string;
  enableTaskDrawer?: boolean;
}) {
  const {
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    openTaskDrawer,
  } = useWorkspace();

  const { snapshot, refreshNow } = useNotificationRealtimeSync({ enabled: true });
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = useCallback(async () => {
    setError(null);
    const delta = await refreshNow(true);
    if (!delta && snapshot.lastError) {
      setError(snapshot.lastError);
    }
  }, [refreshNow, snapshot.lastError]);

  const handleMarkRead = useCallback(
    async (id: string) => {
      await markNotificationRead(id);
    },
    [markNotificationRead]
  );

  const handleMarkAllRead = useCallback(async () => {
    await markAllNotificationsRead();
  }, [markAllNotificationsRead]);

  const displayNotifications: BellNotificationItem[] = notifications;

  return (
    <NotificationBellDropdown
      notifications={displayNotifications}
      unreadCount={unreadNotificationCount}
      loading={snapshot.connectionState === 'syncing'}
      error={error ?? snapshot.lastError}
      connectionState={snapshot.connectionState}
      onMarkRead={handleMarkRead}
      onMarkAllRead={handleMarkAllRead}
      onRefresh={handleRefresh}
      onOpenTask={enableTaskDrawer ? openTaskDrawer : undefined}
      buttonClassName={buttonClassName}
    />
  );
}
