import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateDistanceMeters,
  verifyGeofence,
} from '../utils/haversine';
import {
  euclideanDistance,
  matchFaceDescriptors,
  normalizeDescriptor,
} from '../utils/faceMatcher';
import {
  ClientAntiSpoofDetector,
  summarizeClientLivenessTelemetry,
} from '../utils/antiSpoofing';
import {
  calculateInclusiveLeaveDays,
  calculateLeaveBreakdown,
  computeCheckoutMetrics,
  countWorkingDaysInMonth,
  evaluateCheckInLateness,
  parseIstDateTime,
  parseZonedDateTime,
} from '../utils/dateTime';
import { buildExcelSpreadsheetXml, buildUtf8Csv } from '../utils/csvExport';
import {
  assertHrModulePermission,
  canUserApproveHrLeavesWorkspaceWide,
  canUserViewHrLeavesWorkspaceWide,
  isDirectManagerUser,
} from '../utils/authorization';
import {
  applyLeaveSchema,
  checkInSchema,
  enrollBiometricSchema,
  updateHrmsPolicySchema,
} from '../schemas';
import {
  DEFAULT_ADMIN_PERMISSION_KEYS,
  HR_PERMISSION_KEYS,
} from '@/lib/permissions-catalog';
import type { HrAccessContextDTO, HrPermissionKey } from '@/features/hr/types';
import { validateAndVerifyGeofence } from '../services/attendance/attendance.service';
import {
  assertLeaveCancellable,
  assertLeaveQuotaSufficient,
  shouldPreserveAttendanceRecordOnLeaveApproval,
} from '../services/leave/leave.service';

const HRMS_ROOT = path.resolve(process.cwd(), 'features/hr/hrms');

function makeContext(
  grantedPermissions: HrPermissionKey[],
  isMainAdmin = false
): HrAccessContextDTO {
  return {
    userId: 'user_1',
    userName: 'Tester',
    userEmail: 'tester@example.com',
    userInitials: 'TE',
    avatarColor: '#635BDB',
    systemRole: isMainAdmin ? 'ADMIN' : 'HR',
    isMainAdmin,
    workspaceId: 'default',
    workspaceName: 'ArthoVista',
    grantedPermissions,
    canViewHr: grantedPermissions.includes('hr.view'),
    canManageEmployees: false,
    canManageDepartments: false,
    canManageTeams: false,
    canViewDocuments: false,
    canUploadDocuments: false,
    canVerifyDocuments: false,
    canArchiveDocuments: false,
    canManageDocuments: false,
    canViewOffboarding: false,
    canCreateOffboarding: false,
    canManageOffboarding: false,
    canApproveOffboarding: false,
    canCompleteOffboarding: false,
    canViewOnboarding: false,
    canManageOnboarding: false,
    canAssignOnboarding: false,
    canCompleteOnboarding: false,
    canViewTraining: false,
    canManageTraining: false,
    canAssignTraining: false,
    canCompleteTraining: false,
  };
}

test('Haversine distance, check-in, and strict check-out geofence verification (HIGH-05)', () => {
  const zero = calculateDistanceMeters(28.6126546, 77.3660593, 28.6126546, 77.3660593);
  assert.equal(zero, 0);

  const nearby = verifyGeofence({
    employeeLat: 28.6129,
    employeeLng: 77.3662,
    officeLat: 28.6126546,
    officeLng: 77.3660593,
    maxRadiusMeters: 150,
  });
  assert.equal(nearby.withinGeofence, true);

  // Missing GPS on check-out when enforceGeofence=true MUST reject
  assert.throws(
    () =>
      validateAndVerifyGeofence({
        enforceGeofence: true,
        latitude: null,
        longitude: null,
        officeLatitude: 28.6126546,
        officeLongitude: 77.3660593,
        geofenceRadiusMeters: 150,
        actionLabel: 'check-out',
      }),
    /Location permission is required/
  );

  // NaN / half-missing / out-of-range coordinates MUST reject
  assert.throws(
    () =>
      validateAndVerifyGeofence({
        enforceGeofence: true,
        latitude: Number.NaN,
        longitude: 77.36,
        officeLatitude: 28.6126546,
        officeLongitude: 77.3660593,
        geofenceRadiusMeters: 150,
        actionLabel: 'check-out',
      }),
    /Invalid GPS coordinates/
  );

  assert.throws(
    () =>
      validateAndVerifyGeofence({
        enforceGeofence: true,
        latitude: 120,
        longitude: 77.36,
        officeLatitude: 28.6126546,
        officeLongitude: 77.3660593,
        geofenceRadiusMeters: 150,
        actionLabel: 'check-out',
      }),
    /Invalid GPS coordinates/
  );

  // Outside geofence radius MUST reject for check-out
  assert.throws(
    () =>
      validateAndVerifyGeofence({
        enforceGeofence: true,
        latitude: 28.7041,
        longitude: 77.1025,
        officeLatitude: 28.6126546,
        officeLongitude: 77.3660593,
        geofenceRadiusMeters: 150,
        actionLabel: 'check-out',
      }),
    /Outside office geofence/
  );

  // Inside radius passes
  const passOut = validateAndVerifyGeofence({
    enforceGeofence: true,
    latitude: 28.6127,
    longitude: 77.3661,
    officeLatitude: 28.6126546,
    officeLongitude: 77.3660593,
    geofenceRadiusMeters: 150,
    actionLabel: 'check-out',
  });
  assert.equal(passOut.geoVerified, true);
});

