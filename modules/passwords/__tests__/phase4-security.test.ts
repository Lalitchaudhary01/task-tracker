import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bytesToBase64,
  createExternalShareSnapshot,
  decryptExternalShareSnapshot,
  decryptInternallySharedItem,
  decryptVaultItemEnvelope,
  deriveUnlockMaterials,
  encryptVaultItemPayload,
  generateAndWrapUserKeyPair,
  generateRandomBytes,
  generateSecretKey,
  generateVaultKey,
  reencryptInternallySharedItem,
  sha256Hex,
  unwrapAesKeyWithPrivateKey,
  unwrapUserPrivateKey,
  wrapAesKeyWithPublicKey,
  wrapItemKeyForRecipients,
} from '../lib/crypto';
import {
  accessExternalShareSchema,
  addVaultMemberSchema,
  createExternalShareSchema,
  createInternalShareSchema,
  createSharedVaultSchema,
  updateVaultMemberSchema,
} from '../schemas';

const TEST_KDF = {
  memoryKiB: 32768,
  iterations: 2,
  parallelism: 1,
};

async function createTestActor(userId: string, masterPassword: string) {
  const secretKey = generateSecretKey();
  const saltB64 = bytesToBase64(generateRandomBytes(16));
  const { aukKey } = await deriveUnlockMaterials({
    masterPassword,
    secretKey,
    saltB64,
    ...TEST_KDF,
  });
  const keyPair = await generateAndWrapUserKeyPair(aukKey, userId);
  return { userId, aukKey, keyPair };
}

test('User RSA-OAEP keypair unwraps only with matching AUK and userId AAD', async () => {
  const alice = await createTestActor('alice', 'AliceMasterPass!2026');
  const bob = await createTestActor('bob', 'BobMasterPassword!2026');

  const unwrappedAlice = await unwrapUserPrivateKey(
    alice.keyPair,
    alice.aukKey,
    'alice'
  );
  assert.ok(unwrappedAlice);

  // Wrong userId AAD fails
  await assert.rejects(() =>
    unwrapUserPrivateKey(alice.keyPair, alice.aukKey, 'bob')
  );

  // Wrong AUK fails
  await assert.rejects(() =>
    unwrapUserPrivateKey(alice.keyPair, bob.aukKey, 'alice')
  );
});

test('Shared vault RSA-OAEP wrapping grants member access and blocks uninvited admin/user', async () => {
  const alice = await createTestActor('alice', 'AliceMasterPass!2026');
  const bob = await createTestActor('bob', 'BobMasterPassword!2026');
  const charlieAdmin = await createTestActor('charlie_admin', 'CharlieAdminPass!2026');

  const sharedVaultKey = await generateVaultKey();
  const wrappedForBob = await wrapAesKeyWithPublicKey(
    sharedVaultKey,
    bob.keyPair.publicKey
  );

  const encryptedItem = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'database',
      title: 'Shared Prod DB',
      category: 'Cloud & Dev',
      host: 'db.prod.internal',
      password: 'SharedDbSecret!2026',
    },
    sharedVaultKey,
    'shared_vault_1'
  );

  // Bob unwraps shared vault key and decrypts item
  const bobVaultKey = await unwrapAesKeyWithPrivateKey(
    wrappedForBob,
    bob.keyPair.privateKeyCryptoKey,
    false
  );
  const bobDecrypted = await decryptVaultItemEnvelope(encryptedItem, bobVaultKey);
  assert.equal(bobDecrypted.password, 'SharedDbSecret!2026');

  // Uninvited admin Charlie cannot unwrap Bob's envelope
  await assert.rejects(() =>
    unwrapAesKeyWithPrivateKey(
      wrappedForBob,
      charlieAdmin.keyPair.privateKeyCryptoKey,
      false
    )
  );
  void alice;
});

test('Internal item sharing wraps DEK per recipient and supports EDIT re-encryption without exposing VaultKey', async () => {
  const alice = await createTestActor('alice', 'AliceMasterPass!2026');
  const bob = await createTestActor('bob', 'BobMasterPassword!2026');
  const charlie = await createTestActor('charlie', 'CharlieMasterPass!2026');

  const alicePersonalVaultKey = await generateVaultKey();
  const vaultId = 'alice_personal_vault';
  const encryptedItem = await encryptVaultItemPayload(
    {
      version: 1,
      type: 'login',
      title: 'Vendor Portal',
      category: 'Work',
      username: 'ops@arthovista.com',
      password: 'InitialVendorPassword#1',
    },
    alicePersonalVaultKey,
    vaultId
  );

  const wrappedForBobList = await wrapItemKeyForRecipients(
    encryptedItem,
    alicePersonalVaultKey,
    [{ userId: 'bob', publicKey: bob.keyPair.publicKey }]
  );
  assert.equal(wrappedForBobList.length, 1);

  const bobDecrypted = await decryptInternallySharedItem(
    encryptedItem,
    wrappedForBobList[0].wrappedKey,
    bob.keyPair.privateKeyCryptoKey
  );
  assert.equal(bobDecrypted.password, 'InitialVendorPassword#1');

  // Charlie cannot decrypt Bob's wrapped DEK
  await assert.rejects(() =>
    decryptInternallySharedItem(
      encryptedItem,
      wrappedForBobList[0].wrappedKey,
      charlie.keyPair.privateKeyCryptoKey
    )
  );

  // Bob edits the shared item using the wrapped DEK; Alice can decrypt the updated item with her personal VaultKey
  const reencrypted = await reencryptInternallySharedItem(
    { ...bobDecrypted, password: 'RotatedVendorPassword#2' },
    encryptedItem,
    wrappedForBobList[0].wrappedKey,
    bob.keyPair.privateKeyCryptoKey
  );

  const aliceReadsEdit = await decryptVaultItemEnvelope(
    { ...encryptedItem, ...reencrypted },
    alicePersonalVaultKey
  );
  assert.equal(aliceReadsEdit.password, 'RotatedVendorPassword#2');
  void alice;
});

