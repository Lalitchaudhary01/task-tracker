import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateRecoveryKey,
  parseRecoveryKey,
  deriveRecoveryMaterials,
  encryptRecoveryBundle,
  decryptRecoveryBundle,
  createEncryptedBackup,
  decryptEncryptedBackup,
} from '../lib/backup-crypto';
import {
  bytesToBase64,
  decryptPrivateKeyPkcs8Base64,
  decryptVaultItemEnvelope,
  deriveUnlockMaterials,
  encryptVaultItemPayload,
  exportVaultKeyBase64,
  generateAndWrapUserKeyPair,
  generateRandomBytes,
  generateSecretKey,
  generateVaultKey,
  importVaultKeyFromBase64,
  rewrapPrivateKeyPkcs8WithAuk,
  unwrapVaultKey,
  wrapVaultKey,
} from '../lib/crypto';
import { summarizeUserAgent } from '../lib/session';
import {
  completeRecoverySchema,
  createRecoveryKeySchema,
  initializeVaultSchema,
  logBackupActivitySchema,
  resetLockedOutVaultSchema,
  restoreItemVersionSchema,
  revokeDeviceSchema,
  trashItemActionSchema,
} from '../schemas';
import type { DecryptedVaultPayload } from '../types';

const TEST_KDF = {
  memoryKiB: 1024,
  iterations: 1,
  parallelism: 1,
};

