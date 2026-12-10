import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface EncryptedMarketingToken {
  ciphertext: string;
  iv: string;
  tag: string;
}

export function resolveMarketingEncryptionKey(
  env: Record<string, string | undefined> = process.env
): Buffer | null {
  const raw =
    env.MARKETING_ENCRYPTION_KEY?.trim() ||
    env.GOOGLE_DRIVE_ENCRYPTION_KEY?.trim() ||
    env.TOTP_ENCRYPTION_KEY?.trim();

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
    // Fallback to SHA-256 derivation
  }

  return createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptMarketingOAuthToken(
  plaintext: string,
  workspaceId: string,
  platform: 'GOOGLE_ADS' | 'META_ADS',
  env: Record<string, string | undefined> = process.env
): EncryptedMarketingToken {
  const key = resolveMarketingEncryptionKey(env);
  if (!key) {
    throw new Error(
      'CONFIGURATION_REQUIRED: Configure MARKETING_ENCRYPTION_KEY (>= 24 chars or 64-hex) before storing OAuth credentials.'
    );
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`marketing:${platform}:${workspaceId}`, 'utf8'));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

export function decryptMarketingOAuthToken(
  bundle: EncryptedMarketingToken,
  workspaceId: string,
  platform: 'GOOGLE_ADS' | 'META_ADS',
  env: Record<string, string | undefined> = process.env
): string {
  const key = resolveMarketingEncryptionKey(env);
  if (!key) {
    throw new Error(
      'CONFIGURATION_REQUIRED: Missing server encryption key to decrypt OAuth token.'
    );
  }
  if (!bundle.ciphertext || !bundle.iv || !bundle.tag) {
    throw new Error('Encrypted marketing OAuth token bundle is incomplete.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(bundle.iv, 'base64')
  );
  decipher.setAAD(Buffer.from(`marketing:${platform}:${workspaceId}`, 'utf8'));
  decipher.setAuthTag(Buffer.from(bundle.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bundle.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function resolveStateSigningSecret(
  env: Record<string, string | undefined> = process.env
): string {
  const secret = env.AUTH_SECRET?.trim() || env.MARKETING_ENCRYPTION_KEY?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      'CONFIGURATION_REQUIRED: AUTH_SECRET must be configured to sign OAuth state tokens.'
    );
  }
  return secret;
}

export interface SignedOAuthStatePayload {
  workspaceId: string;
  userId: string;
  platform: 'GOOGLE_ADS' | 'META_ADS';
  nonce: string;
  issuedAt: number;
}

export function createSignedMarketingOAuthState(
  params: {
    workspaceId: string;
    userId: string;
    platform: 'GOOGLE_ADS' | 'META_ADS';
  },
  env: Record<string, string | undefined> = process.env
): string {
  const secret = resolveStateSigningSecret(env);
  const payload: SignedOAuthStatePayload = {
    workspaceId: params.workspaceId,
    userId: params.userId,
    platform: params.platform,
    nonce: randomBytes(12).toString('hex'),
    issuedAt: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedMarketingOAuthState(
  stateToken: string,
  expectedPlatform: 'GOOGLE_ADS' | 'META_ADS',
  env: Record<string, string | undefined> = process.env
): SignedOAuthStatePayload | null {
  try {
    const secret = resolveStateSigningSecret(env);
    const parts = stateToken.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedOAuthStatePayload;

    if (
      payload.platform !== expectedPlatform ||
      !payload.workspaceId ||
      !payload.userId ||
      typeof payload.issuedAt !== 'number'
    ) {
      return null;
    }

    // 15-minute expiration window
    if (Date.now() - payload.issuedAt > 15 * 60 * 1000) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
