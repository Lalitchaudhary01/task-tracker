export class GoogleDriveApiError extends Error {
  readonly status: number;
  readonly reason: string;
  readonly retryable: boolean;

  constructor(message: string, options: { status: number; reason?: string; retryable?: boolean }) {
    super(redactGoogleCredentials(message));
    this.name = 'GoogleDriveApiError';
    this.status = options.status;
    this.reason = options.reason ?? 'google_drive_api_error';
    this.retryable = options.retryable ?? isRetryableHttpStatus(options.status, options.reason);
  }
}

const RETRYABLE_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'backendError',
  'internalError',
]);

export function isRetryableHttpStatus(status: number, reason?: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (reason && RETRYABLE_REASONS.has(reason)) {
    return true;
  }
  return false;
}

/**
 * Strips access tokens, refresh tokens, client secrets, and PEM private keys
 * from error messages or diagnostic logs before storage or display.
 */
export function redactGoogleCredentials(text: string): string {
  if (!text) return '';
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/ya29\.[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_ACCESS_TOKEN]')
    .replace(/1\/\/[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_REFRESH_TOKEN]')
    .replace(
      /(client_secret|refresh_token|access_token|private_key)=([^&\s]+)/gi,
      '$1=[REDACTED]'
    )
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
}

export function parseGoogleApiErrorBody(
  status: number,
  rawBody: string
): GoogleDriveApiError {
  try {
    const parsed = JSON.parse(rawBody) as {
      error?:
        | string
        | {
            code?: number;
            message?: string;
            errors?: Array<{ reason?: string; message?: string }>;
          };
      error_description?: string;
    };

    if (typeof parsed.error === 'string') {
      return new GoogleDriveApiError(
        parsed.error_description || parsed.error || `Google OAuth error (${status})`,
        {
          status,
          reason: parsed.error,
          retryable: isRetryableHttpStatus(status, parsed.error),
        }
      );
    }

    const reason = parsed.error?.errors?.[0]?.reason ?? 'apiError';
    const message =
      parsed.error?.message ||
      parsed.error?.errors?.[0]?.message ||
      `Google Drive API request failed with HTTP ${status}.`;

    return new GoogleDriveApiError(message, {
      status,
      reason,
      retryable: isRetryableHttpStatus(status, reason),
    });
  } catch {
    return new GoogleDriveApiError(
      rawBody ? redactGoogleCredentials(rawBody.slice(0, 280)) : `Google API HTTP ${status}`,
      { status }
    );
  }
}
