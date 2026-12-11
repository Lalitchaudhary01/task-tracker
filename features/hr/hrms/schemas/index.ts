import { z } from 'zod';

const dateKeyRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeHhMmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const descriptorSchema = z
  .array(z.number().finite().min(-10).max(10))
  .length(128, 'Face descriptor must contain exactly 128 finite values.');

export const livenessTelemetrySchema = z
  .object({
    framesAnalyzed: z.number().int().min(0).max(5000),
    motionScore: z.number().finite().min(0).max(100),
    challengeType: z.enum(['SMILE_OR_TURN', 'NONE']),
    challengeObserved: z.boolean(),
    clientConfidence: z.number().finite().min(0).max(1).optional(),
  })
  .optional();

export const checkInSchema = z.object({
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  descriptor: descriptorSchema.nullable().optional(),
  livenessTelemetry: livenessTelemetrySchema,
  notes: z.string().trim().max(500).optional(),
});

export const checkOutSchema = z.object({
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  descriptor: descriptorSchema.nullable().optional(),
  livenessTelemetry: livenessTelemetrySchema,
  notes: z.string().trim().max(500).optional(),
});

export const submitAttendanceCorrectionSchema = z.object({
  attendanceId: z.string().trim().min(1),
  requestedCheckInTime: z.string().regex(timeHhMmRegex, 'Use HH:MM 24h format').optional().nullable(),
  requestedCheckOutTime: z.string().regex(timeHhMmRegex, 'Use HH:MM 24h format').optional().nullable(),
  reason: z.string().trim().min(5, 'Please provide at least 5 characters for correction reason.').max(600),
});

export const reviewAttendanceCorrectionSchema = z.object({
  correctionId: z.string().trim().min(1),
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewComment: z.string().trim().max(500).optional(),
});

export const adminMarkAttendanceSchema = z
  .object({
    userId: z.string().trim().min(1),
    dateKey: z.string().regex(dateKeyRegex, 'Date must be YYYY-MM-DD'),
    status: z.enum([
      'PRESENT',
      'LATE',
      'HALF_DAY',
      'ABSENT',
      'ON_LEAVE',
      'HOLIDAY',
      'WEEKEND',
    ]),
    checkInTime: z.string().regex(timeHhMmRegex).optional().nullable(),
    checkOutTime: z.string().regex(timeHhMmRegex).optional().nullable(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.status === 'PRESENT' || val.status === 'LATE') && !val.checkInTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkInTime'],
        message: `Check-in time is required when marking ${val.status}.`,
      });
    }
    if (val.checkOutTime && !val.checkInTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkOutTime'],
        message: 'Check-in time must be provided when check-out time is specified.',
      });
    }
    if (val.checkInTime && val.checkOutTime && val.checkOutTime <= val.checkInTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkOutTime'],
        message: 'Check-out time must be later than check-in time.',
      });
    }
  });

export const enrollBiometricSchema = z.object({
  targetUserId: z.string().trim().min(1),
  descriptors: z.array(descriptorSchema).min(1, 'At least 1 face descriptor is required.').max(5),
  referenceSnapshotDataUrl: z
    .string()
    .max(600_000, 'Reference snapshot exceeds 600 KB limit.')
    .refine(
      (val) => !val || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/png;base64,'),
      'Snapshot must be a JPEG or PNG data URL.'
    )
    .optional(),
});

export const selfEnrollFirstTimeSchema = z.object({
  acceptConsent: z.literal(true, {
    message: 'Biometric privacy consent must be accepted before registering your face.',
  }),
  descriptors: z
    .array(descriptorSchema)
    .min(3, 'Please capture at least 3 live face frames.')
    .max(5),
  referenceSnapshotDataUrl: z
    .string()
    .max(600_000, 'Reference snapshot exceeds 600 KB limit.')
    .refine(
      (val) => !val || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/png;base64,'),
      'Snapshot must be a JPEG or PNG data URL.'
    )
    .optional(),
});

