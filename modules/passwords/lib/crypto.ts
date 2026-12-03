import { argon2id } from 'hash-wasm';
import type {
  DecryptedVaultPayload,
  EncryptedVaultItemInput,
  VaultItemDTO,
  VaultKeyEnvelopeDTO,
} from '../types';

export const VAULT_KDF_DEFAULTS = {
  algorithm: 'argon2id' as const,
  memoryKiB: 65536, // 64 MiB
  iterations: 3,
  parallelism: 1,
  keyVersion: 1,
};

// Crockford-style unambiguous Base32 alphabet (32 characters, no 0/O/1/I/L)
const SECRET_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ_';
// Wait: use standard unambiguous 32-char Crockford set without underscore!
const CROCKFORD_32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
void SECRET_ALPHABET;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function zeroizeBytes(bytes: Uint8Array | null | undefined): void {
  if (bytes) {
    bytes.fill(0);
  }
}

export function generateRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Generates a 160-bit (20-byte) Secret Key formatted as AV1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX.
 */
export function generateSecretKey(): string {
  const raw = generateRandomBytes(20);
  let chars = '';
  let buffer = 0;
  let bitsLeft = 0;

  for (let i = 0; i < raw.length; i++) {
    buffer = (buffer << 8) | raw[i];
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      const idx = (buffer >> bitsLeft) & 31;
      chars += CROCKFORD_32[idx];
    }
  }
  zeroizeBytes(raw);

  // 20 bytes = 160 bits = exactly 32 base32 chars -> 8 groups of 4
  const groups = chars.match(/.{1,4}/g) ?? [];
  return `AV1-${groups.join('-')}`;
}

/**
 * Normalizes and decodes a formatted Secret Key (`AV1-...`) back into raw 20-byte entropy.
 */
export function parseSecretKey(input: string): Uint8Array {
  const cleaned = input.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (!cleaned.startsWith('AV1')) {
    throw new Error('Secret Key must start with AV1.');
  }
  const body = cleaned.slice(3);
  if (body.length !== 32) {
    throw new Error('Invalid Secret Key length.');
  }

  const out = new Uint8Array(20);
  let buffer = 0;
  let bitsLeft = 0;
  let byteIdx = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
      .replace('O', '0')
      .replace('I', '1')
      .replace('L', '1');
    const val = CROCKFORD_32.indexOf(ch);
    if (val === -1) {
      throw new Error('Secret Key contains invalid characters.');
    }
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      out[byteIdx++] = (buffer >> bitsLeft) & 0xff;
    }
  }

  if (byteIdx !== 20) {
    throw new Error('Failed to decode Secret Key.');
  }
  return out;
}

export interface DerivedUnlockMaterials {
  aukKey: CryptoKey;
  authProof: string;
}

/**
 * Two-Secret Key Derivation (2SKD):
 * 1) Argon2id(masterPassword, salt, secret = secretKeyBytes) -> 32-byte masterKeyBytes
 * 2) HKDF-SHA256 splits masterKeyBytes into domain-separated:
 *    - Account Unlock Key (AUK, AES-256-GCM) for wrapping/unwrapping Vault Keys
 *    - Server Unlock Proof (authProof) so server can rate-limit & verify without learning AUK
 */
export async function deriveUnlockMaterials(params: {
  masterPassword: string;
  secretKey: string;
  saltB64: string;
  memoryKiB?: number;
  iterations?: number;
  parallelism?: number;
}): Promise<DerivedUnlockMaterials> {
  if (!params.masterPassword) {
    throw new Error('Master Password is required.');
  }
  const secretBytes = parseSecretKey(params.secretKey);
  const saltBytes = base64ToBytes(params.saltB64);

  let masterKeyBytes: Uint8Array | null = null;
  try {
    masterKeyBytes = await argon2id({
      password: params.masterPassword,
      salt: saltBytes,
      secret: secretBytes,
      memorySize: params.memoryKiB ?? VAULT_KDF_DEFAULTS.memoryKiB,
      iterations: params.iterations ?? VAULT_KDF_DEFAULTS.iterations,
      parallelism: params.parallelism ?? VAULT_KDF_DEFAULTS.parallelism,
      hashLength: 32,
      outputType: 'binary',
    });

    const hkdfKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(masterKeyBytes),
      'HKDF',
      false,
      ['deriveBits', 'deriveKey']
    );

    const aukKey = await globalThis.crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltBytes),
        info: toArrayBuffer(textEncoder.encode('arthovista-vault-auk-v1')),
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
        info: toArrayBuffer(textEncoder.encode('arthovista-vault-auth-proof-v1')),
      },
      hkdfKey,
      256
    );

    const authProof = bytesToBase64(new Uint8Array(proofBits));
    return { aukKey, authProof };
  } finally {
    zeroizeBytes(secretBytes);
    zeroizeBytes(masterKeyBytes);
  }
}