test('RBAC module isolation & Manager direct-report scope (HIGH-01, HIGH-02)', () => {
  const onboardingOnlyCtx = makeContext(['hr.view', 'hr.onboarding.view']);
  assert.throws(
    () => assertHrModulePermission(onboardingOnlyCtx, ['hr.attendance.view', 'hr.attendance.manage']),
    /Forbidden/
  );
  assert.throws(
    () => assertHrModulePermission(onboardingOnlyCtx, ['hr.leaves.view', 'hr.leaves.approve']),
    /Forbidden/
  );
  assert.throws(
    () => assertHrModulePermission(onboardingOnlyCtx, ['hr.reports.view', 'hr.reports.export']),
    /Forbidden/
  );

  const readOnlyLeaveCtx = makeContext(['hr.view', 'hr.leaves.view']);
  assert.equal(canUserViewHrLeavesWorkspaceWide(readOnlyLeaveCtx), true);
  assert.equal(canUserApproveHrLeavesWorkspaceWide(readOnlyLeaveCtx), false);
  assert.throws(
    () => assertHrModulePermission(readOnlyLeaveCtx, 'hr.leaves.approve'),
    /Forbidden/
  );

  const adminCtx = makeContext([], true);
  assert.doesNotThrow(() => assertHrModulePermission(adminCtx, 'hr.leaves.approve'));
  assert.equal(canUserApproveHrLeavesWorkspaceWide(adminCtx), true);

  assert.equal(
    isDirectManagerUser({
      roleName: 'EMPLOYEE',
      directManagerReportIds: new Set(['emp_2']),
    }),
    true
  );
  assert.equal(
    isDirectManagerUser({
      roleName: 'EMPLOYEE',
      directManagerReportIds: new Set(),
    }),
    false
  );

  // Verify no sensitive Server Action falls back to generic `hr.view`
  for (const rel of [
    'actions/attendance/attendance.actions.ts',
    'actions/attendance/settings.actions.ts',
    'actions/attendance/reports.actions.ts',
    'actions/attendance/biometric.actions.ts',
    'actions/announcements/announcement.actions.ts',
    'actions/leave/leave.actions.ts',
  ]) {
    const src = fs.readFileSync(path.join(HRMS_ROOT, rel), 'utf8');
    assert.equal(
      src.includes("'hr.view'"),
      false,
      `Action file ${rel} must not contain generic 'hr.view' fallback`
    );
  }
});

