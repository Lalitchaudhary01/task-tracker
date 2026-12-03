import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { cookies } from 'next/headers';

export const VAULT_COOKIE_NAME = 'arthovista_vault_unlock';
export const VAULT_UNLOCK_TTL_SECONDS = 60 * 15; // 15 minutes

function getVaultSecret(): string {
  const secret = process.env.VAULT_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET or VAULT_ENCRYPTION_KEY environment variable must be configured.');
  }
  return 'local-dev-only-session-key';
}

function deriveEncryptionKey(): Buffer {
  const secret = getVaultSecret();
  return Buffer.from(
    hkdfSync('sha256', secret, 'arthovista-vault-salt-v1', 'aes-256-gcm-key', 32)
  );
}

function deriveTokenKey(): Buffer {
  const secret = getVaultSecret();
  return Buffer.from(
    hkdfSync('sha256', secret, 'arthovista-vault-salt-v1', 'vault-unlock-hmac', 32)
  );
}

/**
 * Encrypts a plaintext credential using AES-256-GCM with a unique 96-bit IV.
 */
export function encryptVaultSecret(plaintext: string): {
  encryptedPassword: string;
  iv: string;
  authTag: string;
} {
  const key = deriveEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedPassword: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Decrypts an AES-256-GCM encrypted vault secret.
 */
export function decryptVaultSecret(payload: {
  encryptedPassword: string;
  iv: string;
  authTag: string;
}): string {
  const key = deriveEncryptionKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const encrypted = Buffer.from(payload.encryptedPassword, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

interface VaultUnlockPayload {
  userId: string;
  exp: number;
}

function signVaultPayload(encoded: string): string {
  return createHmac('sha256', deriveTokenKey()).update(encoded).digest('base64url');
}

export async function setVaultUnlockCookie(userId: string): Promise<number> {
  const exp = Math.floor(Date.now() / 1000) + VAULT_UNLOCK_TTL_SECONDS;
  const payload: VaultUnlockPayload = { userId, exp };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signVaultPayload(encoded);
  const cookieStore = await cookies();
  cookieStore.set(VAULT_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: VAULT_UNLOCK_TTL_SECONDS,
  });
  return exp;
}

export async function clearVaultUnlockCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(VAULT_COOKIE_NAME);
}

export async function getVaultUnlockExpiryForUser(userId: string): Promise<number | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(VAULT_COOKIE_NAME)?.value;
  if (!token || !token.includes('.')) return null;

  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  try {
    const expectedSig = signVaultPayload(encoded);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as VaultUnlockPayload;
    if (parsed.userId !== userId || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.exp;
  } catch {
    return null;
  }
}