async function aesGcmEncryptRaw(
  key: CryptoKey,
  plaintext: Uint8Array,
  aadText: string
): Promise<{ ciphertext: string; iv: string; tag: string }> {
  const iv = generateRandomBytes(12);
  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(textEncoder.encode(aadText)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(plaintext)
  );
  const combined = new Uint8Array(encryptedBuf);
  const ct = combined.slice(0, combined.length - 16);
  const tag = combined.slice(combined.length - 16);

  return {
    ciphertext: bytesToBase64(ct),
    iv: bytesToBase64(iv),
    tag: bytesToBase64(tag),
  };
}

async function aesGcmDecryptRaw(
  key: CryptoKey,
  ciphertextB64: string,
  ivB64: string,
  tagB64: string,
  aadText: string
): Promise<Uint8Array> {
  const ct = base64ToBytes(ciphertextB64);
  const tag = base64ToBytes(tagB64);
  const iv = base64ToBytes(ivB64);
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  const decryptedBuf = await globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(textEncoder.encode(aadText)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(combined)
  );
  return new Uint8Array(decryptedBuf);
}

export async function generateVaultKey(): Promise<CryptoKey> {
  return globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export function getVaultEnvelopeAad(wrappingAlg: string, userId: string): string {
  if (wrappingAlg === 'A256GCM-V2') {
    return `arthovista-vault-v2:${userId}`;
  }
  return 'arthovista-personal-vault-v1';
}

export async function wrapVaultKey(
  vaultKey: CryptoKey,
  aukKey: CryptoKey,
  aadText = 'arthovista-personal-vault-v1'
): Promise<{ wrappedKey: string; keyIv: string; keyTag: string }> {
  const rawBuf = await globalThis.crypto.subtle.exportKey('raw', vaultKey);
  const rawBytes = new Uint8Array(rawBuf);
  try {
    const res = await aesGcmEncryptRaw(aukKey, rawBytes, aadText);
    return {
      wrappedKey: res.ciphertext,
      keyIv: res.iv,
      keyTag: res.tag,
    };
  } finally {
    zeroizeBytes(rawBytes);
  }
}

export async function unwrapVaultKey(
  envelope: Pick<VaultKeyEnvelopeDTO, 'wrappedKey' | 'keyIv' | 'keyTag'>,
  aukKey: CryptoKey,
  aadText = 'arthovista-personal-vault-v1',
  extractable = false
): Promise<CryptoKey> {
  const rawBytes = await aesGcmDecryptRaw(
    aukKey,
    envelope.wrappedKey,
    envelope.keyIv,
    envelope.keyTag,
    aadText
  );
  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawBytes),
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroizeBytes(rawBytes);
  }
}

export function buildVaultItemAad(vaultId: string): string {
  return `v1:${vaultId}`;
}

/**
 * Envelope encryption for VaultItem:
 * 1) Generates a unique 256-bit Item Key (DEK).
 * 2) Encrypts the complete serialized item JSON payload (including title, username, URL, notes, secrets) using DEK.
 * 3) Wraps DEK using the Vault Key (PVK) with AAD bound to `vaultId`.
 */