test('Half-day boundaries, 7.9h tolerance, overtime, and inverted checkout rejection (HIGH-06, MED-05)', () => {
  const inTime = parseIstDateTime('2026-12-10', '09:30');

  // Invalid / inverted checkout MUST throw
  assert.throws(
    () =>
      computeCheckoutMetrics({
        checkInTime: inTime,
        checkOutTime: parseIstDateTime('2026-12-10', '09:15'),
        wasLate: false,
        requiredDailyHours: 8,
        halfDayHoursThreshold: 4,
      }),
    /later than check-in/
  );

  assert.throws(
    () =>
      computeCheckoutMetrics({
        checkInTime: inTime,
        checkOutTime: inTime,
        wasLate: false,
        requiredDailyHours: 8,
        halfDayHoursThreshold: 4,
      }),
    /later than check-in/
  );

  // < 4h -> ABSENT
  const belowHalf = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '12:30'), // 3h
    wasLate: false,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(belowHalf.status, 'ABSENT');
  assert.equal(belowHalf.workHours, 3);

  // === 4h -> HALF_DAY
  const exactHalf = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '13:30'), // 4h
    wasLate: false,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(exactHalf.status, 'HALF_DAY');
  assert.equal(exactHalf.workHours, 4);

  // Between half-day & full-day -> HALF_DAY
  const midDay = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '15:30'), // 6h
    wasLate: false,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(midDay.status, 'HALF_DAY');

  // 7.9h MUST NOT become HALF_DAY
  const almostFull = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '17:24'), // 7.9h
    wasLate: false,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(almostFull.workHours, 7.9);
  assert.equal(almostFull.status, 'PRESENT');
  assert.equal(almostFull.overtimeHours, 0);

  // Exact 8h -> PRESENT / LATE if late
  const exactFull = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '17:30'), // 8h
    wasLate: true,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(exactFull.status, 'LATE');
  assert.equal(exactFull.overtimeHours, 0);

  // Overtime > 8h
  const overtime = computeCheckoutMetrics({
    checkInTime: inTime,
    checkOutTime: parseIstDateTime('2026-12-10', '19:00'), // 9.5h
    wasLate: false,
    requiredDailyHours: 8,
    halfDayHoursThreshold: 4,
  });
  assert.equal(overtime.status, 'PRESENT');
  assert.equal(overtime.overtimeHours, 1.5);
});

test('Timezone-aware shift lateness & non-IST parsing (MED-06)', () => {
  const istOnTime = parseZonedDateTime('2026-12-10', '09:45', 'Asia/Kolkata');
  assert.equal(
    evaluateCheckInLateness({
      checkInTime: istOnTime,
      dateKey: '2026-12-10',
      shiftStartTime: '09:30',
      lateGraceMinutes: 30,
      timezone: 'Asia/Kolkata',
    }).isLate,
    false
  );

  const nyShiftStart = parseZonedDateTime('2026-07-10', '09:00', 'America/New_York');
  assert.equal(nyShiftStart.toISOString(), '2026-07-10T13:00:00.000Z'); // EDT (-04:00)

  const nyLate = parseZonedDateTime('2026-07-10', '09:45', 'America/New_York');
  const lateEval = evaluateCheckInLateness({
    checkInTime: nyLate,
    dateKey: '2026-07-10',
    shiftStartTime: '09:00',
    lateGraceMinutes: 30,
    timezone: 'America/New_York',
  });
  assert.equal(lateEval.isLate, true);
  assert.equal(lateEval.lateByMinutes, 15);
});

test('Leave quota overdraft, pending reservation, LOP, and elapsed cancellation rules (HIGH-03, HIGH-04)', () => {
  // Pending leaves reserve quota so second request exceeding total rejects
  assert.throws(
    () =>
      assertLeaveQuotaSufficient({
        leaveType: 'CL',
        totalEntitlement: 12,
        usedDays: 4,
        pendingDays: 6,
        requestedDays: 3,
        year: 2026,
      }),
    /Insufficient CL balance/
  );

  // Within remaining (12 - 4 - 6 = 2) passes
  assert.doesNotThrow(() =>
    assertLeaveQuotaSufficient({
      leaveType: 'CL',
      totalEntitlement: 12,
      usedDays: 4,
      pendingDays: 6,
      requestedDays: 2,
      year: 2026,
    })
  );

  // LOP bypasses quota ceiling
  assert.doesNotThrow(() =>
    assertLeaveQuotaSufficient({
      leaveType: 'LOP',
      totalEntitlement: 0,
      usedDays: 20,
      pendingDays: 10,
      requestedDays: 15,
      year: 2026,
    })
  );

  // Elapsed approved leave cannot be self-cancelled
  assert.throws(
    () =>
      assertLeaveCancellable({
        status: 'APPROVED',
        fromDateKey: '2026-12-01',
        todayKey: '2026-12-10',
        allowHrOverride: false,
      }),
    /cannot be self-cancelled/
  );

  // Same-day started approved leave cannot be self-cancelled
  assert.throws(
    () =>
      assertLeaveCancellable({
        status: 'APPROVED',
        fromDateKey: '2026-12-10',
        todayKey: '2026-12-10',
        allowHrOverride: false,
      }),
    /cannot be self-cancelled/
  );

  // Future approved leave or HR override is permitted
  assert.doesNotThrow(() =>
    assertLeaveCancellable({
      status: 'APPROVED',
      fromDateKey: '2026-12-15',
      todayKey: '2026-12-10',
      allowHrOverride: false,
    })
  );
  assert.doesNotThrow(() =>
    assertLeaveCancellable({
      status: 'APPROVED',
      fromDateKey: '2026-12-01',
      todayKey: '2026-12-10',
      allowHrOverride: true,
    })
  );

  // Verify atomic CAS (`updateMany` status checks) exist in leave & attendance services
  const leaveServiceSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'services/leave/leave.service.ts'),
    'utf8'
  );
  assert.ok(leaveServiceSrc.includes("where: { id: leave.id, status: 'PENDING' }"));
  assert.ok(leaveServiceSrc.includes('claimed.count !== 1'));
  const attServiceSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'services/attendance/attendance.service.ts'),
    'utf8'
  );
  assert.ok(attServiceSrc.includes("where: { id: correction.id, status: 'PENDING' }"));
});

