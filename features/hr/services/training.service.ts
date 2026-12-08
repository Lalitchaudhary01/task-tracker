import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { todayYmdLocal } from '@/lib/domain-helpers';
import type { UserStatus } from '@/types';
import { assertSelfTrainingAccess } from '../lib/authorization';
import {
  findHrDepartmentInWorkspace,
  findHrDocumentForTrainingMaterial,
  findHrRoleById,
} from '../repositories';
import { listEmployeeDocuments } from './employee-document.service';
import {
  computeOffsetDateYmd,
  createDeduplicatedNotification,
  createDeduplicatedNotificationsBatch,
} from './onboarding.service';
import type {
  TrainingAssessmentDTO,
  TrainingAssignmentDetailDTO,
  TrainingAssignmentDTO,
  TrainingAssignmentStatusKey,
  TrainingCertificateDTO,
  TrainingCourseDTO,
  TrainingDashboardDTO,
  TrainingProgressDTO,
} from '../types';

export function evaluateAssessmentResult(
  score: number,
  passingScore: number | null
): { passed: boolean } {
  const threshold = passingScore ?? 70;
  return { passed: score >= threshold };
}

export function computeCertificateExpiryYmd(
  completedAt: Date,
  renewalDays: number | null
): string | null {
  if (!renewalDays || renewalDays <= 0) return null;
  const completedYmd = completedAt.toISOString().slice(0, 10);
  return computeOffsetDateYmd(completedYmd, renewalDays);
}

export function isAssignmentOverdue(
  dueDate: string | null,
  status: string,
  todayYmd: string
): boolean {
  if (!dueDate || status === 'COMPLETED') return false;
  return dueDate < todayYmd;
}

const COURSE_INCLUDE = {
  department: { select: { id: true, name: true } },
  role: { select: { id: true, name: true } },
  materialDocument: { select: { id: true, title: true } },
  assignments: { select: { id: true, status: true } },
};

