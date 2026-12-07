'use server';

import {
  getActionErrorMessage,
  requireAuth,
} from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { DEFAULT_HR_WORKSPACE_ID } from '../constants/navigation';
import { requireHrContext } from '../lib/authorization';
import {
  assignTrainingSchema,
  createTrainingCourseSchema,
  hrEntityIdSchema,
  reviewTrainingCompletionSchema,
  submitTrainingAssessmentSchema,
  toggleTrainingCourseArchiveSchema,
  trainingAssignmentsQuerySchema,
  trainingCoursesQuerySchema,
  updateTrainingCourseSchema,
  updateTrainingProgressSchema,
} from '../schemas/hr.schemas';
import {
  assignTrainingCourse,
  createTrainingCourse,
  getMyTrainingPortalData,
  getTrainingAssignmentDetail,
  getTrainingDashboardData,
  listTrainingCourses,
  reviewTrainingAssignmentCompletion,
  submitSelfTrainingAssessment,
  toggleTrainingCourseArchive,
  updateSelfTrainingProgress,
  updateTrainingCourse,
} from '../services/training.service';
import type {
  TrainingAssignmentDetailDTO,
  TrainingAssignmentDTO,
  TrainingAssignmentStatusKey,
  TrainingCertificateDTO,
  TrainingCourseDTO,
  TrainingDashboardDTO,
} from '../types';

export async function getTrainingDashboardAction(input?: {
  search?: string;
  status?: 'ALL' | TrainingAssignmentStatusKey;
  courseId?: string;
  overdueOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<TrainingDashboardDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.training.view',
      'hr.training.manage',
      'hr.training.assign',
      'hr.training.complete',
    ]);
    const parsed = trainingAssignmentsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid training query.',
      };
    }
    const data = await getTrainingDashboardData(
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load training dashboard.'),
    };
  }
}

export async function listTrainingCoursesAction(input?: {
  search?: string;
  category?: string;
  mandatory?: 'ALL' | 'MANDATORY' | 'OPTIONAL';
  includeArchived?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    courses: TrainingCourseDTO[];
    total: number;
    page: number;
    pageSize: number;
  }>
> {
  try {
    const { context } = await requireHrContext([
      'hr.training.view',
      'hr.training.manage',
      'hr.training.assign',
      'hr.training.complete',
    ]);
    const parsed = trainingCoursesQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid course query.',
      };
    }
    const data = await listTrainingCourses(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load training courses.'),
    };
  }
}

export async function createTrainingCourseAction(input: {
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
}): Promise<ActionResult<TrainingCourseDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.training.manage');
    const parsed = createTrainingCourseSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid training course input.',
      };
    }
    const data = await createTrainingCourse(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create training course.'),
    };
  }
}

export async function updateTrainingCourseAction(input: {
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
}): Promise<ActionResult<TrainingCourseDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.training.manage');
    const parsed = updateTrainingCourseSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid training course update.',
      };
    }
    const data = await updateTrainingCourse(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update training course.'),
    };
  }
}

export async function toggleTrainingCourseArchiveAction(input: {
  courseId: string;
  isArchived: boolean;
}): Promise<ActionResult<TrainingCourseDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.training.manage');
    const parsed = toggleTrainingCourseArchiveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid archive payload.',
      };
    }
    const data = await toggleTrainingCourseArchive(
      user,
      context.workspaceId,
      parsed.data.courseId,
      parsed.data.isArchived
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update archive state.'),
    };
  }
}

export async function assignTrainingCourseAction(input: {
  courseId: string;
  targetScope: 'EMPLOYEES' | 'DEPARTMENT' | 'TEAM';
  employeeIds: string[];
  departmentId?: string | null;
  teamId?: string | null;
  trainerId?: string | null;
  dueDate?: string | null;
  notes?: string;
}): Promise<ActionResult<{ createdCount: number; skippedExistingCount: number }>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.training.assign',
      'hr.training.manage',
    ]);
    const parsed = assignTrainingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid training assignment.',
      };
    }
    const data = await assignTrainingCourse(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to assign training course.'),
    };
  }
}

export async function getTrainingAssignmentDetailAction(
  assignmentId: string
): Promise<ActionResult<TrainingAssignmentDetailDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.training.view',
      'hr.training.manage',
      'hr.training.assign',
      'hr.training.complete',
    ]);
    const idCheck = hrEntityIdSchema.safeParse(assignmentId);
    if (!idCheck.success) {
      return { ok: false, error: 'Invalid assignment ID.' };
    }
    const data = await getTrainingAssignmentDetail(
      context.workspaceId,
      idCheck.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load training details.'),
    };
  }
}

export async function reviewTrainingCompletionAction(input: {
  assignmentId: string;
  status: 'COMPLETED' | 'FAILED' | 'IN_PROGRESS';
  score?: number | null;
  reviewerFeedback?: string;
  certificateDocumentId?: string | null;
  certificateNotes?: string;
}): Promise<ActionResult<TrainingAssignmentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.training.complete');
    const parsed = reviewTrainingCompletionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid completion review.',
      };
    }
    const data = await reviewTrainingAssignmentCompletion(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to review training completion.'),
    };
  }
}

export async function getMyTrainingPortalAction(): Promise<
  ActionResult<{
    assignments: TrainingAssignmentDTO[];
    certificates: TrainingCertificateDTO[];
  }>
> {
  try {
    const user = await requireAuth();
    const data = await getMyTrainingPortalData(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load your training courses.'),
    };
  }
}

export async function updateSelfTrainingProgressAction(input: {
  assignmentId: string;
  progressPct: number;
  activityNote?: string;
}): Promise<ActionResult<TrainingAssignmentDTO>> {
  try {
    const user = await requireAuth();
    const parsed = updateTrainingProgressSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid progress payload.',
      };
    }
    const data = await updateSelfTrainingProgress(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update training progress.'),
    };
  }
}

export async function submitSelfTrainingAssessmentAction(input: {
  assignmentId: string;
  score: number;
  submissionNotes?: string;
}): Promise<ActionResult<TrainingAssignmentDTO>> {
  try {
    const user = await requireAuth();
    const parsed = submitTrainingAssessmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid assessment submission.',
      };
    }
    const data = await submitSelfTrainingAssessment(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to submit training assessment.'),
    };
  }
}
