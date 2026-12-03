import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const existingPrisma = globalForPrisma.prisma;
const hasCurrentModels = Boolean(
  existingPrisma &&
    'passwordEntry' in existingPrisma &&
    'vaultAccount' in existingPrisma &&
    'vaultItem' in existingPrisma &&
    'vaultShare' in existingPrisma &&
    'vaultItemVersion' in existingPrisma &&
    'vaultRecoveryKey' in existingPrisma &&
    'vaultDevice' in existingPrisma &&
    'driveClient' in existingPrisma &&
    'driveFolder' in existingPrisma &&
    'driveDocument' in existingPrisma &&
    'driveSharedDrive' in existingPrisma &&
    'driveFolderPermission' in existingPrisma &&
    'driveAccessRequest' in existingPrisma &&
    'driveActivityLog' in existingPrisma &&
    'driveSecurityFinding' in existingPrisma
);

if (existingPrisma && !hasCurrentModels) {
  void existingPrisma.$disconnect().catch(() => {});
}

export const prisma =
  (hasCurrentModels ? existingPrisma : undefined) ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