function mapCourseRow(
  row: Prisma.TrainingCourseGetPayload<{ include: typeof COURSE_INCLUDE }>
): TrainingCourseDTO {
  return {
    id: row.id,
    courseCode: row.courseCode,
    title: row.title,
    description: row.description,
    category: row.category,
    departmentId: row.departmentId,
    departmentName: row.department?.name ?? null,
    roleId: row.roleId,
    roleName: row.role?.name ?? null,
    materialTitle: row.materialTitle,
    materialUrl: row.materialUrl,
    materialDocumentId: row.materialDocumentId,
    materialDocumentTitle: row.materialDocument?.title ?? null,
    estimatedMinutes: row.estimatedMinutes,
    isMandatory: row.isMandatory,
    hasAssessment: row.hasAssessment,
    passingScore: row.passingScore,
    renewalDays: row.renewalDays,
    isActive: row.isActive,
    isArchived: row.isArchived,
    assignmentCount: row.assignments.length,
    completedCount: row.assignments.filter((a) => a.status === 'COMPLETED').length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listTrainingCourses(
  workspaceId: string,
  input?: {
    search?: string;
    category?: string;
    mandatory?: 'ALL' | 'MANDATORY' | 'OPTIONAL';
    includeArchived?: boolean;
    page?: number;
    pageSize?: number;
  }
): Promise<{
  courses: TrainingCourseDTO[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const rows = await prisma.trainingCourse.findMany({
    where: {
      workspaceId,
      ...(input?.includeArchived ? {} : { isArchived: false }),
      ...(input?.category && input.category !== 'ALL'
        ? { category: input.category }
        : {}),
      ...(input?.mandatory === 'MANDATORY'
        ? { isMandatory: true }
        : input?.mandatory === 'OPTIONAL'
        ? { isMandatory: false }
        : {}),
    },
    orderBy: [{ isArchived: 'asc' }, { isMandatory: 'desc' }, { createdAt: 'desc' }],
    include: COURSE_INCLUDE,
  });

  let mapped = rows.map(mapCourseRow);
  const q = input?.search?.trim().toLowerCase() ?? '';
  if (q) {
    mapped = mapped.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.courseCode.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }

  const page = Math.max(1, input?.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, input?.pageSize ?? 20));
  return {
    courses: mapped.slice((page - 1) * pageSize, page * pageSize),
    total: mapped.length,
    page,
    pageSize,
  };
}

async function validateTrainingCourseRefs(
  workspaceId: string,
  refs: {
    departmentId?: string | null;
    roleId?: string | null;
    materialDocumentId?: string | null;
  }
): Promise<void> {
  const [dept, role, doc] = await Promise.all([
    refs.departmentId
      ? findHrDepartmentInWorkspace(refs.departmentId, workspaceId)
      : Promise.resolve(null),
    refs.roleId ? findHrRoleById(refs.roleId) : Promise.resolve(null),
    refs.materialDocumentId
      ? findHrDocumentForTrainingMaterial(refs.materialDocumentId, workspaceId)
      : Promise.resolve(null),
  ]);
  if (refs.departmentId && !dept) {
    throw new AuthError(
      'Selected department does not belong to this workspace.',
      400
    );
  }
  if (refs.roleId && !role) {
    throw new AuthError('Selected role not found.', 400);
  }
  if (refs.materialDocumentId && (!doc || doc.workspaceId !== workspaceId || doc.archivedAt)) {
    throw new AuthError('Attached training material document is unavailable.', 400);
  }
}

export async function createTrainingCourse(
  actor: AuthUser,
  workspaceId: string,
  input: {
    title: string;
    description: string;
    category: string;
    departmentId?: string | null;
    roleId?: string | null;
    materialTitle: string;
    materialUrl: string;
    materialDocumentId?: string | null;
    estimatedMinutes: number;
    isMandatory: boolean;
    hasAssessment: boolean;
    passingScore?: number | null;
    renewalDays?: number | null;
  }
): Promise<TrainingCourseDTO> {
  const [, total] = await Promise.all([
    validateTrainingCourseRefs(workspaceId, {
      departmentId: input.departmentId,
      roleId: input.roleId,
      materialDocumentId: input.materialDocumentId,
    }),
    prisma.trainingCourse.count({ where: { workspaceId } }),
  ]);
  const courseCode = `TRN-${String(total + 1).padStart(3, '0')}`;

  const created = await prisma.trainingCourse.create({
    data: {
      workspaceId,
      courseCode,
      title: input.title,
      description: input.description,
      category: input.category,
      departmentId: input.departmentId || null,
      roleId: input.roleId || null,
      materialTitle: input.materialTitle,
      materialUrl: input.materialUrl,
      materialDocumentId: input.materialDocumentId || null,
      estimatedMinutes: input.estimatedMinutes,
      isMandatory: input.isMandatory,
      hasAssessment: input.hasAssessment,
      passingScore: input.hasAssessment ? input.passingScore ?? 70 : null,
      renewalDays: input.renewalDays ?? null,
      isActive: true,
      isArchived: false,
      createdById: actor.id,
    },
    include: COURSE_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: 'TRAINING_COURSE_CREATED',
    targetType: 'TRAINING_COURSE',
    targetId: created.id,
    targetLabel: `${created.courseCode} — ${created.title}`,
    metadata: {
      category: created.category,
      isMandatory: created.isMandatory,
      hasAssessment: created.hasAssessment,
    },
  });

  return mapCourseRow(created);
}

export async function updateTrainingCourse(
  actor: AuthUser,
  workspaceId: string,
  input: {
    courseId: string;
    title: string;
    description: string;
    category: string;
    departmentId?: string | null;
    roleId?: string | null;
    materialTitle: string;
    materialUrl: string;
    materialDocumentId?: string | null;
    estimatedMinutes: number;
    isMandatory: boolean;
    hasAssessment: boolean;
    passingScore?: number | null;
    renewalDays?: number | null;
    isActive?: boolean;
  }
): Promise<TrainingCourseDTO> {
  const [existing] = await Promise.all([
    prisma.trainingCourse.findUnique({
      where: { id: input.courseId },
      select: { id: true, workspaceId: true },
    }),
    validateTrainingCourseRefs(workspaceId, {
      departmentId: input.departmentId,
      roleId: input.roleId,
      materialDocumentId: input.materialDocumentId,
    }),
  ]);
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Training course not found.', 404);
  }

  const updated = await prisma.trainingCourse.update({
    where: { id: existing.id },
    data: {
      title: input.title,
      description: input.description,
      category: input.category,
      departmentId: input.departmentId || null,
      roleId: input.roleId || null,
      materialTitle: input.materialTitle,
      materialUrl: input.materialUrl,
      materialDocumentId: input.materialDocumentId || null,
      estimatedMinutes: input.estimatedMinutes,
      isMandatory: input.isMandatory,
      hasAssessment: input.hasAssessment,
      passingScore: input.hasAssessment ? input.passingScore ?? 70 : null,
      renewalDays: input.renewalDays ?? null,
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: COURSE_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: 'TRAINING_COURSE_UPDATED',
    targetType: 'TRAINING_COURSE',
    targetId: updated.id,
    targetLabel: `${updated.courseCode} — ${updated.title}`,
  });

  return mapCourseRow(updated);
}

export async function toggleTrainingCourseArchive(
  actor: AuthUser,
  workspaceId: string,
  courseId: string,
  isArchived: boolean
): Promise<TrainingCourseDTO> {
  const existing = await prisma.trainingCourse.findUnique({
    where: { id: courseId },
    select: { id: true, workspaceId: true },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Training course not found.', 404);
  }

  const updated = await prisma.trainingCourse.update({
    where: { id: existing.id },
    data: {
      isArchived,
      isActive: !isArchived,
    },
    include: COURSE_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: isArchived ? 'TRAINING_COURSE_ARCHIVED' : 'TRAINING_COURSE_RESTORED',
    targetType: 'TRAINING_COURSE',
    targetId: updated.id,
    targetLabel: `${updated.courseCode} — ${updated.title}`,
  });

  return mapCourseRow(updated);
}

const ASSIGNMENT_INCLUDE = {
  course: {
    select: {
      id: true,
      courseCode: true,
      title: true,
      category: true,
      materialTitle: true,
      materialUrl: true,
      materialDocumentId: true,
      estimatedMinutes: true,
      isMandatory: true,
      hasAssessment: true,
      passingScore: true,
    },
  },
  employee: {
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      department: { select: { name: true } },
      team: { select: { name: true } },
    },
  },
  trainer: { select: { id: true, name: true } },
  certificate: {
    include: {
      issuedBy: { select: { name: true } },
      document: { select: { id: true, title: true } },
    },
  },
};

function mapCertificateRow(
  cert: NonNullable<
    Prisma.TrainingAssignmentGetPayload<{
      include: typeof ASSIGNMENT_INCLUDE;
    }>['certificate']
  >,
  courseCode: string,
  courseTitle: string,
  employeeName: string
): TrainingCertificateDTO {
  return {
    id: cert.id,
    assignmentId: cert.assignmentId,
    courseId: cert.courseId,
    courseCode,
    courseTitle,
    employeeId: cert.employeeId,
    employeeName,
    certificateNumber: cert.certificateNumber,
    issuedAt: cert.issuedAt.toISOString(),
    expiresAt: cert.expiresAt,
    score: cert.score,
    issuedByName: cert.issuedBy?.name ?? null,
    documentId: cert.documentId,
    documentTitle: cert.document?.title ?? null,
    notes: cert.notes,
  };
}

function mapAssignmentRow(
  row: Prisma.TrainingAssignmentGetPayload<{
    include: typeof ASSIGNMENT_INCLUDE;
  }>,
  todayYmd: string
): TrainingAssignmentDTO {
  return {
    id: row.id,
    courseId: row.courseId,
    courseCode: row.course.courseCode,
    courseTitle: row.course.title,
    courseCategory: row.course.category,
    materialTitle: row.course.materialTitle,
    materialUrl: row.course.materialUrl,
    materialDocumentId: row.course.materialDocumentId,
    estimatedMinutes: row.course.estimatedMinutes,
    isMandatory: row.course.isMandatory,
    hasAssessment: row.course.hasAssessment,
    passingScore: row.course.passingScore,
    employeeId: row.employeeId,
    employeeName: row.employee.name,
    employeeEmail: row.employee.email,
    employeeStatus: row.employee.status as UserStatus,
    departmentName: row.employee.department.name,
    teamName: row.employee.team?.name ?? null,
    trainerId: row.trainerId,
    trainerName: row.trainer?.name ?? null,
    dueDate: row.dueDate,
    isOverdue: isAssignmentOverdue(row.dueDate, row.status, todayYmd),
    status: row.status as TrainingAssignmentStatusKey,
    progressPct: row.progressPct,
    latestScore: row.latestScore,
    notes: row.notes,
    reviewerFeedback: row.reviewerFeedback,
    completedAt: row.completedAt?.toISOString() ?? null,
    certificate: row.certificate
      ? mapCertificateRow(
          row.certificate,
          row.course.courseCode,
          row.course.title,
          row.employee.name
        )
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getTrainingDashboardData(
  workspaceId: string,
  input?: {
    search?: string;
    status?: 'ALL' | TrainingAssignmentStatusKey;
    courseId?: string;
    overdueOnly?: boolean;
    page?: number;
    pageSize?: number;
  }
): Promise<TrainingDashboardDTO> {
  const todayYmd = todayYmdLocal();

  const [activeCourses, allAssignments, certificatesIssued] = await Promise.all([
    prisma.trainingCourse.count({
      where: { workspaceId, isActive: true, isArchived: false },
    }),
    prisma.trainingAssignment.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'desc' }],
      include: ASSIGNMENT_INCLUDE,
    }),
    prisma.trainingCertificate.count({ where: { workspaceId } }),
  ]);

  const mapped = allAssignments.map((a) => mapAssignmentRow(a, todayYmd));
  const completedCount = mapped.filter((a) => a.status === 'COMPLETED').length;
  const inProgressCount = mapped.filter(
    (a) => a.status === 'IN_PROGRESS' || a.status === 'NOT_STARTED'
  ).length;
  const overdueCount = mapped.filter((a) => a.isOverdue).length;

  let filtered = mapped;
  if (input?.status && input.status !== 'ALL') {
    filtered = filtered.filter((a) => a.status === input.status);
  }
  if (input?.courseId && input.courseId !== 'ALL') {
    filtered = filtered.filter((a) => a.courseId === input.courseId);
  }
  if (input?.overdueOnly) {
    filtered = filtered.filter((a) => a.isOverdue);
  }
  const q = input?.search?.trim().toLowerCase() ?? '';
  if (q) {
    filtered = filtered.filter(
      (a) =>
        a.employeeName.toLowerCase().includes(q) ||
        a.employeeEmail.toLowerCase().includes(q) ||
        a.courseTitle.toLowerCase().includes(q) ||
        a.courseCode.toLowerCase().includes(q)
    );
  }

  const page = Math.max(1, input?.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, input?.pageSize ?? 12));

  return {
    metrics: {
      activeCourses,
      totalAssignments: mapped.length,
      inProgressAssignments: inProgressCount,
      completedAssignments: completedCount,
      overdueAssignments: overdueCount,
      certificatesIssued,
      completionRatePct:
        mapped.length > 0 ? Math.round((completedCount / mapped.length) * 100) : 0,
    },
    assignments: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
  };
}

