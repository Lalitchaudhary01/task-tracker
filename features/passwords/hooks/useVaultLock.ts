'use client';

import { useEffect, useRef } from 'react';

interface UseVaultLockOptions {
  unlocked: boolean;
  inactivityMinutes: number;
  lockOnTabHide: boolean;
  onAutoLock: () => void;
}

/**
 * Enforces inactivity auto-lock and optional tab-hide lock while vault keys reside in memory.
 */
export function useVaultLock({
  unlocked,
  inactivityMinutes,
  lockOnTabHide,
  onAutoLock,
}: UseVaultLockOptions) {
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    if (!unlocked) return;
    lastActivityRef.current = Date.now();

    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const ev of events) {
      window.addEventListener(ev, bump, { passive: true });
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && lockOnTabHide) {
        onAutoLock();
        return;
      }
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastActivityRef.current >= inactivityMinutes * 60 * 1000) {
          onAutoLock();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= inactivityMinutes * 60 * 1000) {
        onAutoLock();
      }
    }, 15_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bump);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [unlocked, inactivityMinutes, lockOnTabHide, onAutoLock]);
}
