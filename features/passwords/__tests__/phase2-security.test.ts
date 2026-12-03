import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bytesToBase64,
  decryptVaultItemEnvelope,
  deriveUnlockMaterials,
  encryptVaultItemPayload,
  generateRandomBytes,
  generateSecretKey,
  generateVaultKey,
  getVaultEnvelopeAad,
  unwrapVaultKey,
  wrapVaultKey,
} from '../lib/crypto';
import {
  estimatePasswordStrength,
  generatePassphrase,
  generateRandomPassword,
} from '../lib/password-generator';
import { getItemPrimarySubtitle, getItemSearchableText } from '../lib/item-meta';
import {
  archiveVaultSchema,
  createVaultSchema,
  deleteVaultSchema,
  toggleFavoriteItemSchema,
  updateVaultSchema,
} from '../schemas';
import type { DecryptedVaultPayload } from '../types';

const TEST_KDF = {
  memoryKiB: 32768,
  iterations: 2,
  parallelism: 1,
};

test('Multi-vault independent keys wrap/unwrap with per-user AAD and isolate items', async () => {
  const secretKey = generateSecretKey();
  const saltB64 = bytesToBase64(generateRandomBytes(16));
  const { aukKey } = await deriveUnlockMaterials({
    masterPassword: 'MultiVaultMasterPassword#2026',
    secretKey,
    saltB64,
    ...TEST_KDF,
  });

  const userId = 'user_alpha';
  const aad = getVaultEnvelopeAad('A256GCM-V2', userId);

  const keyPersonal = await generateVaultKey();
  const keyInfra = await generateVaultKey();

  const envPersonal = await wrapVaultKey(keyPersonal, aukKey, aad);
  const envInfra = await wrapVaultKey(keyInfra, aukKey, aad);

  // Cross-user AAD tampering must fail
  await assert.rejects(() =>
    unwrapVaultKey(envInfra, aukKey, getVaultEnvelopeAad('A256GCM-V2', 'user_beta'))
  );

  const unwrappedPersonal = await unwrapVaultKey(envPersonal, aukKey, aad);
  const unwrappedInfra = await unwrapVaultKey(envInfra, aukKey, aad);

  const encryptedInfraItem = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'api_key',
      title: 'Prod AWS Key',
      category: 'Cloud & Dev',
      apiKey: 'AKIA_PROD_123',
      apiSecret: 'SECRET_AWS_999',
      environment: 'production',
      serviceProvider: 'AWS',
    },
    unwrappedInfra,
    'vault_infra'
  );

  // Personal vault key cannot decrypt Infra vault item
  await assert.rejects(() =>
    decryptVaultItemEnvelope(encryptedInfraItem, unwrappedPersonal)
  );

  const decrypted = await decryptVaultItemEnvelope(encryptedInfraItem, unwrappedInfra);
  assert.equal(decrypted.apiSecret, 'SECRET_AWS_999');
});

test('All 9 item types round-trip through AES-256-GCM envelope without leaking plaintext', async () => {
  const vaultKey = await generateVaultKey();
  const vaultId = 'vault_all_types';

  const samples: DecryptedVaultPayload[] = [
    {
      version: 1,
      type: 'login',
      title: 'Workspace Portal',
      category: 'Work',
      username: 'lalit',
      email: 'lalit@arthovista.com',
      password: 'LoginPass!9988',
      url: 'https://arthovista.com',
      notes: 'SSO backup',
      customFields: [{ id: '1', label: 'PIN', type: 'password', value: '8421' }],
    },
    {
      version: 1,
      type: 'note',
      title: 'Incident Runbook Codes',
      category: 'Cloud & Dev',
      content: 'Break-glass code: BG-9182-7364',
      tags: ['oncall', 'runbook'],
    },
    {
      version: 1,
      type: 'card',
      title: 'Corporate Amex',
      category: 'Finance',
      cardholderName: 'ArthoVista Inc',
      cardNumber: '4532015112830366',
      expiryDate: '09/29',
      cvv: '842',
      billingAddress: 'New Delhi, IN',
    },
    {
      version: 1,
      type: 'identity',
      title: 'Executive Identity',
      category: 'Personal',
      fullName: 'Riya Sharma',
      email: 'riya@arthovista.com',
      phone: '+91 9811111111',
      dateOfBirth: '1994-05-12',
      address: 'Cyber Hub, Gurugram',
    },
    {
      version: 1,
      type: 'api_key',
      title: 'Stripe Live Key',
      category: 'Cloud & Dev',
      serviceProvider: 'Stripe',
      environment: 'production',
      apiKey: 'pk_live_123456',
      apiSecret: 'sk_live_super_secret_token',
      expirationDate: '2027-12-31',
    },
    {
      version: 1,
      type: 'ssh_key',
      title: 'Bastion Ed25519',
      category: 'Cloud & Dev',
      fingerprint: 'SHA256:abc123fingerprint',
      publicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITestKey',
      privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nPRIVATE_BODY\n-----END OPENSSH PRIVATE KEY-----',
      passphrase: 'ssh-passphrase-secret',
    },
    {
      version: 1,
      type: 'database',
      title: 'Primary Postgres',
      category: 'Cloud & Dev',
      databaseType: 'PostgreSQL',
      host: 'db.internal.arthovista.com',
      port: '5432',
      databaseName: 'task_tracker_prod',
      username: 'postgres_admin',
      password: 'DbPassword#2026',
      connectionInfo: 'postgresql://postgres_admin:DbPassword#2026@db.internal.arthovista.com:5432/task_tracker_prod',
    },
    {
      version: 1,
      type: 'wifi',
      title: 'HQ Office 5G',
      category: 'Work',
      networkName: 'ArthoVista-HQ-5G',
      securityType: 'WPA3',
      password: 'WifiSecretPassword#77',
    },
    {
      version: 1,
      type: 'custom',
      title: 'Registrar Recovery',
      category: 'Other',
      notes: 'Cloudflare registrar lock',
      customFields: [
        { id: 'c1', label: 'Account ID', type: 'text', value: 'acct_999' },
        { id: 'c2', label: 'Transfer Auth', type: 'password', value: 'epp-secret-909' },
      ],
    },
  ];

  for (const sample of samples) {
    const encrypted = await encryptVaultItemPayload(sample, vaultKey, vaultId);
    const serialized = JSON.stringify(encrypted);
    assert.equal(serialized.includes(sample.title), false);
    if (sample.password) assert.equal(serialized.includes(sample.password), false);
    if (sample.apiSecret) assert.equal(serialized.includes(sample.apiSecret), false);
    if (sample.cvv) assert.equal(serialized.includes(sample.cvv), false);
    if (sample.privateKey) assert.equal(serialized.includes('PRIVATE_BODY'), false);

    const decrypted = await decryptVaultItemEnvelope(encrypted, vaultKey);
    assert.deepEqual(decrypted, sample);
  }
});

