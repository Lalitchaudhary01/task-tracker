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
    'driveSecurityFinding' in existingPrisma &&
    'financeProfile' in existingPrisma &&
    'financeModuleAccess' in existingPrisma &&
    'paymentSchedule' in existingPrisma &&
    'paymentInstallment' in existingPrisma &&
    'manualPaymentRecord' in existingPrisma &&
    'financePaymentLink' in existingPrisma &&
    'paymentTransaction' in existingPrisma &&
    'paymentWebhookEvent' in existingPrisma &&
    'paymentRefund' in existingPrisma &&
    'paymentReconciliationIssue' in existingPrisma &&
    'projectMilestone' in existingPrisma &&
    'milestoneInstallmentMap' in existingPrisma &&
    'milestoneReleaseHistory' in existingPrisma &&
    'financeReminderSettings' in existingPrisma &&
    'clientCommunicationPreference' in existingPrisma &&
    'financeReminderRule' in existingPrisma &&
    'financeReminderJob' in existingPrisma &&
    'financeReminderDelivery' in existingPrisma &&
    'financeCollectionActivity' in existingPrisma &&
    'financeContractTemplate' in existingPrisma &&
    'financeContract' in existingPrisma &&
    'financeContractVersion' in existingPrisma &&
    'financeContractHistory' in existingPrisma &&
    'employeeDocument' in existingPrisma &&
    'offboardingCase' in existingPrisma &&
    'employeeOnboarding' in existingPrisma &&
    'trainingCourse' in existingPrisma &&
    'userTotpSecurity' in existingPrisma &&
    'userTotpRecoveryCode' in existingPrisma &&
    'vaultTotpChallenge' in existingPrisma &&
    'userNotificationPreference' in existingPrisma &&
    'notificationTemplate' in existingPrisma
);

if (existingPrisma && !hasCurrentModels) {
  void existingPrisma.$disconnect().catch(() => {});
}

export const prisma =
  (hasCurrentModels ? existingPrisma : undefined) ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

globalForPrisma.prisma = prisma;