export async function encryptVaultItemPayload(
  payload: DecryptedVaultPayload,
  vaultKey: CryptoKey,
  vaultId: string,
  options?: { favorite?: boolean; keyVersion?: number; legacySourceId?: string }
): Promise<EncryptedVaultItemInput> {
  const aad = buildVaultItemAad(vaultId);
  const itemKey = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));
  const rawItemKey = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', itemKey));

  try {
    const encryptedPayloadRes = await aesGcmEncryptRaw(itemKey, plaintextBytes, aad);
    const wrappedKeyRes = await aesGcmEncryptRaw(vaultKey, rawItemKey, aad);

    return {
      vaultId,
      itemType: payload.type,
      favorite: Boolean(options?.favorite),
      encryptedPayload: encryptedPayloadRes.ciphertext,
      payloadIv: encryptedPayloadRes.iv,
      payloadTag: encryptedPayloadRes.tag,
      wrappedItemKey: wrappedKeyRes.ciphertext,
      keyIv: wrappedKeyRes.iv,
      keyTag: wrappedKeyRes.tag,
      aad,
      keyVersion: options?.keyVersion ?? 1,
      ...(options?.legacySourceId ? { legacySourceId: options.legacySourceId } : {}),
    };
  } finally {
    zeroizeBytes(plaintextBytes);
    zeroizeBytes(rawItemKey);
  }
}

/**
 * Unwraps the item's DEK using `vaultKey` and decrypts + validates the item JSON payload.
 */
export async function decryptVaultItemEnvelope(
  item: Pick<
    VaultItemDTO,
    | 'vaultId'
    | 'encryptedPayload'
    | 'payloadIv'
    | 'payloadTag'
    | 'wrappedItemKey'
    | 'keyIv'
    | 'keyTag'
    | 'aad'
  >,
  vaultKey: CryptoKey
): Promise<DecryptedVaultPayload> {
  const expectedAad = buildVaultItemAad(item.vaultId);
  if (item.aad !== expectedAad) {
    throw new Error('Item AAD mismatch.');
  }

  const rawItemKey = await aesGcmDecryptRaw(
    vaultKey,
    item.wrappedItemKey,
    item.keyIv,
    item.keyTag,
    expectedAad
  );

  let plaintextBytes: Uint8Array | null = null;
  try {
    const itemKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawItemKey),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    plaintextBytes = await aesGcmDecryptRaw(
      itemKey,
      item.encryptedPayload,
      item.payloadIv,
      item.payloadTag,
      expectedAad
    );
    const decoded = textDecoder.decode(plaintextBytes);
    return JSON.parse(decoded) as DecryptedVaultPayload;
  } finally {
    zeroizeBytes(rawItemKey);
    zeroizeBytes(plaintextBytes);
  }
}

/**
 * Generates a cryptographically random password using `crypto.getRandomValues` (zero Math.random).
 */
export function generateStrongVaultPassword(length = 20): string {
  const clamped = Math.min(128, Math.max(8, length));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+?';
  const all = upper + lower + digits + symbols;

  const pick = (pool: string): string => {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };

  const chars: string[] = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = chars.length; i < clamped; i++) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// ---------------------------------------------------------------------------
// Phase 4: RSA-OAEP-256 Key Wrapping & Zero-Knowledge External Sharing
// ---------------------------------------------------------------------------

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlToBytes(str: string): Uint8Array {
  const padded =
    str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return base64ToBytes(padded);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    toArrayBuffer(textEncoder.encode(value))
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateAndWrapUserKeyPair(
  aukKey: CryptoKey,
  userId: string
): Promise<{
  publicKey: string;
  privateKeyCryptoKey: CryptoKey;
  encryptedPrivateKey: string;
  privateKeyIv: string;
  privateKeyTag: string;
}> {
  const pair = await globalThis.crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  );

  const spki = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('spki', pair.publicKey)
  );
  const pkcs8 = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey)
  );

  try {
    const encrypted = await aesGcmEncryptRaw(
      aukKey,
      pkcs8,
      `arthovista-rsa-priv-v1:${userId}`
    );
    const nonExtractablePrivate = await globalThis.crypto.subtle.importKey(
      'pkcs8',
      toArrayBuffer(pkcs8),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['decrypt']
    );
    return {
      publicKey: bytesToBase64(spki),
      privateKeyCryptoKey: nonExtractablePrivate,
      encryptedPrivateKey: encrypted.ciphertext,
      privateKeyIv: encrypted.iv,
      privateKeyTag: encrypted.tag,
    };
  } finally {
    zeroizeBytes(pkcs8);
  }
}

