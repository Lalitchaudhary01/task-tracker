-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE', 'HOLIDAY', 'WEEKEND');

-- CreateEnum
CREATE TYPE "AttendanceCheckInMethod" AS ENUM ('BIOMETRIC', 'GEO_ONLY', 'MANUAL', 'ADMIN_MARKED');

-- CreateEnum
CREATE TYPE "AttendanceCorrectionStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('CL', 'SL', 'EL', 'LOP', 'COMP_OFF');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HolidayType" AS ENUM ('PUBLIC', 'COMPANY', 'OPTIONAL', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "CompanyEventType" AS ENUM ('MEETING', 'WORKSHOP', 'CELEBRATION', 'TRAINING', 'TOWN_HALL', 'OTHER');

-- CreateEnum
CREATE TYPE "HrAnnouncementPriority" AS ENUM ('NORMAL', 'IMPORTANT', 'URGENT');

-- CreateTable
CREATE TABLE "HrmsPolicySettings" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "officeName" TEXT NOT NULL DEFAULT 'ArthoVista HQ',
    "officeLatitude" DOUBLE PRECISION NOT NULL DEFAULT 28.6126546,
    "officeLongitude" DOUBLE PRECISION NOT NULL DEFAULT 77.3660593,
    "geofenceRadiusMeters" INTEGER NOT NULL DEFAULT 150,
    "enforceGeofence" BOOLEAN NOT NULL DEFAULT true,
    "requireFaceVerification" BOOLEAN NOT NULL DEFAULT true,
    "shiftStartTime" TEXT NOT NULL DEFAULT '09:30',
    "shiftEndTime" TEXT NOT NULL DEFAULT '18:30',
    "lateGraceMinutes" INTEGER NOT NULL DEFAULT 30,
    "requiredDailyHours" DOUBLE PRECISION NOT NULL DEFAULT 8,
    "halfDayHoursThreshold" DOUBLE PRECISION NOT NULL DEFAULT 4,
    "workingDaysCsv" TEXT NOT NULL DEFAULT 'MON,TUE,WED,THU,FRI,SAT',
    "defaultClQuota" INTEGER NOT NULL DEFAULT 12,
    "defaultSlQuota" INTEGER NOT NULL DEFAULT 10,
    "defaultElQuota" INTEGER NOT NULL DEFAULT 15,
    "defaultCompOffQuota" INTEGER NOT NULL DEFAULT 0,
    "faceMatchThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HrmsPolicySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeBiometric" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "enrolledById" TEXT,
    "descriptorsJson" TEXT NOT NULL DEFAULT '[]',
    "descriptorCount" INTEGER NOT NULL DEFAULT 0,
    "modelVersion" TEXT NOT NULL DEFAULT 'vladmandic-face-api-128d',
    "referenceSnapshotUrl" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeBiometric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "checkInTime" TIMESTAMP(3),
    "checkOutTime" TIMESTAMP(3),
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "workHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "overtimeHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "lateByMinutes" INTEGER NOT NULL DEFAULT 0,
    "checkInMethod" "AttendanceCheckInMethod" NOT NULL DEFAULT 'GEO_ONLY',
    "checkInLat" DOUBLE PRECISION,
    "checkInLng" DOUBLE PRECISION,
    "checkInDistanceMeters" DOUBLE PRECISION,
    "geoVerified" BOOLEAN NOT NULL DEFAULT false,
    "checkOutLat" DOUBLE PRECISION,
    "checkOutLng" DOUBLE PRECISION,
    "faceMatched" BOOLEAN NOT NULL DEFAULT false,
    "faceDistance" DOUBLE PRECISION,
    "livenessSignalSummary" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "correctionStatus" "AttendanceCorrectionStatus" NOT NULL DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceCorrectionRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "attendanceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestedCheckIn" TIMESTAMP(3),
    "requestedCheckOut" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "status" "AttendanceCorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewComment" TEXT NOT NULL DEFAULT '',
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttendanceCorrectionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveBalance" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "clTotal" DOUBLE PRECISION NOT NULL DEFAULT 12,
    "clUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "slTotal" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "slUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elTotal" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "elUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "compOffTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "compOffUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lopUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "leaveType" "LeaveType" NOT NULL,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "toDate" TIMESTAMP(3) NOT NULL,
    "fromDateKey" TEXT NOT NULL,
    "toDateKey" TEXT NOT NULL,
    "totalDays" DOUBLE PRECISION NOT NULL,
    "isHalfDay" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewComment" TEXT NOT NULL DEFAULT '',
    "reviewedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dateKey" TEXT NOT NULL,
    "type" "HolidayType" NOT NULL DEFAULT 'PUBLIC',
    "description" TEXT NOT NULL DEFAULT '',
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "eventType" "CompanyEventType" NOT NULL DEFAULT 'MEETING',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "startDateKey" TEXT NOT NULL,
    "isAllDay" BOOLEAN NOT NULL DEFAULT false,
    "location" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HrAnnouncement" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "priority" "HrAnnouncementPriority" NOT NULL DEFAULT 'NORMAL',
    "targetRole" TEXT NOT NULL DEFAULT 'ALL',
    "targetDepartmentId" TEXT,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HrAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HrAnnouncementRead" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default',
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HrAnnouncementRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HrmsPolicySettings_workspaceId_key" ON "HrmsPolicySettings"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeBiometric_userId_key" ON "EmployeeBiometric"("userId");

-- CreateIndex
CREATE INDEX "EmployeeBiometric_workspaceId_isActive_idx" ON "EmployeeBiometric"("workspaceId", "isActive");

-- CreateIndex
CREATE INDEX "AttendanceRecord_workspaceId_dateKey_idx" ON "AttendanceRecord"("workspaceId", "dateKey");

-- CreateIndex
CREATE INDEX "AttendanceRecord_userId_dateKey_idx" ON "AttendanceRecord"("userId", "dateKey");

-- CreateIndex
CREATE INDEX "AttendanceRecord_workspaceId_status_dateKey_idx" ON "AttendanceRecord"("workspaceId", "status", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_workspaceId_userId_dateKey_key" ON "AttendanceRecord"("workspaceId", "userId", "dateKey");

-- CreateIndex
CREATE INDEX "AttendanceCorrectionRequest_workspaceId_status_createdAt_idx" ON "AttendanceCorrectionRequest"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "AttendanceCorrectionRequest_attendanceId_idx" ON "AttendanceCorrectionRequest"("attendanceId");

-- CreateIndex
CREATE INDEX "AttendanceCorrectionRequest_userId_status_idx" ON "AttendanceCorrectionRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "LeaveBalance_workspaceId_year_idx" ON "LeaveBalance"("workspaceId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "LeaveBalance_workspaceId_userId_year_key" ON "LeaveBalance"("workspaceId", "userId", "year");

-- CreateIndex
CREATE INDEX "LeaveRequest_workspaceId_status_createdAt_idx" ON "LeaveRequest"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "LeaveRequest_userId_status_idx" ON "LeaveRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_workspaceId_fromDateKey_toDateKey_idx" ON "LeaveRequest"("workspaceId", "fromDateKey", "toDateKey");

-- CreateIndex
CREATE INDEX "Holiday_workspaceId_dateKey_idx" ON "Holiday"("workspaceId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_workspaceId_dateKey_name_key" ON "Holiday"("workspaceId", "dateKey", "name");

-- CreateIndex
CREATE INDEX "CompanyEvent_workspaceId_startDateKey_idx" ON "CompanyEvent"("workspaceId", "startDateKey");

-- CreateIndex
CREATE INDEX "CompanyEvent_workspaceId_eventType_idx" ON "CompanyEvent"("workspaceId", "eventType");

-- CreateIndex
CREATE INDEX "HrAnnouncement_workspaceId_isArchived_createdAt_idx" ON "HrAnnouncement"("workspaceId", "isArchived", "createdAt");

-- CreateIndex
CREATE INDEX "HrAnnouncement_workspaceId_targetDepartmentId_idx" ON "HrAnnouncement"("workspaceId", "targetDepartmentId");

-- CreateIndex
CREATE INDEX "HrAnnouncementRead_workspaceId_userId_idx" ON "HrAnnouncementRead"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "HrAnnouncementRead_announcementId_userId_key" ON "HrAnnouncementRead"("announcementId", "userId");

-- AddForeignKey
ALTER TABLE "EmployeeBiometric" ADD CONSTRAINT "EmployeeBiometric_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeBiometric" ADD CONSTRAINT "EmployeeBiometric_enrolledById_fkey" FOREIGN KEY ("enrolledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrectionRequest" ADD CONSTRAINT "AttendanceCorrectionRequest_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "AttendanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrectionRequest" ADD CONSTRAINT "AttendanceCorrectionRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveBalance" ADD CONSTRAINT "LeaveBalance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Holiday" ADD CONSTRAINT "Holiday_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyEvent" ADD CONSTRAINT "CompanyEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrAnnouncement" ADD CONSTRAINT "HrAnnouncement_targetDepartmentId_fkey" FOREIGN KEY ("targetDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrAnnouncement" ADD CONSTRAINT "HrAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrAnnouncementRead" ADD CONSTRAINT "HrAnnouncementRead_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "HrAnnouncement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrAnnouncementRead" ADD CONSTRAINT "HrAnnouncementRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

