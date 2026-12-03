import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptVaultItemEnvelope,
  encryptVaultItemPayload,
  generateVaultKey,
} from '../lib/crypto';
import {
  extractTotpConfigFromPayload,
  generateTotpToken,
  isValidTotpSecret,
  parseTotpInput,
} from '../lib/totp';
import {
  analyzeVaultHealth,
  checkPasswordBreachesKAnonymity,
  parseHibpRangeResponse,
  sha1UpperHex,
} from '../lib/watchtower';
import type { DecryptedVaultItem } from '../types';

test('TOTP generation matches RFC 6238 test vector and parses otpauth URIs', async () => {
  // RFC 6238 SHA1 test secret ASCII "12345678901234567890" -> Base32: GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const at59s = generateTotpToken(
    {
      secret: rfcSecret,
      issuer: 'RFC6238',
      account: 'test@arthovista.com',
      algorithm: 'SHA1',
      digits: 8,
      period: 30,
    },
    59 * 1000
  );
  assert.equal(at59s.code, '94287082');
  assert.equal(at59s.remainingSeconds, 1);

  const at59sSix = generateTotpToken(
    { secret: rfcSecret, algorithm: 'SHA1', digits: 6, period: 30 },
    59 * 1000
  );
  assert.equal(at59sSix.code, '287082');

  const parsedUri = parseTotpInput(
    'otpauth://totp/GitHub:dev@arthovista.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&algorithm=SHA256&digits=6&period=30'
  );
  assert.equal(parsedUri.secret, 'JBSWY3DPEHPK3PXP');
  assert.equal(parsedUri.issuer, 'GitHub');
  assert.equal(parsedUri.algorithm, 'SHA256');
  assert.equal(parsedUri.digits, 6);

  assert.equal(isValidTotpSecret('JBSWY3DPEHPK3PXP'), true);
  assert.equal(isValidTotpSecret('otpauth://hotp/bad?secret=JBSWY3DPEHPK3PXP'), false);
  assert.equal(isValidTotpSecret('not-valid!'), false);

  // TOTP secret remains encrypted inside VaultItem envelope
  const vaultKey = await generateVaultKey();
  const payload = {
    version: 1 as const,
    type: 'login' as const,
    title: 'GitHub',
    category: 'Work',
    username: 'dev',
    password: 'StrongPassword!998877',
    totpSecret: 'JBSWY3DPEHPK3PXP',
    totpIssuer: 'GitHub',
    totpAccount: 'dev@arthovista.com',
  };
  const encrypted = await encryptVaultItemPayload(payload, vaultKey, 'vault_totp');
  assert.equal(JSON.stringify(encrypted).includes('JBSWY3DPEHPK3PXP'), false);
  const decrypted = await decryptVaultItemEnvelope(encrypted, vaultKey);
  const extracted = extractTotpConfigFromPayload(decrypted);
  assert.equal(extracted?.secret, 'JBSWY3DPEHPK3PXP');
});

test('Watchtower local analyzer detects weak, reused, old, missing 2FA, expiring, and incomplete items', () => {
  const now = new Date('2026-12-03T12:00:00Z').getTime();
  const oldDate = new Date('2026-01-01T12:00:00Z').toISOString();
  const recentDate = new Date('2026-11-25T12:00:00Z').toISOString();

  const items: DecryptedVaultItem[] = [
    {
      id: 'item_weak_reused_1',
      vaultId: 'v1',
      favorite: false,
      createdAt: oldDate,
      updatedAt: oldDate,
      payload: {
        version: 1,
        type: 'login',
        title: 'Legacy Tool A',
        category: 'Work',
        username: 'alice',
        password: 'password123',
      },
    },
    {
      id: 'item_weak_reused_2',
      vaultId: 'v1',
      favorite: false,
      createdAt: recentDate,
      updatedAt: recentDate,
      payload: {
        version: 1,
        type: 'login',
        title: 'Legacy Tool B',
        category: 'Work',
        username: 'alice',
        password: 'password123',
        totpSecret: 'JBSWY3DPEHPK3PXP',
      },
    },
    {
      id: 'item_expiring_card',
      vaultId: 'v1',
      favorite: false,
      createdAt: recentDate,
      updatedAt: recentDate,
      payload: {
        version: 1,
        type: 'card',
        title: 'Expiring Card',
        category: 'Finance',
        cardholderName: 'ArthoVista',
        cardNumber: '4532015112830366',
        expiryDate: '12/26',
        cvv: '',
      },
    },
    {
      id: 'item_strong_complete',
      vaultId: 'v1',
      favorite: true,
      createdAt: recentDate,
      updatedAt: recentDate,
      payload: {
        version: 1,
        type: 'login',
        title: 'AWS Console',
        category: 'Cloud & Dev',
        username: 'admin',
        password: 'Sup3r!Strong#UniquePassword2026$Z',
        totpSecret: 'JBSWY3DPEHPK3PXP',
      },
    },
  ];

  const breachMap = new Map<string, number>([['item_weak_reused_1', 42000]]);
  const report = analyzeVaultHealth(items, now, breachMap);

  assert.equal(report.totalAnalyzed, 4);
  assert.equal(report.weakPasswords.length, 2);
  assert.equal(report.reusedGroups.length, 1);
  assert.equal(report.reusedItemCount, 2);
  assert.equal(report.oldPasswords.length, 1);
  assert.equal(report.missing2FA.length, 1);
  assert.equal(report.expiringCredentials.length, 1);
  assert.equal(report.incompleteCredentials.length, 1); // card missing CVV
  assert.equal(report.compromisedPasswords.length, 1);
  assert.equal(report.securityScore < 50, true);
});

test('HIBP k-anonymity sends only 5-char SHA-1 prefix and handles network failures safely', async () => {
  const fullHash = await sha1UpperHex('password');
  assert.equal(fullHash, '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');

  const count = parseHibpRangeResponse(
    '1E4C9B93F3F0682250B6CF8331B7EE68FD7:5\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:3861493\n',
    fullHash.slice(5)
  );
  assert.equal(count, 3861493);

  const requestedUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    requestedUrls.push(url);
    if (url.endsWith('/5BAA6')) {
      return new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:3861493\n', {
        status: 200,
      });
    }
    return new Response('Service Unavailable', { status: 503 });
  };

  const items: DecryptedVaultItem[] = [
    {
      id: 'breached_item',
      vaultId: 'v1',
      favorite: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      payload: {
        version: 1,
        type: 'login',
        title: 'Test Breached',
        category: 'Work',
        password: 'password',
      },
    },
    {
      id: 'api_error_item',
      vaultId: 'v1',
      favorite: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      payload: {
        version: 1,
        type: 'login',
        title: 'Unique Strong',
        category: 'Work',
        password: 'TotallyUniquePassword!2026#ArthoVista',
      },
    },
  ];

  const res = await checkPasswordBreachesKAnonymity(items, mockFetch);
  assert.equal(res.breachMap.get('breached_item'), 3861493);
  assert.equal(res.breachMap.has('api_error_item'), false);
  assert.equal(res.failedPrefixes, 1);
  assert.equal(requestedUrls.length, 2);
  for (const url of requestedUrls) {
    const prefixPart = url.split('/range/')[1];
    assert.match(prefixPart, /^[0-9A-F]{5}$/);
    assert.equal(url.includes(fullHash), false);
  }
});
