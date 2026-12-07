import { AuthError } from '@/lib/rbac';

export function isPrismaErrorCode(err: unknown, code: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === code
  );
}

/**
 * Unauthenticated auth endpoints must never return raw Prisma, SQL, or runtime
 * internals directly to callers. Only explicit `AuthError` instances pass through.
 */
export function getSafeAuthErrorMessage(
  err: unknown,
  fallback: string
): string {
  if (err instanceof AuthError) {
    return err.message;
  }
  return fallback;
}

/**
 * Strips any connection string credentials before surfacing database health hints
 * on the setup screen.
 */
export function sanitizeDbStatusError(err: unknown): string {
  if (err instanceof Error && err.message) {
    const redacted = err.message
      .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgres://[REDACTED]')
      .trim();
    if (redacted.length > 0 && redacted.length <= 220) {
      return redacted;
    }
  }
  return 'Database connection unavailable. Verify DATABASE_URL and PostgreSQL availability.';
}
