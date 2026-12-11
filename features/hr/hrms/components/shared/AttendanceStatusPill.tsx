import React from 'react';
import { cn } from '@/lib/utils';
import {
  ANNOUNCEMENT_PRIORITY_META,
  ATTENDANCE_STATUS_META,
  CORRECTION_STATUS_META,
  LEAVE_STATUS_META,
} from '../../constants';
import type {
  AttendanceCorrectionStatus,
  AttendanceStatus,
  HrAnnouncementPriority,
  LeaveStatus,
} from '../../types';

export function AttendanceStatusPill({ status }: { status: AttendanceStatus }) {
  const meta = ATTENDANCE_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dotClass)} />
      {meta.label}
    </span>
  );
}

export function CorrectionStatusPill({
  status,
}: {
  status: AttendanceCorrectionStatus;
}) {
  const meta = CORRECTION_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function LeaveStatusPill({ status }: { status: LeaveStatus }) {
  const meta = LEAVE_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function AnnouncementPriorityPill({
  priority,
}: {
  priority: HrAnnouncementPriority;
}) {
  const meta = ANNOUNCEMENT_PRIORITY_META[priority];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}
