import { after } from 'next/server';

/**
 * Runs non-blocking post-response persistence work (notifications, audit logs)
 * using Next.js `after()` when inside a request lifecycle (backed by `waitUntil`
 * on Vercel serverless), and falls back to awaiting inline outside request scope
 * (e.g. unit tests or CLI scripts) so logs are never dropped.
 */
export async function runAfterResponseSafely(
  label: string,
  task: () => Promise<void>
): Promise<void> {
  const safeRunner = async () => {
    try {
      await task();
    } catch (err) {
      console.error(`[after:${label}] Deferred task failed:`, err);
    }
  };

  try {
    after(safeRunner);
  } catch {
    await safeRunner();
  }
}