test('Holiday-aware working day leave breakdown & cross-year split (MED-02)', () => {
  // Sunday-only (2026-12-13) -> 0 eligible leave days
  const sundayOnly = calculateInclusiveLeaveDays({
    fromDateKey: '2026-12-13',
    toDateKey: '2026-12-13',
    workingDaysCsv: 'MON,TUE,WED,THU,FRI,SAT',
  });
  assert.equal(sundayOnly, 0);

  // Holiday-only -> 0 eligible leave days
  const holidayOnly = calculateInclusiveLeaveDays({
    fromDateKey: '2026-12-25',
    toDateKey: '2026-12-25',
    workingDaysCsv: 'MON,TUE,WED,THU,FRI,SAT',
    excludedHolidayDateKeys: new Set(['2026-12-25']),
  });
  assert.equal(holidayOnly, 0);

  // Cross-year range 2026-12-30 (Wed) to 2027-01-02 (Sat) with Jan 1 holiday:
  // Eligible: 2026-12-30 (Wed), 2026-12-31 (Thu) => 2 days in 2026; 2027-01-02 (Sat) => 1 day in 2027
  const crossYear = calculateLeaveBreakdown({
    fromDateKey: '2026-12-30',
    toDateKey: '2027-01-02',
    workingDaysCsv: 'MON,TUE,WED,THU,FRI,SAT',
    excludedHolidayDateKeys: new Set(['2027-01-01']),
  });
  assert.equal(crossYear.totalDays, 3);
  assert.equal(crossYear.daysByYear.get(2026)?.days, 2);
  assert.equal(crossYear.daysByYear.get(2027)?.days, 1);

  const workingDaysJan = countWorkingDaysInMonth({
    monthKey: '2026-01',
    workingDaysCsv: 'MON,TUE,WED,THU,FRI,SAT',
    holidayDateKeys: new Set(['2026-01-26']),
    capAtToday: false,
  });
  assert.equal(workingDaysJan, 26);
});

test('Attendance preservation guard during leave approval (MED-06)', () => {
  assert.equal(shouldPreserveAttendanceRecordOnLeaveApproval(null), false);
  assert.equal(
    shouldPreserveAttendanceRecordOnLeaveApproval({ checkInTime: null, checkOutTime: null }),
    false
  );
  assert.equal(
    shouldPreserveAttendanceRecordOnLeaveApproval({
      checkInTime: new Date('2026-12-10T04:00:00Z'),
      checkOutTime: null,
    }),
    true
  );
  assert.equal(
    shouldPreserveAttendanceRecordOnLeaveApproval({
      checkInTime: new Date('2026-12-10T04:00:00Z'),
      checkOutTime: new Date('2026-12-10T13:00:00Z'),
    }),
    true
  );
});

