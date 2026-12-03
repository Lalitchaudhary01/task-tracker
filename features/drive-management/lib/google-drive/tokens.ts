import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface EncryptedTokenBundle {
  ciphertext: string;
  iv: string;
  tag: string;
}

/**
 * Resolves a 32-byte AES-256-GCM encryption key from `GOOGLE_DRIVE_ENCRYPTION_KEY`.
 * Accepts 64-char hex, base64-encoded 32 bytes, or derives via SHA-256 from >= 24-char passphrase.
 */
export function resolveGoogleTokenEncryptionKey(
  env: Record<string, string | undefined> = process.env
): Buffer | null {
  const raw = env.GOOGLE_DRIVE_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 24) return null;

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  try {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32 && b64.toString('base64') === raw) {
      return b64;
    }
  } catch {
    // Fallback to SHA-256 key derivation below
  }

  return createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptGoogleToken(
  plaintext: string,
  workspaceId: string,
  env: Record<string, string | undefined> = process.env
): EncryptedTokenBundle {
  const key = resolveGoogleTokenEncryptionKey(env);
  if (!key) {
    throw new Error(
      'CONFIGURATION_REQUIRED: GOOGLE_DRIVE_ENCRYPTION_KEY (>= 24 chars or 64-hex) must be configured before encrypting OAuth credentials.'
    );
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`drive-google-token:${workspaceId}`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

export function decryptGoogleToken(
  bundle: EncryptedTokenBundle,
  workspaceId: string,
  env: Record<string, string | undefined> = process.env
): string {
  const key = resolveGoogleTokenEncryptionKey(env);
  if (!key) {
    throw new Error(
      'CONFIGURATION_REQUIRED: GOOGLE_DRIVE_ENCRYPTION_KEY is missing on the server.'
    );
  }
  if (!bundle.ciphertext || !bundle.iv || !bundle.tag) {
    throw new Error('Encrypted Google token payload is incomplete.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(bundle.iv, 'base64')
  );
  decipher.setAAD(Buffer.from(`drive-google-token:${workspaceId}`, 'utf8'));
  decipher.setAuthTag(Buffer.from(bundle.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bundle.ciphertext, 'base64')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

export function createOAuthStateToken(): { rawState: string; stateHash: string } {
  const rawState = randomBytes(32).toString('base64url');
  const stateHash = hashOAuthState(rawState);
  return { rawState, stateHash };
}

export function hashOAuthState(rawState: string): string {
  return createHash('sha256').update(rawState, 'utf8').digest('hex');
}

export function verifyOAuthStateToken(rawState: string, expectedHash: string): boolean {
  if (!rawState || !expectedHash) return false;
  const actualBuf = Buffer.from(hashOAuthState(rawState), 'utf8');
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}