test('Upgraded Password & Passphrase Generator respects bounds, ambiguous exclusion, and custom sets', () => {
  const pwNoAmbiguous = generateRandomPassword({
    length: 64,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: false,
    excludeAmbiguous: true,
  });
  assert.equal(pwNoAmbiguous.length, 64);
  assert.equal(/[0Oo1Il|]/.test(pwNoAmbiguous), false);

  const pwMax = generateRandomPassword({
    length: 128,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: false,
  });
  assert.equal(pwMax.length, 128);

  const customPw = generateRandomPassword({
    length: 24,
    uppercase: false,
    lowercase: false,
    numbers: false,
    symbols: false,
    excludeAmbiguous: false,
    customCharset: 'XYZ123',
  });
  assert.equal(customPw.length, 24);
  assert.match(customPw, /^[XYZ123]+$/);

  const phrases = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const phrase = generatePassphrase({
      wordCount: 5,
      separator: '-',
      capitalize: true,
      includeNumber: true,
    });
    const parts = phrase.split('-');
    assert.equal(parts.length, 5);
    assert.match(phrase, /\d{2}/);
    phrases.add(phrase);
  }
  assert.equal(phrases.size, 30);

  const weak = estimatePasswordStrength('123456');
  const strong = estimatePasswordStrength(pwMax);
  assert.equal(weak.score < strong.score, true);
  assert.equal(strong.label, 'Very Strong');
});

test('Search index helper excludes password custom fields and masks card subtitles', () => {
  const cardPayload: DecryptedVaultPayload = {
    version: 1,
    type: 'card',
    title: 'Corporate Visa',
    category: 'Finance',
    cardholderName: 'Lalit Chaudhary',
    cardNumber: '4532015112830366',
    customFields: [{ id: '1', label: 'Secret PIN', type: 'password', value: '9911' }],
  };

  assert.equal(getItemPrimarySubtitle(cardPayload), 'Lalit Chaudhary · •••• 0366');
  const searchText = getItemSearchableText(cardPayload);
  assert.equal(searchText.includes('corporate visa'), true);
  assert.equal(searchText.includes('9911'), false);
});

test('Phase 2 vault management Zod schemas validate inputs strictly', () => {
  assert.equal(
    createVaultSchema.safeParse({
      name: 'Development & Infrastructure',
      icon: 'code',
      wrappedKey: bytesToBase64(generateRandomBytes(48)),
      keyIv: bytesToBase64(generateRandomBytes(12)),
      keyTag: bytesToBase64(generateRandomBytes(16)),
      wrappingAlg: 'A256GCM-V2',
    }).success,
    true
  );

  assert.equal(createVaultSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(
    updateVaultSchema.safeParse({ vaultId: 'v1', name: 'Finance Vault', icon: 'landmark' }).success,
    true
  );
  assert.equal(
    archiveVaultSchema.safeParse({ vaultId: 'v1', archived: true }).success,
    true
  );
  assert.equal(deleteVaultSchema.safeParse({ vaultId: 'v1' }).success, true);
  assert.equal(
    toggleFavoriteItemSchema.safeParse({ itemId: 'i1', vaultId: 'v1', favorite: true }).success,
    true
  );
});