test('External E2EE share snapshot keeps secret out of token hash and rejects tampering', async () => {
  const snap = await createExternalShareSnapshot({
    version: 1,
    type: 'api_key',
    title: 'Partner Webhook Secret',
    category: 'Cloud & Dev',
    apiKey: 'wh_id_123',
    apiSecret: 'whsec_super_secret_999',
  });

  assert.equal(snap.shareTokenHash, await sha256Hex(snap.shareToken));
  assert.notEqual(snap.shareTokenHash, snap.shareToken);
  assert.notEqual(snap.shareTokenHash, snap.shareSecretB64Url);
  assert.equal(snap.encryptedSnapshot.includes('whsec_super_secret_999'), false);

  const decrypted = await decryptExternalShareSnapshot(
    snap,
    snap.shareToken,
    snap.shareSecretB64Url
  );
  assert.equal(decrypted.apiSecret, 'whsec_super_secret_999');

  // Wrong token AAD or wrong fragment secret fails
  await assert.rejects(() =>
    decryptExternalShareSnapshot(snap, 'wrong-token', snap.shareSecretB64Url)
  );
  await assert.rejects(() =>
    decryptExternalShareSnapshot(snap, snap.shareToken, snap.shareToken)
  );
});

test('Phase 4 sharing and member schemas validate payloads strictly', async () => {
  const fakeWrapped = bytesToBase64(generateRandomBytes(256));

  assert.equal(
    createSharedVaultSchema.safeParse({
      name: 'Engineering Secrets',
      icon: 'code',
      creatorWrappedKey: fakeWrapped,
      wrappingAlg: 'RSA-OAEP-256',
      members: [
        {
          userId: 'u2',
          role: 'EDITOR',
          canCopySecrets: true,
          canDeleteItems: false,
          wrappedKey: fakeWrapped,
        },
      ],
    }).success,
    true
  );

  assert.equal(
    addVaultMemberSchema.safeParse({
      vaultId: 'v1',
      targetUserId: 'u2',
      role: 'VIEWER',
      canCopySecrets: false,
      canDeleteItems: false,
      wrappedKey: fakeWrapped,
    }).success,
    true
  );

  assert.equal(
    updateVaultMemberSchema.safeParse({
      vaultId: 'v1',
      targetUserId: 'u2',
      role: 'MANAGER',
      canCopySecrets: true,
      canDeleteItems: true,
    }).success,
    true
  );

  assert.equal(
    createInternalShareSchema.safeParse({
      vaultId: 'v1',
      itemId: 'i1',
      permission: 'COPY',
      expiresInHours: 24,
      recipients: [{ userId: 'u2', teamId: 't1', wrappedKey: fakeWrapped }],
    }).success,
    true
  );

  assert.equal(
    createExternalShareSchema.safeParse({
      vaultId: 'v1',
      itemId: 'i1',
      shareTokenHash: 'a'.repeat(64),
      encryptedSnapshot: bytesToBase64(generateRandomBytes(32)),
      snapshotIv: bytesToBase64(generateRandomBytes(12)),
      snapshotTag: bytesToBase64(generateRandomBytes(16)),
      recipientEmailRestriction: 'partner@example.com',
      expiresInHours: 24,
      oneTimeAccess: true,
    }).success,
    true
  );

  // Reject unsupported expiration hour value (e.g. 9999)
  assert.equal(
    createExternalShareSchema.safeParse({
      vaultId: 'v1',
      itemId: 'i1',
      shareTokenHash: 'a'.repeat(64),
      encryptedSnapshot: bytesToBase64(generateRandomBytes(32)),
      snapshotIv: bytesToBase64(generateRandomBytes(12)),
      snapshotTag: bytesToBase64(generateRandomBytes(16)),
      expiresInHours: 9999,
      oneTimeAccess: false,
    }).success,
    false
  );

  assert.equal(
    accessExternalShareSchema.safeParse({
      token: 'token_value_1234567890',
      recipientEmail: 'partner@example.com',
    }).success,
    true
  );
});
