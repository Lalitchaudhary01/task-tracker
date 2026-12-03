import {
  GoogleDriveApiError,
  parseGoogleApiErrorBody,
  redactGoogleCredentials,
} from './errors';

export type FetchLike = typeof fetch;

export interface GoogleDriveRequestOptions {
  token: string;
  url: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: BodyInit | null;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchImpl?: FetchLike;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 15_000);
  }
  return null;
}

export async function googleDriveFetchRaw(
  options: GoogleDriveRequestOptions
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 300;
  let lastError: GoogleDriveApiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetchImpl(options.url, {
        method: options.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${options.token}`,
          ...(options.headers ?? {}),
        },
        body: options.body ?? undefined,
        cache: 'no-store',
      });

      if (response.ok) {
        return response;
      }

      const rawText = await response.text().catch(() => '');
      const apiErr = parseGoogleApiErrorBody(response.status, rawText);
      lastError = apiErr;

      if (!apiErr.retryable || attempt === maxRetries) {
        throw apiErr;
      }

      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const jitter = Math.floor(Math.random() * 100);
      const backoffMs = retryAfterMs ?? baseDelayMs * 2 ** attempt + jitter;
      await sleep(backoffMs);
    } catch (err) {
      if (err instanceof GoogleDriveApiError) {
        if (!err.retryable || attempt === maxRetries) {
          throw err;
        }
        lastError = err;
      } else {
        const message = err instanceof Error ? err.message : 'Network error calling Google Drive API';
        lastError = new GoogleDriveApiError(redactGoogleCredentials(message), {
          status: 503,
          reason: 'networkError',
          retryable: true,
        });
        if (attempt === maxRetries) {
          throw lastError;
        }
      }

      const backoffMs = baseDelayMs * 2 ** attempt;
      await sleep(backoffMs);
    }
  }

  throw (
    lastError ??
    new GoogleDriveApiError('Google Drive API request exhausted retries.', {
      status: 503,
      retryable: true,
    })
  );
}

export async function googleDriveFetchJson<T>(
  options: GoogleDriveRequestOptions
): Promise<T> {
  const response = await googleDriveFetchRaw({
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return {} as T;
  }

  const text = await response.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}