describe('Phase 5: Recovery Key, Encrypted Backups, Versioning & Device Security', () => {
  it('generates and parses AVREC recovery keys deterministically', () => {
    const key = generateRecoveryKey();
    assert.match(key, /^AVREC(-[0-9A-Z]{4}){8}$/);

    const parsedLower = parseRecoveryKey(key.toLowerCase().replaceAll('-', ' '));
    const parsedExact = parseRecoveryKey(key);
    assert.equal(parsedExact.byteLength, 20);
    assert.deepEqual(parsedLower, parsedExact);

    assert.throws(() => parseRecoveryKey('INVALID-KEY'));
    assert.throws(() => parseRecoveryKey('AVREC-AAAA-BBBB'));
    assert.throws(() => parseRecoveryKey('AVREC-!!!!-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH'));
  });

  it('encrypts/decrypts recovery bundle and enforces AAD user binding & recovery key check', async () => {
    const recoveryKey = generateRecoveryKey();
    const saltB64 = bytesToBase64(generateRandomBytes(16));
    const { recoveryAesKey, recoveryProof } = await deriveRecoveryMaterials({
      recoveryKey,
      saltB64,
      ...TEST_KDF,
    });
    assert.ok(recoveryProof.length >= 32);

    const vaultKey = await generateVaultKey();
    const vaultKeyB64 = await exportVaultKeyBase64(vaultKey);

    const bundle = {
      version: 1 as const,
      privateKeyPkcs8B64: 'c2FtcGxlLXBrY3M4',
      vaultKeys: [{ vaultId: 'vault_1', rawKeyB64: vaultKeyB64 }],
    };

    const encrypted = await encryptRecoveryBundle(bundle, recoveryAesKey, 'user_1');
    const decrypted = await decryptRecoveryBundle(encrypted, recoveryAesKey, 'user_1');
    assert.deepEqual(decrypted, bundle);

    // Wrong userId AAD must fail
    await assert.rejects(() => decryptRecoveryBundle(encrypted, recoveryAesKey, 'user_2'));

    // Wrong recovery key must fail
    const otherKey = generateRecoveryKey();
    const { recoveryAesKey: wrongAesKey } = await deriveRecoveryMaterials({
      recoveryKey: otherKey,
      saltB64,
      ...TEST_KDF,
    });
    await assert.rejects(() => decryptRecoveryBundle(encrypted, wrongAesKey, 'user_1'));
  });

  it('completes full zero-knowledge account recovery rotation without losing pre-recovery vault items', async () => {
    // 1. Original vault initialization
    const userId = 'user_recover_1';
    const oldMasterPassword = 'OldMasterPassword#2026!';
    const oldSecretKey = generateSecretKey();
    const oldSaltB64 = bytesToBase64(generateRandomBytes(16));
    const { aukKey: oldAuk } = await deriveUnlockMaterials({
      masterPassword: oldMasterPassword,
      secretKey: oldSecretKey,
      saltB64: oldSaltB64,
      ...TEST_KDF,
    });

    const userKeys = await generateAndWrapUserKeyPair(oldAuk, userId);
    const personalVaultKey = await generateVaultKey();
    const wrappedVault = await wrapVaultKey(personalVaultKey, oldAuk, 'vault_p1');

    const itemPayload: DecryptedVaultPayload = {
      version: 1,
      type: 'login',
      title: 'Production Admin',
      category: 'Work',
      url: 'https://console.arthovista.example',
      username: 'ops-root',
      password: 'UltraSecretValue!99',
      email: 'ops@arthovista.example',
      totpSecret: 'JBSWY3DPEHPK3PXP',
      notes: 'Critical secret preserved across recovery',
      customFields: [],
      tags: ['prod'],
    };
    const encryptedItem = await encryptVaultItemPayload(itemPayload, personalVaultKey, 'vault_p1');

    // 2. Create recovery bundle offline while unlocked
    const recoveryKey = generateRecoveryKey();
    const recoverySaltB64 = bytesToBase64(generateRandomBytes(16));
    const { recoveryAesKey } = await deriveRecoveryMaterials({
      recoveryKey,
      saltB64: recoverySaltB64,
      ...TEST_KDF,
    });
    const privateKeyPkcs8B64 = await decryptPrivateKeyPkcs8Base64(
      {
        encryptedPrivateKey: userKeys.encryptedPrivateKey,
        privateKeyIv: userKeys.privateKeyIv,
        privateKeyTag: userKeys.privateKeyTag,
      },
      oldAuk,
      userId
    );
    const unwrappedForBackup = await unwrapVaultKey(wrappedVault, oldAuk, 'vault_p1', true);
    const personalKeyB64 = await exportVaultKeyBase64(unwrappedForBackup);

    const encryptedRecovery = await encryptRecoveryBundle(
      {
        version: 1,
        privateKeyPkcs8B64,
        vaultKeys: [{ vaultId: 'vault_p1', rawKeyB64: personalKeyB64 }],
      },
      recoveryAesKey,
      userId
    );

    // 3. User forgets Master Password & Secret Key -> recovers with Recovery Key
    const recoveredBundle = await decryptRecoveryBundle(encryptedRecovery, recoveryAesKey, userId);
    const newMasterPassword = 'NewMasterPassword#2027!';
    const newSecretKey = generateSecretKey();
    const newSaltB64 = bytesToBase64(generateRandomBytes(16));
    const { aukKey: newAuk } = await deriveUnlockMaterials({
      masterPassword: newMasterPassword,
      secretKey: newSecretKey,
      saltB64: newSaltB64,
      ...TEST_KDF,
    });

    const rewrappedPriv = await rewrapPrivateKeyPkcs8WithAuk(
      recoveredBundle.privateKeyPkcs8B64,
      newAuk,
      userId
    );
    const reimportedVaultKey = await importVaultKeyFromBase64(
      recoveredBundle.vaultKeys[0].rawKeyB64,
      true
    );
    const rewrappedVault = await wrapVaultKey(reimportedVaultKey, newAuk, 'vault_p1');

    // 4. Verify new credentials unlock and decrypt original item & private key
    const restoredVaultKey = await unwrapVaultKey(rewrappedVault, newAuk, 'vault_p1');
    const decryptedItem = await decryptVaultItemEnvelope(encryptedItem, restoredVaultKey);
    assert.equal(decryptedItem.password, itemPayload.password);
    assert.equal(decryptedItem.totpSecret, itemPayload.totpSecret);

    const recoveredPkcs8 = await decryptPrivateKeyPkcs8Base64(rewrappedPriv, newAuk, userId);
    assert.equal(recoveredPkcs8, privateKeyPkcs8B64);

    // Old AUK can no longer unwrap rotated vault key
    await assert.rejects(() => unwrapVaultKey(rewrappedVault, oldAuk, 'vault_p1'));
  });

  it('creates and decrypts encrypted vault backup files and rejects tampering/wrong passphrases', async () => {
    const items: DecryptedVaultPayload[] = [
      {
        version: 1,
        type: 'api_key',
        title: 'Stripe Live Key',
        category: 'Cloud & Dev',
        apiKey: 'sk_live_test_123456',
        apiSecret: 'whsec_test_999',
        environment: 'production',
        serviceProvider: 'Stripe',
        expirationDate: '2027-01-01',
        notes: 'Rotate quarterly',
      },
      {
        version: 1,
        type: 'note',
        title: 'Incident Playbook',
        category: 'Work',
        content: 'Step 1: Isolate node',
        tags: ['secops'],
        notes: '',
      },
    ];

    const envelope = await createEncryptedBackup(items, 'BackupPassphrase#Strong1', TEST_KDF);
    assert.equal(envelope.format, 'arthovista-encrypted-backup-v1');
    assert.equal(envelope.kdf.algorithm, 'argon2id');

    const restored = await decryptEncryptedBackup(envelope, 'BackupPassphrase#Strong1');
    assert.deepEqual(restored, items);

    await assert.rejects(() => decryptEncryptedBackup(envelope, 'WrongPassphrase#Strong1'));

    const tampered = {
      ...envelope,
      ciphertext: `${envelope.ciphertext.slice(0, -4)}AAAA`,
    };
    await assert.rejects(() => decryptEncryptedBackup(tampered, 'BackupPassphrase#Strong1'));

    await assert.rejects(() => createEncryptedBackup(items, 'short', TEST_KDF));
  });

  it('summarizes device user agents and validates Phase 5 Zod schemas', () => {
    assert.equal(
      summarizeUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      ),
      'Chrome on macOS'
    );
    assert.equal(summarizeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'), 'Safari on iOS');

    assert.equal(
      createRecoveryKeySchema.safeParse({
        authProof: 'a'.repeat(32),
        label: 'Emergency Kit',
        recoverySalt: 'b'.repeat(16),
        recoveryProof: 'c'.repeat(32),
        encryptedBundle: 'd'.repeat(32),
        bundleIv: 'e'.repeat(12),
        bundleTag: 'f'.repeat(16),
      }).success,
      true
    );

    assert.equal(
      completeRecoverySchema.safeParse({
        recoveryKeyId: 'rk_1',
        recoveryProof: 'a'.repeat(32),
        newKdfSalt: 'b'.repeat(16),
        newKdfMemoryKiB: 65536,
        newKdfIterations: 3,
        newKdfParallelism: 1,
        newAuthProof: 'c'.repeat(32),
        newPublicKey: 'd'.repeat(64),
        newEncryptedPrivateKey: 'e'.repeat(64),
        newPrivateKeyIv: 'f'.repeat(12),
        newPrivateKeyTag: 'g'.repeat(16),
        rewrappedVaultEnvelopes: [
          {
            vaultId: 'vault_1',
            wrappedKey: 'h'.repeat(32),
            keyIv: 'i'.repeat(12),
            keyTag: 'j'.repeat(16),
            wrappingAlg: 'A256GCM-V2',
          },
        ],
      }).success,
      true
    );

    assert.equal(
      restoreItemVersionSchema.safeParse({ vaultId: 'vault_1', itemId: 'item_1', versionId: 'ver_1' }).success,
      true
    );
    assert.equal(
      trashItemActionSchema.safeParse({ vaultId: 'vault_1', itemId: 'item_1' }).success,
      true
    );
    assert.equal(
      logBackupActivitySchema.safeParse({ kind: 'IMPORT_ENCRYPTED', itemCount: 5 }).success,
      true
    );
    assert.equal(revokeDeviceSchema.safeParse({ deviceId: 'dev_1' }).success, true);
  });

  it('supports automatic initial AVREC recovery key during vault setup and distinguishes MFA codes in unlock recovery UI', () => {
    const validInitWithRecovery = initializeVaultSchema.safeParse({
      personalVaultId: 'pv_1234567890abcdef',
      kdfSalt: 'a'.repeat(16),
      kdfMemoryKiB: 65536,
      kdfIterations: 3,
      kdfParallelism: 1,
      authProof: 'b'.repeat(32),
      wrappedKey: 'c'.repeat(32),
      keyIv: 'd'.repeat(12),
      keyTag: 'e'.repeat(16),
      initialRecoveryKey: {
        label: 'Initial Emergency Recovery Key',
        recoverySalt: 'f'.repeat(16),
        recoveryProof: 'g'.repeat(32),
        encryptedBundle: 'h'.repeat(32),
        bundleIv: 'i'.repeat(12),
        bundleTag: 'j'.repeat(16),
      },
    });
    assert.equal(validInitWithRecovery.success, true);

    const invalidVaultId = initializeVaultSchema.safeParse({
      personalVaultId: 'bad id!',
      kdfSalt: 'a'.repeat(16),
      kdfMemoryKiB: 65536,
      kdfIterations: 3,
      kdfParallelism: 1,
      authProof: 'b'.repeat(32),
      wrappedKey: 'c'.repeat(32),
      keyIv: 'd'.repeat(12),
      keyTag: 'e'.repeat(16),
    });
    assert.equal(invalidVaultId.success, false);

    const setupSrc = fs.readFileSync(
      path.join(process.cwd(), 'features/passwords/components/VaultSetupCard.tsx'),
      'utf8'
    );
    assert.ok(setupSrc.includes('generateRecoveryKey'));
    assert.ok(setupSrc.includes('initialRecoveryKey'));

    const unlockSrc = fs.readFileSync(
      path.join(process.cwd(), 'features/passwords/components/VaultUnlockCard.tsx'),
      'utf8'
    );
    assert.ok(unlockSrc.includes('handleOpenRecoveryMode'));
    assert.ok(unlockSrc.includes('Authenticator MFA Recovery Code'));
    assert.ok(unlockSrc.includes('resetLockedOutVaultAction'));

    assert.equal(
      resetLockedOutVaultSchema.safeParse({ confirmPhrase: 'RESET MY VAULT' }).success,
      true
    );
    assert.equal(
      resetLockedOutVaultSchema.safeParse({ confirmPhrase: 'reset my vault' }).success,
      false
    );
    assert.equal(
      resetLockedOutVaultSchema.safeParse({ confirmPhrase: '' }).success,
      false
    );

    const recoveryActionsSrc = fs.readFileSync(
      path.join(process.cwd(), 'features/passwords/actions/recovery.actions.ts'),
      'utf8'
    );
    assert.ok(recoveryActionsSrc.includes('resetLockedOutVaultAction'));
    assert.ok(recoveryActionsSrc.includes('VAULT_RESET'));

    const workspaceSrc = fs.readFileSync(
      path.join(process.cwd(), 'features/passwords/components/PasswordVaultWorkspace.tsx'),
      'utf8'
    );
    assert.ok(workspaceSrc.includes('handleVaultReset'));
  });
});