export async function unwrapUserPrivateKey(
  payload: {
    encryptedPrivateKey: string;
    privateKeyIv: string;
    privateKeyTag: string;
  },
  aukKey: CryptoKey,
  userId: string
): Promise<CryptoKey> {
  const pkcs8 = await aesGcmDecryptRaw(
    aukKey,
    payload.encryptedPrivateKey,
    payload.privateKeyIv,
    payload.privateKeyTag,
    `arthovista-rsa-priv-v1:${userId}`
  );
  try {
    return await globalThis.crypto.subtle.importKey(
      'pkcs8',
      toArrayBuffer(pkcs8),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['decrypt']
    );
  } finally {
    zeroizeBytes(pkcs8);
  }
}

export async function wrapAesKeyWithPublicKey(
  aesKey: CryptoKey,
  recipientPublicKeyB64: string
): Promise<string> {
  const spkiBytes = base64ToBytes(recipientPublicKeyB64);
  const pubKey = await globalThis.crypto.subtle.importKey(
    'spki',
    toArrayBuffer(spkiBytes),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );

  const rawAes = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('raw', aesKey)
  );
  try {
    const wrapped = await globalThis.crypto.subtle.encrypt(
      { name: 'RSA-OAEP' },
      pubKey,
      toArrayBuffer(rawAes)
    );
    return bytesToBase64(new Uint8Array(wrapped));
  } finally {
    zeroizeBytes(rawAes);
  }
}

export async function unwrapAesKeyWithPrivateKey(
  wrappedKeyB64: string,
  privateKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  const wrappedBytes = base64ToBytes(wrappedKeyB64);
  const rawBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    toArrayBuffer(wrappedBytes)
  );
  const rawBytes = new Uint8Array(rawBuf);
  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawBytes),
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroizeBytes(rawBytes);
  }
}

export async function wrapItemKeyForRecipients(
  item: Pick<VaultItemDTO, 'vaultId' | 'wrappedItemKey' | 'keyIv' | 'keyTag'>,
  vaultKey: CryptoKey,
  recipients: Array<{ userId: string; publicKey: string }>
): Promise<Array<{ userId: string; wrappedKey: string }>> {
  const aad = buildVaultItemAad(item.vaultId);
  const rawItemKey = await aesGcmDecryptRaw(
    vaultKey,
    item.wrappedItemKey,
    item.keyIv,
    item.keyTag,
    aad
  );
  try {
    const itemKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawItemKey),
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const out: Array<{ userId: string; wrappedKey: string }> = [];
    for (const r of recipients) {
      const wrappedKey = await wrapAesKeyWithPublicKey(itemKey, r.publicKey);
      out.push({ userId: r.userId, wrappedKey });
    }
    return out;
  } finally {
    zeroizeBytes(rawItemKey);
  }
}

export async function decryptInternallySharedItem(
  item: Pick<VaultItemDTO, 'vaultId' | 'encryptedPayload' | 'payloadIv' | 'payloadTag' | 'aad'>,
  wrappedItemKeyB64: string,
  privateKey: CryptoKey
): Promise<DecryptedVaultPayload> {
  const expectedAad = buildVaultItemAad(item.vaultId);
  if (item.aad !== expectedAad) {
    throw new Error('Shared item AAD mismatch.');
  }
  const itemKey = await unwrapAesKeyWithPrivateKey(wrappedItemKeyB64, privateKey, false);
  const plaintext = await aesGcmDecryptRaw(
    itemKey,
    item.encryptedPayload,
    item.payloadIv,
    item.payloadTag,
    expectedAad
  );
  try {
    return JSON.parse(textDecoder.decode(plaintext)) as DecryptedVaultPayload;
  } finally {
    zeroizeBytes(plaintext);
  }
}

export async function reencryptInternallySharedItem(
  payload: DecryptedVaultPayload,
  item: Pick<VaultItemDTO, 'vaultId' | 'aad'>,
  wrappedItemKeyB64: string,
  privateKey: CryptoKey
): Promise<{ encryptedPayload: string; payloadIv: string; payloadTag: string }> {
  const expectedAad = buildVaultItemAad(item.vaultId);
  if (item.aad !== expectedAad) {
    throw new Error('Shared item AAD mismatch.');
  }
  const itemKey = await unwrapAesKeyWithPrivateKey(wrappedItemKeyB64, privateKey, false);
  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));
  try {
    const enc = await aesGcmEncryptRaw(itemKey, plaintextBytes, expectedAad);
    return {
      encryptedPayload: enc.ciphertext,
      payloadIv: enc.iv,
      payloadTag: enc.tag,
    };
  } finally {
    zeroizeBytes(plaintextBytes);
  }
}

