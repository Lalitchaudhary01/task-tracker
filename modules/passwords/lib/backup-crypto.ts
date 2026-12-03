import { argon2id } from 'hash-wasm';
import type { DecryptedVaultPayload, EncryptedBackupEnvelope, RecoveryBundlePayload } from '../types';
import {
  base64ToBytes,
  bytesToBase64,
  generateRandomBytes,
  VAULT_KDF_DEFAULTS,
  zeroizeBytes,
} from './crypto';

const CROCKFORD_32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Generates a 160-bit Recovery Key formatted as AVREC-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX.
 */
export function generateRecoveryKey(): string {
  const raw = generateRandomBytes(20);
  let chars = '';
  let buffer = 0;
  let bitsLeft = 0;

  for (let i = 0; i < raw.length; i++) {
    buffer = (buffer << 8) | raw[i];
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      chars += CROCKFORD_32[(buffer >> bitsLeft) & 31];
    }
  }
  zeroizeBytes(raw);
  const groups = chars.match(/.{1,4}/g) ?? [];
  return `AVREC-${groups.join('-')}`;
}

export function parseRecoveryKey(input: string): Uint8Array {
  const cleaned = input.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (!cleaned.startsWith('AVREC')) {
    throw new Error('Recovery Key must start with AVREC.');
  }
  const body = cleaned.slice(5);
  if (body.length !== 32) {
    throw new Error('Invalid Recovery Key length.');
  }

  const out = new Uint8Array(20);
  let buffer = 0;
  let bitsLeft = 0;
  let byteIdx = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i].replace('O', '0').replace('I', '1').replace('L', '1');
    const val = CROCKFORD_32.indexOf(ch);
    if (val === -1) {
      throw new Error('Recovery Key contains invalid characters.');
    }
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      out[byteIdx++] = (buffer >> bitsLeft) & 0xff;
    }
  }
  return out;
}

export async function deriveRecoveryMaterials(params: {
  recoveryKey: string;
  saltB64: string;
  memoryKiB?: number;
  iterations?: number;
  parallelism?: number;
}): Promise<{ recoveryAesKey: CryptoKey; recoveryProof: string }> {
  const secretBytes = parseRecoveryKey(params.recoveryKey);
  const saltBytes = base64ToBytes(params.saltB64);

  let derived: Uint8Array | null = null;
  try {
    derived = await argon2id({
      password: secretBytes,
      salt: saltBytes,
      memorySize: params.memoryKiB ?? VAULT_KDF_DEFAULTS.memoryKiB,
      iterations: params.iterations ?? VAULT_KDF_DEFAULTS.iterations,
      parallelism: params.parallelism ?? VAULT_KDF_DEFAULTS.parallelism,
      hashLength: 32,
      outputType: 'binary',
    });

    const hkdfKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(derived),
      'HKDF',
      false,
      ['deriveBits', 'deriveKey']
    );

    const recoveryAesKey = await globalThis.crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltBytes),
        info: toArrayBuffer(textEncoder.encode('arthovista-recovery-aes-v1')),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    const proofBits = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltBytes),
        info: toArrayBuffer(textEncoder.encode('arthovista-recovery-proof-v1')),
      },
      hkdfKey,
      256
    );

    return {
      recoveryAesKey,
      recoveryProof: bytesToBase64(new Uint8Array(proofBits)),
    };
  } finally {
    zeroizeBytes(secretBytes);
    zeroizeBytes(derived);
  }
}

export async function encryptRecoveryBundle(
  bundle: RecoveryBundlePayload,
  recoveryAesKey: CryptoKey,
  userId: string
): Promise<{ encryptedBundle: string; bundleIv: string; bundleTag: string }> {
  const iv = generateRandomBytes(12);
  const plaintext = textEncoder.encode(JSON.stringify(bundle));
  try {
    const encrypted = new Uint8Array(
      await globalThis.crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: toArrayBuffer(
            textEncoder.encode(`arthovista-recovery-v1:${userId}`)
          ),
          tagLength: 128,
        },
        recoveryAesKey,
        toArrayBuffer(plaintext)
      )
    );
    return {
      encryptedBundle: bytesToBase64(encrypted.slice(0, encrypted.length - 16)),
      bundleIv: bytesToBase64(iv),
      bundleTag: bytesToBase64(encrypted.slice(encrypted.length - 16)),
    };
  } finally {
    zeroizeBytes(plaintext);
  }
}