export async function assignTrainingCourse(
  actor: AuthUser,
  workspaceId: string,
  input: {
    courseId: string;
    targetScope: 'EMPLOYEES' | 'DEPARTMENT' | 'TEAM';
    employeeIds: string[];
    departmentId?: string | null;
    teamId?: string | null;
    trainerId?: string | null;
    dueDate?: string | null;
    notes?: string;
  }
): Promise<{ createdCount: number; skippedExistingCount: number }> {
  const course = await prisma.trainingCourse.findUnique({
    where: { id: input.courseId },
    select: {
      id: true,
      workspaceId: true,
      courseCode: true,
      title: true,
      isActive: true,
      isArchived: true,
    },
  });
  if (!course || course.workspaceId !== workspaceId || !course.isActive || course.isArchived) {
    throw new AuthError('Active training course not found in this workspace.', 404);
  }

  if (input.trainerId) {
    const trainer = await prisma.user.findUnique({
      where: { id: input.trainerId },
      select: { workspaceId: true, status: true, deletedAt: true },
    });
    if (
      !trainer ||
      trainer.workspaceId !== workspaceId ||
      trainer.status !== 'ACTIVE' ||
      trainer.deletedAt !== null
    ) {
      throw new AuthError('Selected trainer must be an active workspace employee.', 400);
    }
  }

  let targetEmployeeIds: string[] = [];
  if (input.targetScope === 'EMPLOYEES') {
    if (input.employeeIds.length === 0) {
      throw new AuthError('Select at least one active employee.', 400);
    }
    const valid = await prisma.user.findMany({
      where: {
        id: { in: input.employeeIds },
        workspaceId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true },
    });
    targetEmployeeIds = valid.map((u) => u.id);
  } else if (input.targetScope === 'DEPARTMENT') {
    if (!input.departmentId) {
      throw new AuthError('Select a department to assign training.', 400);
    }
    const valid = await prisma.user.findMany({
      where: {
        workspaceId,
        departmentId: input.departmentId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true },
    });
    targetEmployeeIds = valid.map((u) => u.id);
  } else if (input.targetScope === 'TEAM') {
    if (!input.teamId) {
      throw new AuthError('Select a team to assign training.', 400);
    }
    const valid = await prisma.user.findMany({
      where: {
        workspaceId,
        teamId: input.teamId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true },
    });
    targetEmployeeIds = valid.map((u) => u.id);
  }

  if (targetEmployeeIds.length === 0) {
    throw new AuthError('No active employees matched the selected target.', 400);
  }

  const existing = await prisma.trainingAssignment.findMany({
    where: {
      workspaceId,
      courseId: course.id,
      employeeId: { in: targetEmployeeIds },
    },
    select: { employeeId: true },
  });
  const alreadyAssignedSet = new Set(existing.map((e) => e.employeeId));
  const toCreateIds = targetEmployeeIds.filter((id) => !alreadyAssignedSet.has(id));

  if (toCreateIds.length > 0) {
    await prisma.$transaction(async (tx) => {
      const createdAssignments = await tx.trainingAssignment.createManyAndReturn({
        data: toCreateIds.map((empId) => ({
          workspaceId,
          courseId: course.id,
          employeeId: empId,
          assignedById: actor.id,
          trainerId: input.trainerId || null,
          assignedViaDepartmentId:
            input.targetScope === 'DEPARTMENT' ? input.departmentId || null : null,
          assignedViaTeamId:
            input.targetScope === 'TEAM' ? input.teamId || null : null,
          dueDate: input.dueDate || null,
          status: 'NOT_STARTED',
          progressPct: 0,
          notes: input.notes ?? '',
        })),
        select: { id: true, employeeId: true },
      });

      await createDeduplicatedNotificationsBatch(
        tx,
        createdAssignments.map((assignment) => ({
          workspaceId,
          actorId: actor.id,
          category: 'HR',
          eventType: 'HR_TRAINING_ASSIGNED',
          userId: assignment.employeeId,
          title: `New training assigned: ${course.title}`,
          message: `You have been enrolled in ${course.courseCode} (${course.title})${
            input.dueDate ? ` — due ${input.dueDate}` : ''
          }.`,
          link: '/dashboard/my-training',
          targetId: assignment.id,
          targetType: 'TRAINING_ASSIGNMENT',
        }))
      );
    });
  }

  await recordAuditLog({
    actor,
    action: 'TRAINING_ASSIGNED',
    targetType: 'TRAINING_COURSE',
    targetId: course.id,
    targetLabel: `${course.courseCode} — ${course.title}`,
    metadata: {
      targetScope: input.targetScope,
      createdCount: toCreateIds.length,
      skippedExistingCount: alreadyAssignedSet.size,
    },
  });

  return {
    createdCount: toCreateIds.length,
    skippedExistingCount: alreadyAssignedSet.size,
  };
}

