import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { AuthError } from '@/lib/rbac';

const MAX_TIMESTAMP_DRIFT_MS = 60 * 1000;
const EXPECTED_SERVICE_KEY = 'CRM';

export function getHrmsIntegrationSecret(overrideSecret?: string): string {
  const secret = (overrideSecret ?? process.env.HRMS_INTEGRATION_SECRET ?? '').trim();
  if (!secret || secret.length < 16) {
    throw new AuthError(
      'HRMS_INTEGRATION_SECRET is not configured on the HRMS server.',
      503
    );
  }
  return secret;
}

export function buildHrmsCanonicalPayload(params: {
  timestampMs: string;
  method: string;
  pathname: string;
  bodyText: string;
}): string {
  const bodyHash = crypto
    .createHash('sha256')
    .update(params.bodyText || '', 'utf8')
    .digest('hex');

  return [
    params.timestampMs.trim(),
    params.method.trim().toUpperCase(),
    params.pathname.trim(),
    bodyHash,
  ].join('\n');
}

export function signHrmsServiceRequest(params: {
  method: string;
  pathname: string;
  bodyText?: string;
  timestampMs?: string;
  secret?: string;
}): {
  'x-hrms-service-key': string;
  'x-hrms-timestamp': string;
  'x-hrms-signature': string;
} {
  const secret = getHrmsIntegrationSecret(params.secret);
  const timestampMs = params.timestampMs ?? String(Date.now());
  const canonical = buildHrmsCanonicalPayload({
    timestampMs,
    method: params.method,
    pathname: params.pathname,
    bodyText: params.bodyText ?? '',
  });
  const signature = crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  return {
    'x-hrms-service-key': EXPECTED_SERVICE_KEY,
    'x-hrms-timestamp': timestampMs,
    'x-hrms-signature': signature,
  };
}

export function verifyHrmsSignatureHeaders(params: {
  serviceKey: string | null;
  timestampHeader: string | null;
  signatureHeader: string | null;
  method: string;
  pathname: string;
  bodyText: string;
  nowMs?: number;
  secret?: string;
}): void {
  const secret = getHrmsIntegrationSecret(params.secret);

  if (params.serviceKey !== EXPECTED_SERVICE_KEY) {
    throw new AuthError('Invalid HRMS service key.', 401);
  }

  const tsNum = Number(params.timestampHeader);
  if (!params.timestampHeader || !Number.isFinite(tsNum)) {
    throw new AuthError('Missing or invalid HRMS request timestamp.', 401);
  }

  const now = params.nowMs ?? Date.now();
  if (Math.abs(now - tsNum) > MAX_TIMESTAMP_DRIFT_MS) {
    throw new AuthError('HRMS integration request timestamp expired.', 401);
  }

  const providedSig = (params.signatureHeader ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedSig)) {
    throw new AuthError('Invalid HRMS signature format.', 401);
  }

  const canonical = buildHrmsCanonicalPayload({
    timestampMs: params.timestampHeader,
    method: params.method,
    pathname: params.pathname,
    bodyText: params.bodyText,
  });

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSig, 'hex');
  const providedBuf = Buffer.from(providedSig, 'hex');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw new AuthError('HRMS integration signature mismatch.', 401);
  }
}

export async function verifyHrmsIntegrationRequest<T = Record<string, unknown>>(
  request: Request
): Promise<{
  pathname: string;
  searchParams: URLSearchParams;
  bodyText: string;
  json: T;
}> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const bodyText =
    request.method === 'GET' || request.method === 'HEAD'
      ? ''
      : await request.text();

  verifyHrmsSignatureHeaders({
    serviceKey: request.headers.get('x-hrms-service-key'),
    timestampHeader: request.headers.get('x-hrms-timestamp'),
    signatureHeader: request.headers.get('x-hrms-signature'),
    method: request.method,
    pathname,
    bodyText,
  });

  let parsed = {} as T;
  if (bodyText.trim().length > 0) {
    try {
      parsed = JSON.parse(bodyText) as T;
    } catch {
      throw new AuthError('Invalid JSON payload in HRMS integration request.', 400);
    }
  }

  return {
    pathname,
    searchParams: url.searchParams,
    bodyText,
    json: parsed,
  };
}

export function integrationJsonError(err: unknown, fallbackMessage: string) {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { ok: false, error: err.message },
      { status: err.status }
    );
  }
  const message =
    err instanceof Error && err.message ? err.message : fallbackMessage;
  return NextResponse.json({ ok: false, error: message }, { status: 500 });
}