export async function decryptRecoveryBundle(
  encrypted: { encryptedBundle: string; bundleIv: string; bundleTag: string },
  recoveryAesKey: CryptoKey,
  userId: string
): Promise<RecoveryBundlePayload> {
  const ct = base64ToBytes(encrypted.encryptedBundle);
  const tag = base64ToBytes(encrypted.bundleTag);
  const iv = base64ToBytes(encrypted.bundleIv);
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  let plaintext: Uint8Array | null = null;
  try {
    plaintext = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: toArrayBuffer(
            textEncoder.encode(`arthovista-recovery-v1:${userId}`)
          ),
          tagLength: 128,
        },
        recoveryAesKey,
        toArrayBuffer(combined)
      )
    );
    return JSON.parse(textDecoder.decode(plaintext)) as RecoveryBundlePayload;
  } finally {
    zeroizeBytes(plaintext);
  }
}

/**
 * Encrypts exported vault items using an independent passphrase-derived Argon2id + AES-256-GCM key.
 */
export async function createEncryptedBackup(
  items: DecryptedVaultPayload[],
  passphrase: string,
  kdfOverrides?: { memoryKiB?: number; iterations?: number; parallelism?: number }
): Promise<EncryptedBackupEnvelope> {
  if (passphrase.length < 8) {
    throw new Error('Backup passphrase must be at least 8 characters.');
  }
  const saltBytes = generateRandomBytes(16);
  const memoryKiB = kdfOverrides?.memoryKiB ?? VAULT_KDF_DEFAULTS.memoryKiB;
  const iterations = kdfOverrides?.iterations ?? VAULT_KDF_DEFAULTS.iterations;
  const parallelism = kdfOverrides?.parallelism ?? VAULT_KDF_DEFAULTS.parallelism;

  let keyBytes: Uint8Array | null = null;
  let plaintext: Uint8Array | null = null;

  try {
    keyBytes = await argon2id({
      password: passphrase,
      salt: saltBytes,
      memorySize: memoryKiB,
      iterations,
      parallelism,
      hashLength: 32,
      outputType: 'binary',
    });

    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(keyBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const iv = generateRandomBytes(12);
    plaintext = textEncoder.encode(JSON.stringify({ version: 1, items }));
    const encrypted = new Uint8Array(
      await globalThis.crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: toArrayBuffer(textEncoder.encode('arthovista-encrypted-backup-v1')),
          tagLength: 128,
        },
        key,
        toArrayBuffer(plaintext)
      )
    );

    return {
      format: 'arthovista-encrypted-backup-v1',
      exportedAt: new Date().toISOString(),
      kdf: {
        algorithm: 'argon2id',
        salt: bytesToBase64(saltBytes),
        memoryKiB,
        iterations,
        parallelism,
      },
      ciphertext: bytesToBase64(encrypted.slice(0, encrypted.length - 16)),
      iv: bytesToBase64(iv),
      tag: bytesToBase64(encrypted.slice(encrypted.length - 16)),
    };
  } finally {
    zeroizeBytes(keyBytes);
    zeroizeBytes(plaintext);
  }
}

export async function decryptEncryptedBackup(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<DecryptedVaultPayload[]> {
  if (envelope.format !== 'arthovista-encrypted-backup-v1') {
    throw new Error('Unsupported encrypted backup format.');
  }

  const saltBytes = base64ToBytes(envelope.kdf.salt);
  let keyBytes: Uint8Array | null = null;
  let plaintext: Uint8Array | null = null;

  try {
    keyBytes = await argon2id({
      password: passphrase,
      salt: saltBytes,
      memorySize: envelope.kdf.memoryKiB,
      iterations: envelope.kdf.iterations,
      parallelism: envelope.kdf.parallelism,
      hashLength: 32,
      outputType: 'binary',
    });

    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(keyBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const ct = base64ToBytes(envelope.ciphertext);
    const tag = base64ToBytes(envelope.tag);
    const iv = base64ToBytes(envelope.iv);
    const combined = new Uint8Array(ct.length + tag.length);
    combined.set(ct, 0);
    combined.set(tag, ct.length);

    plaintext = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: toArrayBuffer(textEncoder.encode('arthovista-encrypted-backup-v1')),
          tagLength: 128,
        },
        key,
        toArrayBuffer(combined)
      )
    );

    const parsed = JSON.parse(textDecoder.decode(plaintext)) as {
      items?: DecryptedVaultPayload[];
    };
    if (!Array.isArray(parsed.items)) {
      throw new Error('Invalid backup payload.');
    }
    return parsed.items;
  } finally {
    zeroizeBytes(keyBytes);
    zeroizeBytes(plaintext);
  }
}
