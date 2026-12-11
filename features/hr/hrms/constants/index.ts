import type {
  AttendanceCorrectionStatus,
  AttendanceStatus,
  CompanyEventType,
  HolidayType,
  HrAnnouncementPriority,
  LeaveStatus,
  LeaveType,
} from '@prisma/client';

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PRESENT: {
    label: 'Present',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  LATE: {
    label: 'Late',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  HALF_DAY: {
    label: 'Half Day',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  ABSENT: {
    label: 'Absent',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  ON_LEAVE: {
    label: 'On Leave',
    badgeClass: 'bg-indigo-50 text-[#5249C9] border-indigo-200',
    dotClass: 'bg-[#635BDB]',
  },
  HOLIDAY: {
    label: 'Holiday',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    dotClass: 'bg-violet-500',
  },
  WEEKEND: {
    label: 'Weekend',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
};

export const CORRECTION_STATUS_META: Record<
  AttendanceCorrectionStatus,
  { label: string; badgeClass: string }
> = {
  NONE: { label: 'None', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  PENDING: { label: 'Pending Review', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: 'Approved', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Rejected', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const LEAVE_TYPE_META: Record<
  LeaveType,
  { label: string; shortLabel: string; description: string }
> = {
  CL: {
    label: 'Casual Leave (CL)',
    shortLabel: 'CL',
    description: 'Planned short personal time off.',
  },
  SL: {
    label: 'Sick Leave (SL)',
    shortLabel: 'SL',
    description: 'Medical recovery or health appointments.',
  },
  EL: {
    label: 'Earned Leave (EL)',
    shortLabel: 'EL',
    description: 'Accrued annual vacation leave.',
  },
  COMP_OFF: {
    label: 'Compensatory Off',
    shortLabel: 'Comp-Off',
    description: 'Time off earned for overtime or holiday work.',
  },
  LOP: {
    label: 'Loss of Pay (LOP)',
    shortLabel: 'LOP',
    description: 'Unpaid leave when paid quotas are exhausted.',
  },
};

export const LEAVE_STATUS_META: Record<
  LeaveStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: { label: 'Pending', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: 'Approved', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Rejected', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  CANCELLED: { label: 'Cancelled', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export const HOLIDAY_TYPE_OPTIONS: Array<{ value: HolidayType; label: string }> = [
  { value: 'PUBLIC', label: 'Public / Gazetted' },
  { value: 'COMPANY', label: 'Company Holiday' },
  { value: 'OPTIONAL', label: 'Optional Holiday' },
  { value: 'RESTRICTED', label: 'Restricted Holiday' },
];

export const COMPANY_EVENT_TYPE_OPTIONS: Array<{
  value: CompanyEventType;
  label: string;
}> = [
  { value: 'MEETING', label: 'Meeting' },
  { value: 'WORKSHOP', label: 'Workshop' },
  { value: 'CELEBRATION', label: 'Celebration' },
  { value: 'TRAINING', label: 'Training' },
  { value: 'TOWN_HALL', label: 'Town Hall' },
  { value: 'OTHER', label: 'Other' },
];

export const ANNOUNCEMENT_PRIORITY_META: Record<
  HrAnnouncementPriority,
  { label: string; badgeClass: string }
> = {
  NORMAL: { label: 'Normal', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  IMPORTANT: { label: 'Important', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  URGENT: { label: 'Urgent', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const ANNOUNCEMENT_TARGET_ROLES: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All Employees' },
  { value: 'EMPLOYEE', label: 'Employees' },
  { value: 'TEAM_LEAD', label: 'Team Leads' },
  { value: 'MANAGER', label: 'Managers' },
  { value: 'ADMIN', label: 'Admins' },
];

export const WEEKDAY_TOKENS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