test('Announcement role targeting uses roleName, and modal/webcam invariants hold (MED-01, MED-03, MED-04)', () => {
  const annActionSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'actions/announcements/announcement.actions.ts'),
    'utf8'
  );
  assert.ok(annActionSrc.includes('viewerRole: user.roleName'));
  assert.equal(annActionSrc.includes('viewerRole: user.loginRole'), false);

  const faceCaptureSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'components/attendance/FaceCaptureModal.tsx'),
    'utf8'
  );
  assert.ok(faceCaptureSrc.includes('onCapturedRef'));
  assert.ok(faceCaptureSrc.includes('[open, ensureModelsLoaded, detectSingleFace, stopCamera]'));

  const quotaModalSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'components/leave/LeaveQuotaModal.tsx'),
    'utf8'
  );
  assert.ok(quotaModalSrc.includes('LeaveQuotaForm'));
  assert.ok(quotaModalSrc.includes('key={`${balance.id}-'));

  const markModalSrc = fs.readFileSync(
    path.join(HRMS_ROOT, 'components/attendance/AdminMarkAttendanceModal.tsx'),
    'utf8'
  );
  assert.ok(markModalSrc.includes('AdminMarkAttendanceForm'));
});

test('128-D face matcher & anti-spoofing heuristics behave cleanly', () => {
  assert.equal(normalizeDescriptor([1, 2, 3]), null);

  const base = Array.from({ length: 128 }, (_, i) => (i === 0 ? 1 : 0.01));
  const slightDrift = base.map((v, i) => (i === 1 ? v + 0.05 : v));
  const impostor = Array.from({ length: 128 }, (_, i) => (i === 50 ? 1 : 0));

  const genuineMatch = matchFaceDescriptors(slightDrift, [base], 0.35);
  assert.equal(genuineMatch.matched, true);
  assert.ok(genuineMatch.distance < 0.2);

  const impostorMatch = matchFaceDescriptors(impostor, [base], 0.35);
  assert.equal(impostorMatch.matched, false);
  assert.ok(euclideanDistance(normalizeDescriptor(base)!, normalizeDescriptor(impostor)!) > 1);

  const detector = new ClientAntiSpoofDetector();
  const makeLandmarks = (mouthWidth: number) => {
    const pts = Array.from({ length: 68 }, () => ({ x: 100, y: 100 }));
    pts[36] = { x: 80, y: 90 };
    pts[45] = { x: 120, y: 90 };
    pts[30] = { x: 100, y: 105 };
    pts[48] = { x: 100 - mouthWidth / 2, y: 125 };
    pts[54] = { x: 100 + mouthWidth / 2, y: 125 };
    return pts;
  };
  for (let i = 0; i < 5; i += 1) detector.analyzeLandmarks(makeLandmarks(16));
  detector.analyzeLandmarks(makeLandmarks(24));
  const passed = detector.analyzeLandmarks(makeLandmarks(24));
  assert.equal(passed.live, true);
  assert.match(summarizeClientLivenessTelemetry(detector.toTelemetry(0.95)), /CLIENT_MOTION_OBSERVED/);
});

test('CSV/Excel exports neutralize injection & Zod/permission catalog integrity hold', () => {
  const csv = buildUtf8Csv(['Name', 'Note'], [['=CMD()', 'Regular']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes("'=CMD()"));

  const xls = buildExcelSpreadsheetXml('Attendance', ['Name', 'Hours'], [['Alice', 8.5]]);
  assert.ok(xls.includes('ss:Name="Attendance"'));

  assert.equal(checkInSchema.safeParse({ descriptor: [1, 2, 3] }).success, false);
  assert.equal(
    enrollBiometricSchema.safeParse({ targetUserId: 'u1', descriptors: [] }).success,
    false
  );
  assert.equal(
    applyLeaveSchema.safeParse({
      leaveType: 'CL',
      fromDateKey: '2026-12-10',
      toDateKey: '2026-12-11',
      reason: 'Personal',
    }).success,
    true
  );
  assert.equal(
    updateHrmsPolicySchema.safeParse({
      officeName: 'HQ',
      officeLatitude: 28.61,
      officeLongitude: 77.36,
      geofenceRadiusMeters: 150,
      enforceGeofence: true,
      requireFaceVerification: false,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      lateGraceMinutes: 30,
      requiredDailyHours: 8,
      halfDayHoursThreshold: 4,
      workingDaysCsv: 'MON,TUE,WED,THU,FRI,SAT',
      defaultClQuota: 12,
      defaultSlQuota: 10,
      defaultElQuota: 15,
      defaultCompOffQuota: 0,
      faceMatchThreshold: 0.35,
    }).success,
    true
  );
  assert.ok(HR_PERMISSION_KEYS.includes('hr.attendance.view'));
  assert.equal(
    DEFAULT_ADMIN_PERMISSION_KEYS.some((k) => k.startsWith('hr.')),
    false
  );
});
