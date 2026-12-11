import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { CompanyEventType, HolidayType } from '@prisma/client';
import { parseZonedDateTime } from '../utils/dateTime';
import { getOrInitHrmsPolicy } from './attendance/policy.service';
import { dispatchHrmsWorkspaceFanOutSafely } from './notifications/hrms-notification.service';
import type { CompanyEventDTO, HolidayDTO } from '../types';

export async function listHolidays(
  workspaceId: string,
  year?: number
): Promise<HolidayDTO[]> {
  const yearPrefix = year ? `${year}-` : undefined;
  const rows = await prisma.holiday.findMany({
    where: {
      workspaceId,
      ...(yearPrefix ? { dateKey: { startsWith: yearPrefix } } : {}),
    },
    include: { createdBy: { select: { name: true } } },
    orderBy: { dateKey: 'asc' },
  });

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    date: r.date.toISOString(),
    dateKey: r.dateKey,
    type: r.type,
    description: r.description,
    isOptional: r.isOptional,
    createdByName: r.createdBy?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function upsertHoliday(params: {
  actor: AuthUser;
  workspaceId: string;
  id?: string;
  name: string;
  dateKey: string;
  type: HolidayType;
  description?: string;
  isOptional?: boolean;
}): Promise<HolidayDTO> {
  const policy = await getOrInitHrmsPolicy(params.workspaceId);
  const dateObj = parseZonedDateTime(params.dateKey, '09:00', policy.timezone);
  let row;
  let isNew = false;

  if (params.id) {
    const existing = await prisma.holiday.findFirst({
      where: { id: params.id, workspaceId: params.workspaceId },
    });
    if (!existing) {
      throw new AuthError('Holiday not found.', 404);
    }
    row = await prisma.holiday.update({
      where: { id: existing.id },
      data: {
        name: params.name.trim(),
        date: dateObj,
        dateKey: params.dateKey,
        type: params.type,
        description: params.description?.trim() ?? '',
        isOptional: Boolean(params.isOptional),
      },
      include: { createdBy: { select: { name: true } } },
    });
  } else {
    isNew = true;
    row = await prisma.holiday.create({
      data: {
        workspaceId: params.workspaceId,
        name: params.name.trim(),
        date: dateObj,
        dateKey: params.dateKey,
        type: params.type,
        description: params.description?.trim() ?? '',
        isOptional: Boolean(params.isOptional),
        createdById: params.actor.id,
      },
      include: { createdBy: { select: { name: true } } },
    });
  }

  await recordAuditLog({
    actor: params.actor,
    action: isNew ? 'HOLIDAY_CREATED' : 'HOLIDAY_UPDATED',
    targetType: 'HOLIDAY',
    targetId: row.id,
    targetLabel: `${row.name} (${row.dateKey})`,
    metadata: { type: row.type, isOptional: row.isOptional },
  });

  if (isNew) {
    await dispatchHrmsWorkspaceFanOutSafely({
      workspaceId: params.workspaceId,
      actorId: params.actor.id,
      eventType: 'HR_HOLIDAY_CREATED',
      severity: 'INFO',
      title: `New holiday scheduled: ${row.name}`,
      message: `${row.name} on ${row.dateKey} (${row.type}) has been added to the workspace calendar.`,
      link: '/dashboard/my-holidays',
      targetId: row.id,
      targetType: 'holiday',
    });
  }

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    date: row.date.toISOString(),
    dateKey: row.dateKey,
    type: row.type,
    description: row.description,
    isOptional: row.isOptional,
    createdByName: row.createdBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function deleteHoliday(params: {
  actor: AuthUser;
  workspaceId: string;
  holidayId: string;
}): Promise<void> {
  const existing = await prisma.holiday.findFirst({
    where: { id: params.holidayId, workspaceId: params.workspaceId },
  });
  if (!existing) {
    throw new AuthError('Holiday not found.', 404);
  }
  await prisma.holiday.delete({ where: { id: existing.id } });
  await recordAuditLog({
    actor: params.actor,
    action: 'HOLIDAY_DELETED',
    targetType: 'HOLIDAY',
    targetId: existing.id,
    targetLabel: `${existing.name} (${existing.dateKey})`,
  });
}

export async function listCompanyEvents(
  workspaceId: string,
  fromDateKey?: string
): Promise<CompanyEventDTO[]> {
  const rows = await prisma.companyEvent.findMany({
    where: {
      workspaceId,
      ...(fromDateKey ? { startDateKey: { gte: fromDateKey } } : {}),
    },
    include: { createdBy: { select: { name: true } } },
    orderBy: { startDateKey: 'asc' },
  });

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    title: r.title,
    description: r.description,
    eventType: r.eventType,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate ? r.endDate.toISOString() : null,
    startDateKey: r.startDateKey,
    isAllDay: r.isAllDay,
    location: r.location,
    createdByName: r.createdBy?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function upsertCompanyEvent(params: {
  actor: AuthUser;
  workspaceId: string;
  id?: string;
  title: string;
  description?: string;
  eventType: CompanyEventType;
  startDateKey: string;
  startTime?: string;
  endDateKey?: string | null;
  endTime?: string | null;
  isAllDay?: boolean;
  location?: string;
}): Promise<CompanyEventDTO> {
  if (params.endDateKey && params.endDateKey < params.startDateKey) {
    throw new AuthError('Event end date must be on or after start date.', 400);
  }
  if (
    !params.isAllDay &&
    params.endDateKey === params.startDateKey &&
    params.startTime &&
    params.endTime &&
    params.endTime <= params.startTime
  ) {
    throw new AuthError(
      'Event end time must be later than start time for same-day events.',
      400
    );
  }
  const policy = await getOrInitHrmsPolicy(params.workspaceId);
  const startDate = parseZonedDateTime(
    params.startDateKey,
    params.isAllDay ? '00:00' : params.startTime || '10:00',
    policy.timezone
  );
  const endDate = params.endDateKey
    ? parseZonedDateTime(
        params.endDateKey,
        params.isAllDay ? '23:59' : params.endTime || '18:00',
        policy.timezone
      )
    : null;

  let row;
  let isNew = false;

  if (params.id) {
    const existing = await prisma.companyEvent.findFirst({
      where: { id: params.id, workspaceId: params.workspaceId },
    });
    if (!existing) {
      throw new AuthError('Company event not found.', 404);
    }
    row = await prisma.companyEvent.update({
      where: { id: existing.id },
      data: {
        title: params.title.trim(),
        description: params.description?.trim() ?? '',
        eventType: params.eventType,
        startDate,
        endDate,
        startDateKey: params.startDateKey,
        isAllDay: Boolean(params.isAllDay),
        location: params.location?.trim() ?? '',
      },
      include: { createdBy: { select: { name: true } } },
    });
  } else {
    isNew = true;
    row = await prisma.companyEvent.create({
      data: {
        workspaceId: params.workspaceId,
        title: params.title.trim(),
        description: params.description?.trim() ?? '',
        eventType: params.eventType,
        startDate,
        endDate,
        startDateKey: params.startDateKey,
        isAllDay: Boolean(params.isAllDay),
        location: params.location?.trim() ?? '',
        createdById: params.actor.id,
      },
      include: { createdBy: { select: { name: true } } },
    });
  }

  await recordAuditLog({
    actor: params.actor,
    action: isNew ? 'COMPANY_EVENT_CREATED' : 'COMPANY_EVENT_UPDATED',
    targetType: 'COMPANY_EVENT',
    targetId: row.id,
    targetLabel: `${row.title} (${row.startDateKey})`,
    metadata: { eventType: row.eventType, location: row.location },
  });

  if (isNew) {
    await dispatchHrmsWorkspaceFanOutSafely({
      workspaceId: params.workspaceId,
      actorId: params.actor.id,
      eventType: 'HR_EVENT_CREATED',
      severity: 'INFO',
      title: `New company event: ${row.title}`,
      message: `${row.title} on ${row.startDateKey}${row.location ? ` at ${row.location}` : ''}.`,
      link: '/dashboard/my-holidays',
      targetId: row.id,
      targetType: 'company_event',
    });
  }

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    eventType: row.eventType,
    startDate: row.startDate.toISOString(),
    endDate: row.endDate ? row.endDate.toISOString() : null,
    startDateKey: row.startDateKey,
    isAllDay: row.isAllDay,
    location: row.location,
    createdByName: row.createdBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function deleteCompanyEvent(params: {
  actor: AuthUser;
  workspaceId: string;
  eventId: string;
}): Promise<void> {
  const existing = await prisma.companyEvent.findFirst({
    where: { id: params.eventId, workspaceId: params.workspaceId },
  });
  if (!existing) {
    throw new AuthError('Company event not found.', 404);
  }
  await prisma.companyEvent.delete({ where: { id: existing.id } });
  await recordAuditLog({
    actor: params.actor,
    action: 'COMPANY_EVENT_DELETED',
    targetType: 'COMPANY_EVENT',
    targetId: existing.id,
    targetLabel: existing.title,
  });
}