export const updateHrmsPolicySchema = z.object({
  officeName: z.string().trim().min(2).max(120),
  officeLatitude: z.number().finite().min(-90).max(90),
  officeLongitude: z.number().finite().min(-180).max(180),
  geofenceRadiusMeters: z.number().int().min(20).max(50000),
  enforceGeofence: z.boolean(),
  requireFaceVerification: z.boolean(),
  shiftStartTime: z.string().regex(timeHhMmRegex, 'Shift start must be HH:MM'),
  shiftEndTime: z.string().regex(timeHhMmRegex, 'Shift end must be HH:MM'),
  lateGraceMinutes: z.number().int().min(0).max(180),
  requiredDailyHours: z.number().finite().min(1).max(16),
  halfDayHoursThreshold: z.number().finite().min(0.5).max(12),
  workingDaysCsv: z.string().trim().min(3).max(60),
  defaultClQuota: z.number().int().min(0).max(90),
  defaultSlQuota: z.number().int().min(0).max(90),
  defaultElQuota: z.number().int().min(0).max(90),
  defaultCompOffQuota: z.number().int().min(0).max(90),
  faceMatchThreshold: z.number().finite().min(0.2).max(0.75),
});

export const applyLeaveSchema = z.object({
  leaveType: z.enum(['CL', 'SL', 'EL', 'LOP', 'COMP_OFF']),
  fromDateKey: z.string().regex(dateKeyRegex, 'From date must be YYYY-MM-DD'),
  toDateKey: z.string().regex(dateKeyRegex, 'To date must be YYYY-MM-DD'),
  isHalfDay: z.boolean().optional().default(false),
  reason: z.string().trim().min(5, 'Reason must be at least 5 characters.').max(1000),
});

export const reviewLeaveSchema = z.object({
  leaveId: z.string().trim().min(1),
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewComment: z.string().trim().max(500).optional(),
});

export const updateLeaveBalanceSchema = z.object({
  userId: z.string().trim().min(1),
  year: z.number().int().min(2020).max(2100),
  clTotal: z.number().finite().min(0).max(120),
  slTotal: z.number().finite().min(0).max(120),
  elTotal: z.number().finite().min(0).max(120),
  compOffTotal: z.number().finite().min(0).max(120),
});

export const upsertHolidaySchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(2, 'Holiday name is required.').max(120),
  dateKey: z.string().regex(dateKeyRegex, 'Date must be YYYY-MM-DD'),
  type: z.enum(['PUBLIC', 'COMPANY', 'OPTIONAL', 'RESTRICTED']),
  description: z.string().trim().max(500).optional().default(''),
  isOptional: z.boolean().optional().default(false),
});

export const upsertCompanyEventSchema = z
  .object({
    id: z.string().trim().optional(),
    title: z.string().trim().min(2, 'Event title is required.').max(160),
    description: z.string().trim().max(1000).optional().default(''),
    eventType: z.enum([
      'MEETING',
      'WORKSHOP',
      'CELEBRATION',
      'TRAINING',
      'TOWN_HALL',
      'OTHER',
    ]),
    startDateKey: z.string().regex(dateKeyRegex, 'Start date must be YYYY-MM-DD'),
    startTime: z.string().regex(timeHhMmRegex).optional().default('10:00'),
    endDateKey: z.string().regex(dateKeyRegex).optional().nullable(),
    endTime: z.string().regex(timeHhMmRegex).optional().nullable(),
    isAllDay: z.boolean().optional().default(false),
    location: z.string().trim().max(200).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.endDateKey && val.endDateKey < val.startDateKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDateKey'],
        message: 'Event end date must be on or after start date.',
      });
    }
    if (
      !val.isAllDay &&
      val.endDateKey === val.startDateKey &&
      val.startTime &&
      val.endTime &&
      val.endTime <= val.startTime
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'End time must be later than start time for same-day events.',
      });
    }
  });

export const upsertAnnouncementSchema = z.object({
  id: z.string().trim().optional(),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(180),
  content: z.string().trim().min(5, 'Announcement content is required.').max(5000),
  priority: z.enum(['NORMAL', 'IMPORTANT', 'URGENT']),
  targetRole: z.enum(['ALL', 'EMPLOYEE', 'TEAM_LEAD', 'MANAGER', 'ADMIN']).default('ALL'),
  targetDepartmentId: z.string().trim().nullable().optional(),
  isPinned: z.boolean().optional().default(false),
  expiresAtDateKey: z.string().regex(dateKeyRegex).nullable().optional(),
});
