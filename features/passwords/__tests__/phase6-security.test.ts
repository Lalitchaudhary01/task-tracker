import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeAuditMetadata } from '../lib/audit';
import { auditQuerySchema } from '../schemas';

const MODULE_ROOT = path.resolve(process.cwd(), 'features/passwords');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 6: Security Boundaries, Audit Hardening & Static Invariants', () => {
  it('recursively strips all forbidden secret keys from audit metadata across objects and arrays', () => {
    const clean = sanitizeAuditMetadata({
      itemCount: 4,
      vaultType: 'SHARED',
      password: 'leaked-root-password',
      secretKey: 'AV1-LEAKED',
      nested: {
        role: 'EDITOR',
        totpSecret: 'JBSWY3DPEHPK3PXP',
        recoveryKey: 'AVREC-AAAA',
        inner: {
          apiSecret: 'whsec_123',
          okLabel: 'safe-value',
        },
      },
      items: [
        { titleCount: 1, cvv: '999', cardNumber: '4111', safeFlag: true },
      ],
    });

    assert.equal(clean.itemCount, 4);
    assert.equal(clean.vaultType, 'SHARED');
    assert.equal('password' in clean, false);
    assert.equal('secretKey' in clean, false);

    const nested = clean.nested as Record<string, unknown>;
    assert.equal(nested.role, 'EDITOR');
    assert.equal('totpSecret' in nested, false);
    assert.equal('recoveryKey' in nested, false);

    const inner = nested.inner as Record<string, unknown>;
    assert.equal(inner.okLabel, 'safe-value');
    assert.equal('apiSecret' in inner, false);

    const items = clean.items as Array<Record<string, unknown>>;
    assert.equal(items[0].safeFlag, true);
    assert.equal('cvv' in items[0], false);
    assert.equal('cardNumber' in items[0], false);
  });

  it('validates audit log query filters strictly', () => {
    assert.equal(auditQuerySchema.safeParse({ vaultId: 'v_123', eventType: 'ITEM_CREATED' }).success, true);
    assert.equal(auditQuerySchema.safeParse({}).success, true);
    assert.equal(auditQuerySchema.safeParse({ vaultId: '' }).success, false);
  });

  it('enforces static zero-knowledge storage and randomness invariants across features/passwords', () => {
    const files = collectTsFiles(MODULE_ROOT);
    assert.ok(files.length > 15);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(MODULE_ROOT, file);

      assert.equal(
        /\bMath\.random\s*\(/.test(content),
        false,
        `Math.random must never be used in ${rel}`
      );

      assert.equal(
        /\b(localStorage|sessionStorage)\s*\./.test(content),
        false,
        `Web localStorage/sessionStorage must never hold vault state/secrets in ${rel}`
      );

      if (rel === 'lib/device-key.ts') {
        assert.ok(
          content.includes('aukKey.extractable'),
          'lib/device-key.ts must reject extractable CryptoKeys before IndexedDB persistence'
        );
      } else {
        assert.equal(
          /\bindexedDB\s*\./.test(content),
          false,
          `Browser web storage must never hold vault state/secrets in ${rel}`
        );
      }

      if (rel.startsWith('components/') || rel === 'lib/crypto.ts' || rel === 'lib/backup-crypto.ts') {
        assert.equal(
          /\bAUTH_SECRET\b/.test(content),
          false,
          `AUTH_SECRET must not be referenced in client crypto/UI (${rel})`
        );
      }
    }
  });
});
