import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { ensureSystemCatalog } from '@/lib/bootstrap';
import { recordAuditLog } from '@/lib/audit';
import { hashPassword } from '@/lib/password';
import { AuthError, loadAuthUserById, type AuthUser } from '@/lib/rbac';
import {
  computeInitials,
  pickAvatarColor,
} from '@/lib/domain-helpers';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { formatDateKeyInTimezone } from '../../utils/dateTime';

export const crmSyncEmployeeInputSchema = z.object({
  email: z.string().trim().email('Valid employee email is required.').max(200),
  name: z.string().trim().min(1, 'Employee name is required.').max(140),
  crmRole: z.string().trim().max(80).optional(),
  departmentName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export type CrmSyncEmployeeInput = z.infer<typeof crmSyncEmployeeInputSchema>;

export interface SyncedCrmEmployeeResult {
  userId: string;
  email: string;
  name: string;
  employeeCode: string | null;
  roleName: string;
  departmentName: string;
  status: string;
  created: boolean;
}

function sanitizeCrmRoleTitle(crmRole?: string): string {
  const raw = (crmRole ?? '').trim();
  if (!raw) return 'Sale Executive';
  const lower = raw.toLowerCase();
  if (lower.includes('admin')) return 'CRM Administrator';
  return raw.slice(0, 60);
}

async function ensureSalesOrNamedDepartment(
  workspaceId: string,
  requestedName?: string
): Promise<{ id: string; name: string }> {
  const targetName = (requestedName ?? '').trim() || 'Sales';
  const existing = await prisma.department.findFirst({
    where: {
      name: { equals: targetName, mode: 'insensitive' },
    },
    select: { id: true, name: true },
  });
  if (existing) {
    return existing;
  }

  try {
    return await prisma.department.create({
      data: {
        workspaceId,
        name: targetName,
        description:
          targetName === 'Sales'
            ? 'Sales CRM executives, lead management, and revenue team.'
            : `${targetName} department synced from CRM.`,
        isActive: true,
      },
      select: { id: true, name: true },
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      const concurrent = await prisma.department.findFirst({
        where: { name: { equals: targetName, mode: 'insensitive' } },
        select: { id: true, name: true },
      });
      if (concurrent) return concurrent;
    }
    throw err;
  }
}

async function generateNextEmployeeCode(workspaceId: string): Promise<string> {
  const rows = await prisma.user.findMany({
    where: {
      workspaceId,
      employeeCode: { startsWith: 'AV-EMP-' },
    },
    select: { employeeCode: true },
  });

  let maxNum = 0;
  for (const row of rows) {
    const match = /^AV-EMP-(\d+)$/i.exec(row.employeeCode ?? '');
    if (!match) continue;
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > maxNum) {
      maxNum = num;
    }
  }

  return `AV-EMP-${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Provision or link a Sales CRM employee inside Task Tracker's authoritative User table.
 * Security invariant: Never grants ADMIN or `hr.*` permissions, and never overwrites
 * existing Task Tracker users' roles/departments/passwords.
 */
export async function syncCrmEmployeeToTaskTracker(
  rawInput: CrmSyncEmployeeInput,
  workspaceId: string = DEFAULT_HR_WORKSPACE_ID
): Promise<SyncedCrmEmployeeResult> {
  const parsed = crmSyncEmployeeInputSchema.parse(rawInput);
  const cleanEmail = parsed.email.trim().toLowerCase();
  const cleanName = parsed.name.trim();

  await ensureSystemCatalog();

  const existing = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: {
      id: true,
      email: true,
      name: true,
      employeeCode: true,
      phone: true,
      status: true,
      deletedAt: true,
      role: { select: { name: true } },
      department: { select: { name: true } },
    },
  });

  if (existing) {
    if (existing.deletedAt) {
      throw new AuthError(
        `Employee ${cleanEmail} was removed in HRMS. Contact HR/Admin to restore.`,
        403
      );
    }

    let finalCode = existing.employeeCode;
    if (!finalCode || (!existing.phone && parsed.phone)) {
      const nextCode = finalCode || (await generateNextEmployeeCode(workspaceId));
      try {
        const updated = await prisma.user.update({
          where: { id: existing.id },
          data: {
            ...(!finalCode ? { employeeCode: nextCode } : {}),
            ...(!existing.phone && parsed.phone ? { phone: parsed.phone } : {}),
          },
          select: { employeeCode: true },
        });
        finalCode = updated.employeeCode;
      } catch {
        // Non-critical if employeeCode collided concurrently
      }
    }

    return {
      userId: existing.id,
      email: existing.email,
      name: existing.name,
      employeeCode: finalCode,
      roleName: existing.role.name,
      departmentName: existing.department.name,
      status: existing.status,
      created: false,
    };
  }

  const [employeeRole, department] = await Promise.all([
    prisma.role.findUnique({
      where: { name: 'EMPLOYEE' },
      select: { id: true, name: true },
    }),
    ensureSalesOrNamedDepartment(workspaceId, parsed.departmentName ?? 'Sales'),
  ]);

  if (!employeeRole) {
    throw new AuthError('HRMS EMPLOYEE role could not be resolved.', 500);
  }

  const safeRoleTitle = sanitizeCrmRoleTitle(parsed.crmRole);
  const passwordHash = hashPassword(crypto.randomBytes(24).toString('hex'));

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const employeeCode = await generateNextEmployeeCode(workspaceId);
    try {
      const created = await prisma.user.create({
        data: {
          workspaceId,
          email: cleanEmail,
          name: cleanName,
          passwordHash,
          loginRole: 'Other',
          roleTitle: safeRoleTitle,
          roleId: employeeRole.id,
          departmentId: department.id,
          employeeCode,
          employmentType: 'FULL_TIME',
          phone: (parsed.phone ?? '').trim(),
          onboardingStatus: 'NOT_STARTED',
          status: parsed.status ?? 'ACTIVE',
          availability: 'Available',
          avatarColor: pickAvatarColor(cleanEmail),
          initials: computeInitials(cleanName),
          location: 'ArthoVista HQ',
          joinedDate: formatDateKeyInTimezone(new Date(), 'Asia/Kolkata'),
          bio: 'Synced from ArthoVista Sales CRM',
        },
        select: {
          id: true,
          email: true,
          name: true,
          employeeCode: true,
          status: true,
        },
      });

      await recordAuditLog({
        actor: {
          id: null,
          name: 'Sales CRM Integration',
          email: 'crm-sync@arthovista.local',
          roleName: 'SYSTEM',
        },
        action: 'CRM_EMPLOYEE_SYNCED',
        targetType: 'USER',
        targetId: created.id,
        targetLabel: created.name,
        metadata: {
          email: created.email,
          departmentName: department.name,
          roleTitle: safeRoleTitle,
          employeeCode: created.employeeCode,
        },
      });

      return {
        userId: created.id,
        email: created.email,
        name: created.name,
        employeeCode: created.employeeCode,
        roleName: employeeRole.name,
        departmentName: department.name,
        status: created.status,
        created: true,
      };
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'P2002'
      ) {
        // Check if email already created concurrently
        const raceUser = await prisma.user.findUnique({
          where: { email: cleanEmail },
          select: {
            id: true,
            email: true,
            name: true,
            employeeCode: true,
            status: true,
            role: { select: { name: true } },
            department: { select: { name: true } },
          },
        });
        if (raceUser) {
          return {
            userId: raceUser.id,
            email: raceUser.email,
            name: raceUser.name,
            employeeCode: raceUser.employeeCode,
            roleName: raceUser.role.name,
            departmentName: raceUser.department.name,
            status: raceUser.status,
            created: false,
          };
        }
        continue; // Retry with a fresh employeeCode
      }
      throw err;
    }
  }

  throw new AuthError('Could not allocate unique employee code during CRM sync.', 500);
}

export async function syncCrmEmployeesBatch(
  employees: CrmSyncEmployeeInput[],
  workspaceId: string = DEFAULT_HR_WORKSPACE_ID
): Promise<{
  synced: SyncedCrmEmployeeResult[];
  createdCount: number;
  existingCount: number;
}> {
  const synced: SyncedCrmEmployeeResult[] = [];
  let createdCount = 0;
  let existingCount = 0;

  for (const item of employees) {
    const res = await syncCrmEmployeeToTaskTracker(item, workspaceId);
    synced.push(res);
    if (res.created) createdCount += 1;
    else existingCount += 1;
  }

  return { synced, createdCount, existingCount };
}

export async function resolveHrmsActorForCrm(params: {
  email: string;
  workspaceId?: string;
  autoSyncProfile?: Omit<CrmSyncEmployeeInput, 'email'>;
}): Promise<{ actor: AuthUser; workspaceId: string }> {
  const cleanEmail = (params.email ?? '').trim().toLowerCase();
  if (!cleanEmail) {
    throw new AuthError('Employee email is required.', 400);
  }

  const workspaceId = params.workspaceId || DEFAULT_HR_WORKSPACE_ID;

  let userRow = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true, workspaceId: true, status: true, deletedAt: true },
  });

  if (!userRow && params.autoSyncProfile?.name) {
    const synced = await syncCrmEmployeeToTaskTracker(
      {
        email: cleanEmail,
        name: params.autoSyncProfile.name,
        crmRole: params.autoSyncProfile.crmRole,
        departmentName: params.autoSyncProfile.departmentName ?? 'Sales',
        phone: params.autoSyncProfile.phone,
        status: params.autoSyncProfile.status,
      },
      workspaceId
    );
    userRow = {
      id: synced.userId,
      workspaceId,
      status: synced.status,
      deletedAt: null,
    };
  }

  if (!userRow || userRow.deletedAt || userRow.status !== 'ACTIVE') {
    throw new AuthError(
      'Employee profile is missing or inactive in HRMS. Run employee sync first.',
      404
    );
  }

  const actor = await loadAuthUserById(userRow.id);
  if (!actor) {
    throw new AuthError('Employee account is inactive in HRMS.', 403);
  }

  return {
    actor,
    workspaceId: actor.workspaceId || workspaceId,
  };
}
