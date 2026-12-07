import { cookies } from 'next/headers';
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/session';
import { VAULT_COOKIE_NAME } from '@/lib/vault';
import { ZK_VAULT_COOKIE_NAME } from '@/features/passwords/lib/session';

const EXPIRED_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 0,
};

export async function setAuthSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
  // Clear any prior user's vault cookies on session creation/switch
  cookieStore.set(VAULT_COOKIE_NAME, '', EXPIRED_COOKIE_OPTIONS);
  cookieStore.set(ZK_VAULT_COOKIE_NAME, '', EXPIRED_COOKIE_OPTIONS);
}

export async function clearAllAuthCookies(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, '', EXPIRED_COOKIE_OPTIONS);
  cookieStore.set(VAULT_COOKIE_NAME, '', EXPIRED_COOKIE_OPTIONS);
  cookieStore.set(ZK_VAULT_COOKIE_NAME, '', EXPIRED_COOKIE_OPTIONS);
}
