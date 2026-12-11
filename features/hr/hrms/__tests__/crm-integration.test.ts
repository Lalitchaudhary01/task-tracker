import test from 'node:test';
import assert from 'node:assert/strict';
import {
  signHrmsServiceRequest,
  verifyHrmsSignatureHeaders,
} from '../services/integration/crm-auth';

test('CRM <-> HRMS HMAC signature signs and verifies valid requests while rejecting replay or tampering', () => {
  const secret = 'test-integration-secret-32-chars-minimum-ok';
  const now = 1_765_000_000_000;
  const pathname = '/api/integrations/hrms/attendance/check-in';
  const bodyText = JSON.stringify({ email: 'ram@gmail.com', latitude: 28.6123, longitude: 77.3658 });

  const headers = signHrmsServiceRequest({
    method: 'POST',
    pathname,
    bodyText,
    timestampMs: String(now),
    secret,
  });

  // Valid request within 60s drift passes
  assert.doesNotThrow(() =>
    verifyHrmsSignatureHeaders({
      serviceKey: headers['x-hrms-service-key'],
      timestampHeader: headers['x-hrms-timestamp'],
      signatureHeader: headers['x-hrms-signature'],
      method: 'POST',
      pathname,
      bodyText,
      nowMs: now + 5_000,
      secret,
    })
  );

  // Tampered body must be rejected
  assert.throws(
    () =>
      verifyHrmsSignatureHeaders({
        serviceKey: headers['x-hrms-service-key'],
        timestampHeader: headers['x-hrms-timestamp'],
        signatureHeader: headers['x-hrms-signature'],
        method: 'POST',
        pathname,
        bodyText: JSON.stringify({ email: 'victim@gmail.com' }),
        nowMs: now + 5_000,
        secret,
      }),
    /signature mismatch/i
  );

  // Expired timestamp (>60s) must be rejected
  assert.throws(
    () =>
      verifyHrmsSignatureHeaders({
        serviceKey: headers['x-hrms-service-key'],
        timestampHeader: headers['x-hrms-timestamp'],
        signatureHeader: headers['x-hrms-signature'],
        method: 'POST',
        pathname,
        bodyText,
        nowMs: now + 61_000,
        secret,
      }),
    /expired/i
  );

  // Wrong service key must be rejected
  assert.throws(
    () =>
      verifyHrmsSignatureHeaders({
        serviceKey: 'UNKNOWN',
        timestampHeader: headers['x-hrms-timestamp'],
        signatureHeader: headers['x-hrms-signature'],
        method: 'POST',
        pathname,
        bodyText,
        nowMs: now,
        secret,
      }),
    /Invalid HRMS service key/i
  );
});