export async function createExternalShareSnapshot(
  payload: DecryptedVaultPayload
): Promise<{
  shareToken: string;
  shareTokenHash: string;
  shareSecretB64Url: string;
  encryptedSnapshot: string;
  snapshotIv: string;
  snapshotTag: string;
}> {
  const shareToken = bytesToBase64Url(generateRandomBytes(24));
  const shareTokenHash = await sha256Hex(shareToken);
  const secretBytes = generateRandomBytes(32);
  const shareSecretB64Url = bytesToBase64Url(secretBytes);
  const plaintext = textEncoder.encode(JSON.stringify(payload));

  try {
    const shareKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(secretBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const enc = await aesGcmEncryptRaw(shareKey, plaintext, `ext:${shareToken}`);
    return {
      shareToken,
      shareTokenHash,
      shareSecretB64Url,
      encryptedSnapshot: enc.ciphertext,
      snapshotIv: enc.iv,
      snapshotTag: enc.tag,
    };
  } finally {
    zeroizeBytes(secretBytes);
    zeroizeBytes(plaintext);
  }
}

export async function exportVaultKeyBase64(vaultKey: CryptoKey): Promise<string> {
  const raw = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('raw', vaultKey)
  );
  try {
    return bytesToBase64(raw);
  } finally {
    zeroizeBytes(raw);
  }
}

export async function importVaultKeyFromBase64(
  rawB64: string,
  extractable = false
): Promise<CryptoKey> {
  const raw = base64ToBytes(rawB64);
  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(raw),
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroizeBytes(raw);
  }
}

export async function decryptPrivateKeyPkcs8Base64(
  payload: {
    encryptedPrivateKey: string;
    privateKeyIv: string;
    privateKeyTag: string;
  },
  aukKey: CryptoKey,
  userId: string
): Promise<string> {
  const pkcs8 = await aesGcmDecryptRaw(
    aukKey,
    payload.encryptedPrivateKey,
    payload.privateKeyIv,
    payload.privateKeyTag,
    `arthovista-rsa-priv-v1:${userId}`
  );
  try {
    return bytesToBase64(pkcs8);
  } finally {
    zeroizeBytes(pkcs8);
  }
}

export async function rewrapPrivateKeyPkcs8WithAuk(
  pkcs8B64: string,
  newAukKey: CryptoKey,
  userId: string
): Promise<{
  encryptedPrivateKey: string;
  privateKeyIv: string;
  privateKeyTag: string;
}> {
  const pkcs8 = base64ToBytes(pkcs8B64);
  try {
    const enc = await aesGcmEncryptRaw(
      newAukKey,
      pkcs8,
      `arthovista-rsa-priv-v1:${userId}`
    );
    return {
      encryptedPrivateKey: enc.ciphertext,
      privateKeyIv: enc.iv,
      privateKeyTag: enc.tag,
    };
  } finally {
    zeroizeBytes(pkcs8);
  }
}

export async function decryptExternalShareSnapshot(
  snapshot: { encryptedSnapshot: string; snapshotIv: string; snapshotTag: string },
  shareToken: string,
  shareSecretB64Url: string
): Promise<DecryptedVaultPayload> {
  const secretBytes = base64UrlToBytes(shareSecretB64Url);
  let plaintext: Uint8Array | null = null;
  try {
    const shareKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(secretBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    plaintext = await aesGcmDecryptRaw(
      shareKey,
      snapshot.encryptedSnapshot,
      snapshot.snapshotIv,
      snapshot.snapshotTag,
      `ext:${shareToken}`
    );
    return JSON.parse(textDecoder.decode(plaintext)) as DecryptedVaultPayload;
  } finally {
    zeroizeBytes(secretBytes);
    zeroizeBytes(plaintext);
  }
}