async function issueCertificateInsideTransaction(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    assignmentId: string;
    courseId: string;
    renewalDays: number | null;
    employeeId: string;
    score: number | null;
    issuedById: string | null;
    documentId?: string | null;
    notes?: string;
  }
) {
  const existing = await tx.trainingCertificate.findUnique({
    where: { assignmentId: input.assignmentId },
  });
  const now = new Date();
  const expiresAt = computeCertificateExpiryYmd(now, input.renewalDays);

  if (existing) {
    return tx.trainingCertificate.update({
      where: { id: existing.id },
      data: {
        score: input.score ?? existing.score,
        issuedById: input.issuedById ?? existing.issuedById,
        ...(input.documentId !== undefined ? { documentId: input.documentId || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
  }

  const totalCerts = await tx.trainingCertificate.count({
    where: { workspaceId: input.workspaceId },
  });
  const certNumber = `CERT-${now.getUTCFullYear()}-${String(totalCerts + 1).padStart(
    4,
    '0'
  )}`;

  return tx.trainingCertificate.create({
    data: {
      workspaceId: input.workspaceId,
      assignmentId: input.assignmentId,
      courseId: input.courseId,
      employeeId: input.employeeId,
      certificateNumber: certNumber,
      issuedAt: now,
      expiresAt,
      score: input.score,
      issuedById: input.issuedById,
      documentId: input.documentId || null,
      notes: input.notes ?? '',
    },
  });
}

export async function getTrainingAssignmentDetail(
  workspaceId: string,
  assignmentId: string
): Promise<TrainingAssignmentDetailDTO> {
  const row = await prisma.trainingAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      ...ASSIGNMENT_INCLUDE,
      course: { include: COURSE_INCLUDE },
      progressLogs: { orderBy: { createdAt: 'desc' } },
      assessments: {
        orderBy: { submittedAt: 'desc' },
        include: { reviewedBy: { select: { name: true } } },
      },
    },
  });
  if (!row || row.workspaceId !== workspaceId) {
    throw new AuthError('Training assignment not found.', 404);
  }

  const docs = await listEmployeeDocuments(workspaceId, {
    employeeId: row.employeeId,
    includeArchived: false,
    page: 1,
    pageSize: 50,
  });

  return {
    assignment: mapAssignmentRow(
      row as unknown as Prisma.TrainingAssignmentGetPayload<{
        include: typeof ASSIGNMENT_INCLUDE;
      }>,
      todayYmdLocal()
    ),
    course: mapCourseRow(row.course),
    progressLogs: row.progressLogs.map(
      (p): TrainingProgressDTO => ({
        id: p.id,
        progressPct: p.progressPct,
        activityNote: p.activityNote,
        createdAt: p.createdAt.toISOString(),
      })
    ),
    assessments: row.assessments.map(
      (a): TrainingAssessmentDTO => ({
        id: a.id,
        score: a.score,
        maxScore: a.maxScore,
        passed: a.passed,
        submissionNotes: a.submissionNotes,
        reviewerFeedback: a.reviewerFeedback,
        reviewedByName: a.reviewedBy?.name ?? null,
        submittedAt: a.submittedAt.toISOString(),
        reviewedAt: a.reviewedAt?.toISOString() ?? null,
      })
    ),
    employeeDocuments: docs.items,
  };
}

export async function getMyTrainingPortalData(
  actor: AuthUser,
  workspaceId: string
): Promise<{
  assignments: TrainingAssignmentDTO[];
  certificates: TrainingCertificateDTO[];
}> {
  const todayYmd = todayYmdLocal();
  const rows = await prisma.trainingAssignment.findMany({
    where: { workspaceId, employeeId: actor.id },
    orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
    include: ASSIGNMENT_INCLUDE,
  });

  const assignments = rows.map((r) => mapAssignmentRow(r, todayYmd));
  const certificates = assignments
    .map((a) => a.certificate)
    .filter((c): c is TrainingCertificateDTO => c !== null);

  return { assignments, certificates };
}

export async function updateSelfTrainingProgress(
  actor: AuthUser,
  workspaceId: string,
  input: {
    assignmentId: string;
    progressPct: number;
    activityNote?: string;
  }
): Promise<TrainingAssignmentDTO> {
  const existing = await prisma.trainingAssignment.findUnique({
    where: { id: input.assignmentId },
    include: {
      ...ASSIGNMENT_INCLUDE,
      course: {
        select: {
          ...ASSIGNMENT_INCLUDE.course.select,
          renewalDays: true,
        },
      },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Training assignment not found.', 404);
  }
  assertSelfTrainingAccess(actor.id, existing.employeeId);

  const shouldCompleteSelfPaced =
    !existing.course.hasAssessment && input.progressPct === 100;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.trainingProgress.create({
      data: {
        workspaceId,
        assignmentId: existing.id,
        employeeId: actor.id,
        progressPct: input.progressPct,
        activityNote: input.activityNote ?? '',
      },
    });

    const nextStatus: TrainingAssignmentStatusKey = shouldCompleteSelfPaced
      ? 'COMPLETED'
      : existing.status === 'COMPLETED'
      ? 'COMPLETED'
      : input.progressPct > 0
      ? 'IN_PROGRESS'
      : 'NOT_STARTED';

    const saved = await tx.trainingAssignment.update({
      where: { id: existing.id },
      data: {
        progressPct: input.progressPct,
        status: nextStatus,
        ...(shouldCompleteSelfPaced && !existing.completedAt
          ? { completedAt: new Date() }
          : {}),
      },
      include: ASSIGNMENT_INCLUDE,
    });

    if (shouldCompleteSelfPaced) {
      await issueCertificateInsideTransaction(tx, {
        workspaceId,
        assignmentId: existing.id,
        courseId: existing.courseId,
        renewalDays: existing.course.renewalDays,
        employeeId: actor.id,
        score: null,
        issuedById: existing.trainerId ?? null,
        notes: 'Completed via self-service learning portal.',
      });
    }

    return saved;
  });

  await recordAuditLog({
    actor,
    action: shouldCompleteSelfPaced
      ? 'TRAINING_COMPLETED'
      : 'TRAINING_PROGRESS_UPDATED',
    targetType: 'TRAINING_ASSIGNMENT',
    targetId: updated.id,
    targetLabel: `${existing.course.courseCode} — ${actor.name}`,
    metadata: { progressPct: input.progressPct, status: updated.status },
  });

  return mapAssignmentRow(updated, todayYmdLocal());
}

export async function submitSelfTrainingAssessment(
  actor: AuthUser,
  workspaceId: string,
  input: {
    assignmentId: string;
    score: number;
    submissionNotes?: string;
  }
): Promise<TrainingAssignmentDTO> {
  const existing = await prisma.trainingAssignment.findUnique({
    where: { id: input.assignmentId },
    include: {
      ...ASSIGNMENT_INCLUDE,
      course: {
        select: {
          ...ASSIGNMENT_INCLUDE.course.select,
          renewalDays: true,
        },
      },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Training assignment not found.', 404);
  }
  assertSelfTrainingAccess(actor.id, existing.employeeId);

  const { passed } = evaluateAssessmentResult(
    input.score,
    existing.course.passingScore
  );

  const updated = await prisma.$transaction(async (tx) => {
    await tx.trainingAssessment.create({
      data: {
        workspaceId,
        assignmentId: existing.id,
        employeeId: actor.id,
        score: input.score,
        maxScore: 100,
        passed,
        submissionNotes: input.submissionNotes ?? '',
      },
    });

    const nextStatus: TrainingAssignmentStatusKey = passed
      ? 'COMPLETED'
      : 'FAILED';

    const saved = await tx.trainingAssignment.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        latestScore: input.score,
        progressPct: passed ? 100 : Math.max(existing.progressPct, 90),
        completedAt: passed ? new Date() : existing.completedAt,
      },
      include: ASSIGNMENT_INCLUDE,
    });

    if (passed) {
      await issueCertificateInsideTransaction(tx, {
        workspaceId,
        assignmentId: existing.id,
        courseId: existing.courseId,
        renewalDays: existing.course.renewalDays,
        employeeId: actor.id,
        score: input.score,
        issuedById: existing.trainerId ?? null,
        notes: `Passed assessment with ${input.score}/100.`,
      });
    }

    return saved;
  });

  await recordAuditLog({
    actor,
    action: passed ? 'TRAINING_ASSESSMENT_PASSED' : 'TRAINING_ASSESSMENT_FAILED',
    targetType: 'TRAINING_ASSIGNMENT',
    targetId: updated.id,
    targetLabel: `${existing.course.courseCode} — ${actor.name}`,
    metadata: { score: input.score, passed },
  });

  return mapAssignmentRow(updated, todayYmdLocal());
}

export async function reviewTrainingAssignmentCompletion(
  actor: AuthUser,
  workspaceId: string,
  input: {
    assignmentId: string;
    status: 'COMPLETED' | 'FAILED' | 'IN_PROGRESS';
    score?: number | null;
    reviewerFeedback?: string;
    certificateDocumentId?: string | null;
    certificateNotes?: string;
  }
): Promise<TrainingAssignmentDTO> {
  const existing = await prisma.trainingAssignment.findUnique({
    where: { id: input.assignmentId },
    include: {
      ...ASSIGNMENT_INCLUDE,
      course: {
        select: {
          ...ASSIGNMENT_INCLUDE.course.select,
          renewalDays: true,
        },
      },
    },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Training assignment not found.', 404);
  }

  if (input.certificateDocumentId) {
    const doc = await prisma.employeeDocument.findUnique({
      where: { id: input.certificateDocumentId },
      select: { workspaceId: true, employeeId: true, archivedAt: true },
    });
    if (
      !doc ||
      doc.workspaceId !== workspaceId ||
      doc.employeeId !== existing.employeeId ||
      doc.archivedAt
    ) {
      throw new AuthError(
        'Certificate document must belong to this employee’s Employee Document Vault.',
        400
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.trainingAssignment.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        progressPct: input.status === 'COMPLETED' ? 100 : existing.progressPct,
        ...(input.score !== undefined ? { latestScore: input.score } : {}),
        ...(input.reviewerFeedback !== undefined
          ? { reviewerFeedback: input.reviewerFeedback }
          : {}),
        ...(input.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
      include: ASSIGNMENT_INCLUDE,
    });

    if (input.status === 'COMPLETED') {
      await issueCertificateInsideTransaction(tx, {
        workspaceId,
        assignmentId: existing.id,
        courseId: existing.courseId,
        renewalDays: existing.course.renewalDays,
        employeeId: existing.employeeId,
        score: input.score ?? existing.latestScore,
        issuedById: actor.id,
        documentId: input.certificateDocumentId,
        notes:
          input.certificateNotes ||
          input.reviewerFeedback ||
          'Verified and certified by HR/Trainer.',
      });

      await createDeduplicatedNotification(tx, {
        workspaceId,
        actorId: actor.id,
        category: 'HR',
        eventType: 'HR_TRAINING_COMPLETED',
        severity: 'SUCCESS',
        userId: existing.employeeId,
        title: `Training completed & certified: ${existing.course.title}`,
        message: `Your training completion for ${existing.course.courseCode} has been verified.`,
        link: '/dashboard/my-training',
        targetId: existing.id,
        targetType: 'TRAINING_ASSIGNMENT',
      });
    }

    return saved;
  });

  await recordAuditLog({
    actor,
    action:
      input.status === 'COMPLETED'
        ? 'TRAINING_CERTIFICATE_ISSUED'
        : 'TRAINING_REVIEWED',
    targetType: 'TRAINING_CERTIFICATE',
    targetId: updated.id,
    targetLabel: `${existing.course.courseCode} — ${existing.employee.name}`,
    metadata: { status: input.status, score: input.score ?? null },
  });

  return mapAssignmentRow(updated, todayYmdLocal());
}

/**
 * Generates deduplicated deadline & overdue reminders for both onboarding tasks
 * and training assignments. Never sends duplicate alerts on repeated clicks.
 */
export async function generateOnboardingAndTrainingReminders(
  actor: AuthUser,
  workspaceId: string
): Promise<{
  onboardingRemindersSent: number;
  trainingRemindersSent: number;
}> {
  const todayYmd = todayYmdLocal();
  const soonYmd = computeOffsetDateYmd(todayYmd, 3);
  const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [dueOnboardingItems, dueTrainings] = await Promise.all([
    prisma.employeeOnboardingItem.findMany({
      where: {
        workspaceId,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        dueDate: { lte: soonYmd },
        onboarding: {
          status: { in: ['NOT_STARTED', 'IN_PROGRESS'] },
          employee: { status: 'ACTIVE', deletedAt: null },
        },
        OR: [{ lastRemindedAt: null }, { lastRemindedAt: { lt: cutoff24h } }],
      },
      include: {
        onboarding: {
          select: {
            id: true,
            onboardingCode: true,
            employeeId: true,
            hrOwnerId: true,
            managerId: true,
            employee: { select: { name: true } },
          },
        },
      },
      take: 50,
    }),
    prisma.trainingAssignment.findMany({
      where: {
        workspaceId,
        status: { in: ['NOT_STARTED', 'IN_PROGRESS', 'FAILED'] },
        dueDate: { not: null, lte: soonYmd },
        employee: { status: 'ACTIVE', deletedAt: null },
        OR: [{ lastRemindedAt: null }, { lastRemindedAt: { lt: cutoff24h } }],
      },
      include: {
        course: { select: { courseCode: true, title: true } },
      },
      take: 50,
    }),
  ]);

  const onboardingNotifications: Array<{
    workspaceId: string;
    actorId: string;
    category: 'HR';
    eventType: 'HR_ONBOARDING_REMINDER';
    severity: 'WARNING' | 'URGENT';
    userId: string;
    title: string;
    message: string;
    link: string;
    targetId: string;
    targetType: string;
  }> = [];
  const onboardingItemIdsToStamp: string[] = [];

  for (const item of dueOnboardingItems) {
    const overdue = item.dueDate < todayYmd;
    const recipientId =
      item.assignedToId ||
      (item.ownerType === 'EMPLOYEE'
        ? item.onboarding.employeeId
        : item.ownerType === 'MANAGER'
        ? item.onboarding.managerId
        : item.onboarding.hrOwnerId);
    if (!recipientId) continue;

    onboardingItemIdsToStamp.push(item.id);
    onboardingNotifications.push({
      workspaceId,
      actorId: actor.id,
      category: 'HR',
      eventType: 'HR_ONBOARDING_REMINDER',
      severity: overdue ? 'URGENT' : 'WARNING',
      userId: recipientId,
      title: overdue
        ? `Overdue onboarding task: ${item.title}`
        : `Upcoming onboarding task due: ${item.title}`,
      message: `${item.onboarding.employee.name} (${item.onboarding.onboardingCode}) — due ${item.dueDate}.`,
      link:
        recipientId === item.onboarding.employeeId
          ? '/dashboard/my-onboarding'
          : `/hr/onboarding/${item.onboarding.id}`,
      targetId: item.id,
      targetType: 'EMPLOYEE_ONBOARDING',
    });
  }

  const trainingNotifications = dueTrainings.map((assign) => {
    const overdue = Boolean(assign.dueDate && assign.dueDate < todayYmd);
    return {
      workspaceId,
      actorId: actor.id,
      category: 'HR' as const,
      eventType: 'HR_TRAINING_REMINDER',
      severity: (overdue ? 'URGENT' : 'WARNING') as 'URGENT' | 'WARNING',
      userId: assign.employeeId,
      title: overdue
        ? `Overdue training: ${assign.course.title}`
        : `Upcoming training deadline: ${assign.course.title}`,
      message: `${assign.course.courseCode} is due on ${assign.dueDate}.`,
      link: '/dashboard/my-training',
      targetId: assign.id,
      targetType: 'TRAINING_ASSIGNMENT',
    };
  });

  const nowStamp = new Date();
  const [onboardingRemindersSent, trainingRemindersSent] = await Promise.all([
    createDeduplicatedNotificationsBatch(prisma, onboardingNotifications),
    createDeduplicatedNotificationsBatch(prisma, trainingNotifications),
  ]);

  await Promise.all([
    onboardingItemIdsToStamp.length > 0
      ? prisma.employeeOnboardingItem.updateMany({
          where: { id: { in: onboardingItemIdsToStamp } },
          data: { lastRemindedAt: nowStamp },
        })
      : Promise.resolve(),
    dueTrainings.length > 0
      ? prisma.trainingAssignment.updateMany({
          where: { id: { in: dueTrainings.map((t) => t.id) } },
          data: { lastRemindedAt: nowStamp },
        })
      : Promise.resolve(),
  ]);

  await recordAuditLog({
    actor,
    action: 'HR_REMINDERS_DISPATCHED',
    targetType: 'EMPLOYEE_ONBOARDING',
    targetId: workspaceId,
    targetLabel: 'Onboarding & Training Reminder Sweep',
    metadata: { onboardingRemindersSent, trainingRemindersSent },
  });

  return { onboardingRemindersSent, trainingRemindersSent };
}
