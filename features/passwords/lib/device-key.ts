'use client';

const DB_NAME = 'arthovista-zk-vault-device';
const DB_VERSION = 1;
const STORE_NAME = 'auk-handles';

interface StoredDeviceKeyRecord {
  id: string;
  aukKey: CryptoKey;
  savedAt: number;
}

function getStorageKey(userId: string, workspaceId: string): string {
  return `${workspaceId || 'default'}:${userId}`;
}

function openDeviceKeyDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persists a non-exportable Web Crypto CryptoKey handle in the browser's IndexedDB
 * so subsequent unlocks on this trusted browser can verify via 6-digit Authenticator
 * OTP directly without re-entering Master Password + Secret Key.
 */
export async function saveTrustedDeviceAuk(
  userId: string,
  workspaceId: string,
  aukKey: CryptoKey
): Promise<boolean> {
  if (!userId || !aukKey || aukKey.extractable) return false;
  const db = await openDeviceKeyDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredDeviceKeyRecord = {
        id: getStorageKey(userId, workspaceId),
        aukKey,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadTrustedDeviceAuk(
  userId: string,
  workspaceId: string
): Promise<CryptoKey | null> {
  if (!userId) return null;
  const db = await openDeviceKeyDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(getStorageKey(userId, workspaceId));
      req.onsuccess = () => {
        const rec = req.result as StoredDeviceKeyRecord | undefined;
        db.close();
        if (rec?.aukKey && typeof rec.aukKey === 'object' && rec.aukKey.type === 'secret') {
          resolve(rec.aukKey);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearTrustedDeviceAuk(
  userId: string,
  workspaceId: string
): Promise<void> {
  if (!userId) return;
  const db = await openDeviceKeyDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(getStorageKey(userId, workspaceId));
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
