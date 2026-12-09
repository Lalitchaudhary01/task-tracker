'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  getSharedNotificationRealtimeEngine,
  type NotificationRealtimeSnapshot,
} from '../lib/realtime-sync';
import type {
  NotificationBroadcastMessage,
  NotificationBroadcastOperation,
  NotificationDeltaSyncResult,
  NotificationRecordDTO,
} from '../types';

export function useNotificationRealtimeSync(options?: {
  initialItems?: NotificationRecordDTO[];
  initialUnreadCount?: number;
  trackedIds?: string[];
  enabled?: boolean;
  trackSnapshot?: boolean;
  onDelta?: (delta: NotificationDeltaSyncResult, syncedAt: string) => void;
  onBroadcast?: (broadcast: NotificationBroadcastMessage) => void;
}) {
  const engine = getSharedNotificationRealtimeEngine();
  const subscriberId = useId();
  const enabled = options?.enabled !== false;
  const trackSnapshot = options?.trackSnapshot !== false;

  const onDeltaRef = useRef(options?.onDelta);
  const onBroadcastRef = useRef(options?.onBroadcast);
  useEffect(() => {
    onDeltaRef.current = options?.onDelta;
    onBroadcastRef.current = options?.onBroadcast;
  }, [options?.onDelta, options?.onBroadcast]);

  const [snapshot, setSnapshot] = useState<NotificationRealtimeSnapshot>(() => {
    if (options?.initialItems || typeof options?.initialUnreadCount === 'number') {
      engine.seedInitialState({
        items: options.initialItems,
        unreadCount: options.initialUnreadCount,
      });
    }
    return engine.getSnapshot();
  });

  const lastHandledSyncAtRef = useRef<string | null>(snapshot.lastSyncedAt);
  const lastHandledBroadcastTsRef = useRef<number>(
    snapshot.lastBroadcast?.sentAt ?? 0
  );

  useEffect(() => {
    if (!enabled) return;
    return engine.subscribe((next) => {
      if (trackSnapshot) {
        setSnapshot(next);
      }
      if (
        next.lastDelta &&
        next.lastSyncedAt &&
        next.lastSyncedAt !== lastHandledSyncAtRef.current
      ) {
        lastHandledSyncAtRef.current = next.lastSyncedAt;
        onDeltaRef.current?.(next.lastDelta, next.lastSyncedAt);
      }
      if (
        next.lastBroadcast &&
        next.lastBroadcast.sentAt !== lastHandledBroadcastTsRef.current
      ) {
        lastHandledBroadcastTsRef.current = next.lastBroadcast.sentAt;
        onBroadcastRef.current?.(next.lastBroadcast);
      }
    });
  }, [engine, enabled, trackSnapshot]);

  const trackedIdsRef = useRef<string[]>(options?.trackedIds ?? []);
  const trackedIdsKey = (options?.trackedIds ?? []).join(',');
  useEffect(() => {
    trackedIdsRef.current = trackedIdsKey ? trackedIdsKey.split(',') : [];
    if (!enabled) return;
    engine.registerTrackedIds(subscriberId, trackedIdsRef.current);
    return () => {
      engine.registerTrackedIds(subscriberId, []);
    };
  }, [engine, enabled, subscriberId, trackedIdsKey]);

  const refreshNow = useCallback(
    (force = true) => engine.refreshNow({ force, broadcastDelta: true }),
    [engine]
  );

  const notifyLocalMutation = useCallback(
    (params: {
      operation: NotificationBroadcastOperation;
      notificationIds?: string[];
      unreadCount: number;
    }) => engine.applyLocalMutation(params),
    [engine]
  );

  return {
    snapshot,
    refreshNow,
    notifyLocalMutation,
  };
}
