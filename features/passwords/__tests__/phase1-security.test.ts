import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bytesToBase64,
  decryptVaultItemEnvelope,
  deriveUnlockMaterials,
  encryptVaultItemPayload,
  generateRandomBytes,
  generateSecretKey,
  generateStrongVaultPassword,
  generateVaultKey,
  parseSecretKey,
  unwrapVaultKey,
  wrapVaultKey,
} from '../lib/crypto';
import { computeLockoutDurationMs } from '../lib/session';
import { sanitizeAuditMetadata } from '../lib/audit';
import {
  commitLegacyMigrationSchema,
  initializeVaultSchema,
  vaultItemEnvelopeSchema,
} from '../schemas';
import type { DecryptedVaultPayload } from '../types';

const TEST_KDF = {
  memoryKiB: 32768,
  iterations: 2,
  parallelism: 1,
};

function flipFirstByteBase64(b64: string): string {
  const bytes = Buffer.from(b64, 'base64');
  bytes[0] = bytes[0] ^ 0xff;
  return bytes.toString('base64');
}

test('Secret Key generation and strict parsing', () => {
  const key = generateSecretKey();
  assert.match(key, /^AV1(-[0-9A-Z]{4}){8}$/);

  const parsed1 = parseSecretKey(key);
  assert.equal(parsed1.length, 20);

  // Case-insensitive and whitespace/hyphen tolerant
  const parsed2 = parseSecretKey(key.toLowerCase().replace(/-/g, ' '));
  assert.deepEqual(parsed1, parsed2);

  assert.throws(() => parseSecretKey('BAD-KEY-1234'), /AV1/);
  assert.throws(() => parseSecretKey('AV1-SHORT'), /length/);
});

test('2SKD + Envelope encryption/decryption round trip hides all plaintext metadata', async () => {
  const secretKey = generateSecretKey();
  const saltB64 = bytesToBase64(generateRandomBytes(16));
  const masterPassword = 'Correct-Horse-Battery-Staple-99!';

  const { aukKey, authProof } = await deriveUnlockMaterials({
    masterPassword,
    secretKey,
    saltB64,
    ...TEST_KDF,
  });

  const vaultKey = await generateVaultKey();
  const wrappedVault = await wrapVaultKey(vaultKey, aukKey);
  const unwrappedVaultKey = await unwrapVaultKey(wrappedVault, aukKey);

  const payload: DecryptedVaultPayload = {
    version: 1,
    type: 'login',
    title: 'Sensitive Production DB Admin',
    category: 'Cloud & Dev',
    username: 'root-admin@prod.internal',
    password: 'SuperSecret!ProdPassword#2026',
    url: 'https://admin.prod.internal/login',
    notes: 'Only use from bastion host',
    customFields: [{ id: 'cf-1', label: 'Env', type: 'text', value: 'production' }],
  };

  const vaultId = 'vault_test_001';
  const encrypted = await encryptVaultItemPayload(payload, unwrappedVaultKey, vaultId, {
    favorite: true,
  });

  // Verify no plaintext leaks into ciphertext or key wrapping fields
  const serializedEncrypted = JSON.stringify(encrypted);
  assert.equal(serializedEncrypted.includes(payload.title), false);
  assert.equal(serializedEncrypted.includes(payload.username!), false);
  assert.equal(serializedEncrypted.includes(payload.password!), false);
  assert.equal(serializedEncrypted.includes(payload.url!), false);
  assert.equal(serializedEncrypted.includes(payload.notes!), false);
  assert.equal(serializedEncrypted.includes('production'), false);
  assert.equal(authProof.length > 20, true);

  const decrypted = await decryptVaultItemEnvelope(
    {
      vaultId,
      encryptedPayload: encrypted.encryptedPayload,
      payloadIv: encrypted.payloadIv,
      payloadTag: encrypted.payloadTag,
      wrappedItemKey: encrypted.wrappedItemKey,
      keyIv: encrypted.keyIv,
      keyTag: encrypted.keyTag,
      aad: encrypted.aad,
    },
    unwrappedVaultKey
  );

  assert.deepEqual(decrypted, payload);
});

test('Rejects tampered ciphertext, auth tags, wrapped keys, and cross-vault AAD', async () => {
  const secretKey = generateSecretKey();
  const saltB64 = bytesToBase64(generateRandomBytes(16));
  const { aukKey } = await deriveUnlockMaterials({
    masterPassword: 'StrongMasterPassword#1234',
    secretKey,
    saltB64,
    ...TEST_KDF,
  });

  const vaultKey = await generateVaultKey();
  const wrappedVault = await wrapVaultKey(vaultKey, aukKey);
  const unwrappedVaultKey = await unwrapVaultKey(wrappedVault, aukKey);

  const vaultId = 'vault_alpha';
  const encrypted = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'login',
      title: 'GitHub Enterprise',
      category: 'Work',
      username: 'secops',
      password: 'ghp_secret_value_123',
      url: 'https://github.com',
      notes: '',
    },
    unwrappedVaultKey,
    vaultId
  );

  await assert.rejects(() =>
    decryptVaultItemEnvelope(
      { ...encrypted, encryptedPayload: flipFirstByteBase64(encrypted.encryptedPayload) },
      unwrappedVaultKey
    )
  );

  await assert.rejects(() =>
    decryptVaultItemEnvelope(
      { ...encrypted, payloadTag: flipFirstByteBase64(encrypted.payloadTag) },
      unwrappedVaultKey
    )
  );

  await assert.rejects(() =>
    decryptVaultItemEnvelope(
      { ...encrypted, wrappedItemKey: flipFirstByteBase64(encrypted.wrappedItemKey) },
      unwrappedVaultKey
    )
  );

  await assert.rejects(() =>
    decryptVaultItemEnvelope(
      { ...encrypted, keyTag: flipFirstByteBase64(encrypted.keyTag) },
      unwrappedVaultKey
    )
  );

  await assert.rejects(() =>
    decryptVaultItemEnvelope(
      { ...encrypted, vaultId: 'vault_beta' },
      unwrappedVaultKey
    )
  );
});

