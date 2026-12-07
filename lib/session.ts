import { cookies } from 'next/headers';
import { cache } from 'react';

export const SESSION_COOKIE_NAME = 'arthovista_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MAX_SESSION_TOKEN_LENGTH = 2048;
const SESSION_ISSUER = 'arthovista';

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET environment variable must be configured.');
  }
  return 'local-dev-only-session-key';
}

export interface SessionPayload {
  userId: string;
  tokenVersion: number;
  exp: number;
  iat?: number;
  typ?: 'session';
  iss?: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded =
    str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const textEncoder = new TextEncoder();
let cachedKeySecret: string | null = null;
let cachedKeyPromise: Promise<CryptoKey> | null = null;

function importHmacKey(): Promise<CryptoKey> {
  const secret = getSecret();
  if (cachedKeyPromise && cachedKeySecret === secret) {
    return cachedKeyPromise;
  }
  cachedKeySecret = secret;
  cachedKeyPromise = crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  return cachedKeyPromise;
}

export async function createSessionToken(
  userId: string,
  tokenVersion = 1
): Promise<string> {
  const safeTokenVersion =
    Number.isInteger(tokenVersion) && tokenVersion >= 1 ? tokenVersion : 1;
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    userId,
    tokenVersion: safeTokenVersion,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    typ: 'session',
    iss: SESSION_ISSUER,
  };
  const encoded = toBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(encoded)
  );
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token || token.length > MAX_SESSION_TOKEN_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sigB64] = parts;
  if (!encoded || !sigB64) return null;

  try {
    const key = await importHmacKey();
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      textEncoder.encode(encoded)
    );
    if (!valid) return null;

    const payloadJson = new TextDecoder().decode(fromBase64Url(encoded));
    const parsed = JSON.parse(payloadJson) as SessionPayload;
    if (
      typeof parsed.userId !== 'string' ||
      parsed.userId.length === 0 ||
      parsed.userId.length > 128 ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      typeof parsed.tokenVersion !== 'number' ||
      !Number.isInteger(parsed.tokenVersion) ||
      parsed.tokenVersion < 1 ||
      (parsed.typ !== undefined && parsed.typ !== 'session') ||
      (parsed.iss !== undefined && parsed.iss !== SESSION_ISSUER)
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const getSessionFromCookies = cache(
  async (): Promise<SessionPayload | null> => {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  }
);

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
  maxAge: SESSION_TTL_SECONDS,
};
