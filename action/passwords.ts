'use server';

import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/password';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import {
  clearVaultUnlockCookie,
  decryptVaultSecret,
  encryptVaultSecret,
  getVaultUnlockExpiryForUser,
  setVaultUnlockCookie,
} from '@/lib/vault';
import type { ActionResult, PasswordCategory, PasswordVaultEntry } from '@/types';

const ALLOWED_CATEGORIES: PasswordCategory[] = [
  'Work',
  'Cloud & Dev',
  'Finance',
  'Social',
  'Personal',
  'Other',
];

function normalizeCategory(raw?: string): PasswordCategory {
  if (raw && ALLOWED_CATEGORIES.includes(raw as PasswordCategory)) {
    return raw as PasswordCategory;
  }
  return 'Work';
}

interface RawPasswordEntryRow {
  id: string;
  userId?: string;
  title: string;
  username: string;
  url: string;
  category: string;
  encryptedPassword: string;
  iv: string;
  authTag: string;
  notes: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function serializeVaultEntry(row: RawPasswordEntryRow): PasswordVaultEntry {
  return {
    id: row.id,
    title: row.title,
    username: row.username,
    url: row.url,
    category: normalizeCategory(row.category),
    password: decryptVaultSecret({
      encryptedPassword: row.encryptedPassword,
      iv: row.iv,
      authTag: row.authTag,
    }),
    notes: row.notes,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

// Supports an already-running `next dev` process whose cached @prisma/client predates `prisma generate`.
function hasPasswordEntryDelegate(): boolean {
  return Boolean((prisma as unknown as { passwordEntry?: unknown }).passwordEntry);
}

async function countUserEntries(userId: string): Promise<number> {
  if (hasPasswordEntryDelegate()) {
    return prisma.passwordEntry.count({ where: { userId } });
  }
  const rows = await prisma.$queryRaw<Array<{ count: bigint | number }>>`
    SELECT COUNT(*)::int AS count FROM "PasswordEntry" WHERE "userId" = ${userId}
  `;
  return Number(rows[0]?.count ?? 0);
}

async function findUserEntries(userId: string): Promise<RawPasswordEntryRow[]> {
  if (hasPasswordEntryDelegate()) {
    return prisma.passwordEntry.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
  }
  return prisma.$queryRaw<RawPasswordEntryRow[]>`
    SELECT "id", "userId", "title", "username", "url", "category",
           "encryptedPassword", "iv", "authTag", "notes", "createdAt", "updatedAt"
    FROM "PasswordEntry"
    WHERE "userId" = ${userId}
    ORDER BY "updatedAt" DESC
  `;
}

async function findOwnedEntry(id: string, userId: string): Promise<RawPasswordEntryRow | null> {
  if (hasPasswordEntryDelegate()) {
    const existing = await prisma.passwordEntry.findUnique({ where: { id } });
    return existing && existing.userId === userId ? existing : null;
  }
  const rows = await prisma.$queryRaw<RawPasswordEntryRow[]>`
    SELECT "id", "userId", "title", "username", "url", "category",
           "encryptedPassword", "iv", "authTag", "notes", "createdAt", "updatedAt"
    FROM "PasswordEntry"
    WHERE "id" = ${id} AND "userId" = ${userId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function insertUserEntry(data: {
  userId: string;
  title: string;
  username: string;
  url: string;
  category: PasswordCategory;
  encryptedPassword: string;
  iv: string;
  authTag: string;
  notes: string;
}): Promise<RawPasswordEntryRow> {
  if (hasPasswordEntryDelegate()) {
    return prisma.passwordEntry.create({ data });
  }
  const id = `pw_${randomUUID().replace(/-/g, '')}`;
  const now = new Date();
  const rows = await prisma.$queryRaw<RawPasswordEntryRow[]>`
    INSERT INTO "PasswordEntry" (
      "id", "userId", "title", "username", "url", "category",
      "encryptedPassword", "iv", "authTag", "notes", "createdAt", "updatedAt"
    )
    VALUES (
      ${id}, ${data.userId}, ${data.title}, ${data.username}, ${data.url}, ${data.category},
      ${data.encryptedPassword}, ${data.iv}, ${data.authTag}, ${data.notes}, ${now}, ${now}
    )
    RETURNING "id", "userId", "title", "username", "url", "category",
              "encryptedPassword", "iv", "authTag", "notes", "createdAt", "updatedAt"
  `;
  return rows[0];
}

async function updateOwnedEntry(
  id: string,
  userId: string,
  data: {
    title: string;
    username: string;
    url: string;
    category: PasswordCategory;
    encryptedPassword: string;
    iv: string;
    authTag: string;
    notes: string;
  }
): Promise<RawPasswordEntryRow> {
  if (hasPasswordEntryDelegate()) {
    return prisma.passwordEntry.update({
      where: { id },
      data,
    });
  }
  const now = new Date();
  const rows = await prisma.$queryRaw<RawPasswordEntryRow[]>`
    UPDATE "PasswordEntry"
    SET "title" = ${data.title},
        "username" = ${data.username},
        "url" = ${data.url},
        "category" = ${data.category},
        "encryptedPassword" = ${data.encryptedPassword},
        "iv" = ${data.iv},
        "authTag" = ${data.authTag},
        "notes" = ${data.notes},
        "updatedAt" = ${now}
    WHERE "id" = ${id} AND "userId" = ${userId}
    RETURNING "id", "userId", "title", "username", "url", "category",
              "encryptedPassword", "iv", "authTag", "notes", "createdAt", "updatedAt"
  `;
  return rows[0];
}

async function deleteOwnedEntry(id: string, userId: string): Promise<void> {
  if (hasPasswordEntryDelegate()) {
    await prisma.passwordEntry.delete({ where: { id } });
    return;
  }
  await prisma.$executeRaw`
    DELETE FROM "PasswordEntry" WHERE "id" = ${id} AND "userId" = ${userId}
  `;
}

export interface PasswordVaultState {
  unlocked: boolean;
  expiresAt: number | null;
  entryCount: number;
  entries: PasswordVaultEntry[];
}

export async function getPasswordVaultStateAction(): Promise<ActionResult<PasswordVaultState>> {
  try {
    const user = await requireAuth();
    const [expiresAt, entryCount] = await Promise.all([
      getVaultUnlockExpiryForUser(user.id),
      countUserEntries(user.id),
    ]);

    if (!expiresAt) {
      return {
        ok: true,
        data: {
          unlocked: false,
          expiresAt: null,
          entryCount,
          entries: [],
        },
      };
    }

    const rows = await findUserEntries(user.id);

    return {
      ok: true,
      data: {
        unlocked: true,
        expiresAt,
        entryCount: rows.length,
        entries: rows.map(serializeVaultEntry),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load password vault.'),
    };
  }
}

export async function unlockPasswordVaultAction(input: {
  password: string;
}): Promise<ActionResult<PasswordVaultState>> {
  try {
    const user = await requireAuth();
    const password = input.password ?? '';
    if (!password) {
      return { ok: false, error: 'Please enter your account password to unlock your vault.' };
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, status: true, passwordHash: true },
    });

    if (!dbUser || dbUser.status !== 'ACTIVE' || !verifyPassword(password, dbUser.passwordHash)) {
      return { ok: false, error: 'Incorrect account password. Please verify your credentials.' };
    }

    const expiresAt = await setVaultUnlockCookie(user.id);
    const rows = await findUserEntries(user.id);

    return {
      ok: true,
      data: {
        unlocked: true,
        expiresAt,
        entryCount: rows.length,
        entries: rows.map(serializeVaultEntry),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to unlock password vault.'),
    };
  }
}

export async function lockPasswordVaultAction(): Promise<ActionResult> {
  try {
    await requireAuth();
    await clearVaultUnlockCookie();
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to lock password vault.'),
    };
  }
}

export interface PasswordEntryInput {
  title: string;
  username?: string;
  url?: string;
  category?: string;
  password: string;
  notes?: string;
}

export async function createPasswordEntryAction(
  input: PasswordEntryInput
): Promise<ActionResult<{ entry: PasswordVaultEntry; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const unlockExp = await getVaultUnlockExpiryForUser(user.id);
    if (!unlockExp) {
      return { ok: false, error: 'Vault is locked. Please verify your account password first.' };
    }

    const title = input.title.trim();
    const password = input.password ?? '';
    if (!title) {
      return { ok: false, error: 'Title is required.' };
    }
    if (!password) {
      return { ok: false, error: 'Password is required.' };
    }

    const encrypted = encryptVaultSecret(password);
    const [created, nextExp] = await Promise.all([
      insertUserEntry({
        userId: user.id,
        title,
        username: input.username?.trim() ?? '',
        url: input.url?.trim() ?? '',
        category: normalizeCategory(input.category),
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        notes: input.notes?.trim() ?? '',
      }),
      setVaultUnlockCookie(user.id),
    ]);

    return {
      ok: true,
      data: {
        entry: serializeVaultEntry(created),
        expiresAt: nextExp,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to save password entry.'),
    };
  }
}

export async function updatePasswordEntryAction(
  id: string,
  input: PasswordEntryInput
): Promise<ActionResult<{ entry: PasswordVaultEntry; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const unlockExp = await getVaultUnlockExpiryForUser(user.id);
    if (!unlockExp) {
      return { ok: false, error: 'Vault is locked. Please verify your account password first.' };
    }

    const existing = await findOwnedEntry(id, user.id);
    if (!existing) {
      return { ok: false, error: 'Password entry not found.' };
    }

    const title = input.title.trim();
    const password = input.password ?? '';
    if (!title) {
      return { ok: false, error: 'Title is required.' };
    }
    if (!password) {
      return { ok: false, error: 'Password is required.' };
    }

    const encrypted = encryptVaultSecret(password);
    const [updated, nextExp] = await Promise.all([
      updateOwnedEntry(id, user.id, {
        title,
        username: input.username?.trim() ?? '',
        url: input.url?.trim() ?? '',
        category: normalizeCategory(input.category),
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        notes: input.notes?.trim() ?? '',
      }),
      setVaultUnlockCookie(user.id),
    ]);

    return {
      ok: true,
      data: {
        entry: serializeVaultEntry(updated),
        expiresAt: nextExp,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update password entry.'),
    };
  }
}

export async function deletePasswordEntryAction(
  id: string
): Promise<ActionResult<{ expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const unlockExp = await getVaultUnlockExpiryForUser(user.id);
    if (!unlockExp) {
      return { ok: false, error: 'Vault is locked. Please verify your account password first.' };
    }

    const existing = await findOwnedEntry(id, user.id);
    if (!existing) {
      return { ok: false, error: 'Password entry not found.' };
    }

    const [, nextExp] = await Promise.all([
      deleteOwnedEntry(id, user.id),
      setVaultUnlockCookie(user.id),
    ]);

    return { ok: true, data: { expiresAt: nextExp } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete password entry.'),
    };
  }
}