test('Incorrect Master Password or incorrect Secret Key fails proof & key unwrapping', async () => {
  const secretKey = generateSecretKey();
  const wrongSecretKey = generateSecretKey();
  const saltB64 = bytesToBase64(generateRandomBytes(16));

  const correct = await deriveUnlockMaterials({
    masterPassword: 'RealMasterPassword!2026',
    secretKey,
    saltB64,
    ...TEST_KDF,
  });
  const vaultKey = await generateVaultKey();
  const wrappedVault = await wrapVaultKey(vaultKey, correct.aukKey);

  const wrongPassword = await deriveUnlockMaterials({
    masterPassword: 'WrongMasterPassword!2026',
    secretKey,
    saltB64,
    ...TEST_KDF,
  });
  assert.notEqual(wrongPassword.authProof, correct.authProof);
  await assert.rejects(() => unwrapVaultKey(wrappedVault, wrongPassword.aukKey));

  const wrongSecret = await deriveUnlockMaterials({
    masterPassword: 'RealMasterPassword!2026',
    secretKey: wrongSecretKey,
    saltB64,
    ...TEST_KDF,
  });
  assert.notEqual(wrongSecret.authProof, correct.authProof);
  await assert.rejects(() => unwrapVaultKey(wrappedVault, wrongSecret.aukKey));
});

test('Wrong Vault Key cannot decrypt items from another vault', async () => {
  const keyA = await generateVaultKey();
  const keyB = await generateVaultKey();

  const encrypted = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'login',
      title: 'Finance Portal',
      category: 'Finance',
      username: 'cfo',
      password: 'BankSecretPassword!9',
    },
    keyA,
    'vault_a'
  );

  await assert.rejects(() => decryptVaultItemEnvelope(encrypted, keyB));
});

test('Progressive rate-limiting locks out after 5 failed attempts', () => {
  assert.equal(computeLockoutDurationMs(0), null);
  assert.equal(computeLockoutDurationMs(4), null);
  assert.equal(computeLockoutDurationMs(5), 30_000);
  assert.equal(computeLockoutDurationMs(7), 30_000);
  assert.equal(computeLockoutDurationMs(8), 120_000);
  assert.equal(computeLockoutDurationMs(10), 120_000);
  assert.equal(computeLockoutDurationMs(11), 900_000);
});

test('Password generator enforces length bounds and high randomness', () => {
  const minPass = generateStrongVaultPassword(4);
  assert.equal(minPass.length, 8);

  const maxPass = generateStrongVaultPassword(200);
  assert.equal(maxPass.length, 128);

  const samples = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const pw = generateStrongVaultPassword(24);
    assert.equal(pw.length, 24);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[0-9]/);
    assert.match(pw, /[!@#$%^&*\-_=+?]/);
    samples.add(pw);
  }
  assert.equal(samples.size, 50);
});

test('Server schemas reject malformed envelopes and audit metadata strips secrets', async () => {
  const vaultKey = await generateVaultKey();
  const encrypted = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'login',
      title: 'Legacy Entry',
      category: 'Work',
      username: 'alice',
      password: 'LegacyPassword123!',
    },
    vaultKey,
    'vault_1',
    { legacySourceId: 'legacy_123' }
  );

  assert.equal(vaultItemEnvelopeSchema.safeParse(encrypted).success, true);
  assert.equal(
    commitLegacyMigrationSchema.safeParse({
      vaultId: 'vault_1',
      items: [encrypted],
    }).success,
    true
  );

  assert.equal(
    initializeVaultSchema.safeParse({
      kdfSalt: 'bad',
      kdfMemoryKiB: 1024,
      kdfIterations: 1,
      kdfParallelism: 1,
      authProof: 'short',
      wrappedKey: 'short',
      keyIv: 'short',
      keyTag: 'short',
    }).success,
    false
  );

  const sanitized = sanitizeAuditMetadata({
    itemType: 'login',
    password: 'LEAKED',
    masterPassword: 'LEAKED',
    secretKey: 'LEAKED',
    encryptedPayload: 'LEAKED',
    totpSecret: 'LEAKED',
    migratedCount: 3,
  });
  assert.deepEqual(sanitized, { itemType: 'login', migratedCount: 3 });
});
