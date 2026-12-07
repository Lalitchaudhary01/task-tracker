import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AUTH_USER_SELECT, type AuthUserDbRow } from '@/lib/rbac';

export type AuthDbClient = Prisma.TransactionClient | typeof prisma;

export const AUTH_LOGIN_USER_SELECT = {
  ...AUTH_USER_SELECT,
  passwordHash: true,
} satisfies Prisma.UserSelect;

export type AuthLoginUserRow = Prisma.UserGetPayload<{
  select: typeof AUTH_LOGIN_USER_SELECT;
}>;

export async function hasAnyWorkspaceUsers(
  db: AuthDbClient = prisma
): Promise<boolean> {
  const row = await db.user.findFirst({ select: { id: true } });
  return Boolean(row);
}

export async function findUserForLoginByEmail(
  email: string,
  db: AuthDbClient = prisma
): Promise<AuthLoginUserRow | null> {
  return db.user.findUnique({
    where: { email },
    select: AUTH_LOGIN_USER_SELECT,
  });
}

export async function findUserIdByEmail(
  email: string,
  db: AuthDbClient = prisma
): Promise<{ id: string } | null> {
  return db.user.findUnique({
    where: { email },
    select: { id: true },
  });
}

export async function findRoleIdByName(
  name: string,
  db: AuthDbClient = prisma
): Promise<{ id: string } | null> {
  return db.role.findUnique({
    where: { name },
    select: { id: true },
  });
}

export async function findDepartmentByName(
  name: string,
  db: AuthDbClient = prisma
): Promise<{ id: string; name: string } | null> {
  return db.department.findUnique({
    where: { name },
    select: { id: true, name: true },
  });
}

export async function createWorkspaceUser(
  data: Prisma.UserUncheckedCreateInput,
  db: AuthDbClient = prisma
): Promise<AuthUserDbRow> {
  return db.user.create({
    data,
    select: AUTH_USER_SELECT,
  });
}

export async function runSerializableAuthTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(fn, { isolationLevel: 'Serializable' });
}
