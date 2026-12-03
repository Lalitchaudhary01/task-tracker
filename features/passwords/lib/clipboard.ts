/**
 * Best-effort clipboard copy with 30-second verification-gated clearing.
 * Note: browsers and OS clipboard managers do not guarantee clearing succeeds.
 */
export async function copySecretWithAutoClear(
  secret: string,
  onTick?: (secondsRemaining: number) => void,
  onCleared?: (status: 'cleared' | 'skipped' | 'restricted') => void
): Promise<{ ok: boolean; cancelTimer: () => void }> {
  if (!secret || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return { ok: false, cancelTimer: () => {} };
  }

  await navigator.clipboard.writeText(secret);
  onTick?.(30);

  let cancelled = false;
  const timerId = window.setTimeout(async () => {
    if (cancelled) return;
    try {
      const current = await navigator.clipboard.readText?.().catch(() => null);
      if (current !== null && current !== secret) {
        onCleared?.('skipped');
        return;
      }
      await navigator.clipboard.writeText('');
      onCleared?.('cleared');
    } catch {
      onCleared?.('restricted');
    }
  }, 30_000);

  return {
    ok: true,
    cancelTimer: () => {
      cancelled = true;
      window.clearTimeout(timerId);
    },
  };
}
