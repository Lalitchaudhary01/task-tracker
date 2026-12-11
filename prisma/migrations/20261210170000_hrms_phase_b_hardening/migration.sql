-- AlterTable
ALTER TABLE "EmployeeBiometric" ADD COLUMN     "consentAccepted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "consentAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "consentPolicyVersion" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "consentWithdrawnAt" TIMESTAMP(3),
ADD COLUMN     "descriptorsEncrypted" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "encryptionKeyVersion" TEXT NOT NULL DEFAULT 'v1',
ADD COLUMN     "snapshotChecksum" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "snapshotMimeType" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "snapshotSizeBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "snapshotStorageKey" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "snapshotStorageProvider" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "HrmsPolicySettings_updatedById_idx" ON "HrmsPolicySettings"("updatedById");

-- CreateIndex
CREATE INDEX "EmployeeBiometric_workspaceId_consentAccepted_idx" ON "EmployeeBiometric"("workspaceId", "consentAccepted");

-- AddForeignKey
ALTER TABLE "HrmsPolicySettings" ADD CONSTRAINT "HrmsPolicySettings_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrectionRequest" ADD CONSTRAINT "AttendanceCorrectionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

