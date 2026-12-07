import { hashPassword, verifyPassword } from '@/lib/password';

let cachedDummyPasswordHash: string | null = null;

function getDummyPasswordHash(): string {
  if (!cachedDummyPasswordHash) {
    cachedDummyPasswordHash = hashPassword(
      'arthovista-constant-time-login-dummy'
    );
  }
  return cachedDummyPasswordHash;
}

/**
 * Executes scrypt key derivation even when no user record exists, eliminating
 * measurable timing discrepancies between unknown emails and wrong passwords.
 */
export function verifyPasswordConstantTime(
  password: string,
  storedHash?: string | null
): boolean {
  const targetHash =
    storedHash && storedHash.length > 0 ? storedHash : getDummyPasswordHash();
  const matched = verifyPassword(password, targetHash);
  return Boolean(storedHash) && matched;
}

export { hashPassword, verifyPassword };
