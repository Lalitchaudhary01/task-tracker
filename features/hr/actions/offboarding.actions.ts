'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireHrContext } from '../lib/authorization';
import {
  cancelOffboardingSchema,
  completeOffboardingSchema,
  createOffboardingTemplateSchema,
  decideOffboardingApprovalSchema,
  executeHandoverSchema,
  hrEntityIdSchema,
  initiateOffboardingSchema,
  offboardingListQuerySchema,
  updateOffboardingTaskSchema,
} from '../schemas/hr.schemas';
import {
  cancelOffboardingCase,
  completeOffboardingCase,
  createOffboardingTemplate,
  decideOffboardingApproval,
  executeProjectAndTaskHandover,
  getOffboardingCaseDetail,
  getOffboardingDashboardData,
  initiateOffboardingCase,
  listOffboardingTemplates,
  updateOffboardingTask,
} from '../services/offboarding.service';
import type {
  OffboardingApprovalDTO,
  OffboardingApprovalTypeKey,
  OffboardingCaseDetailDTO,
  OffboardingCaseDTO,
  OffboardingCaseStatusKey,
  OffboardingChecklistTemplateDTO,
  OffboardingDashboardDTO,
  OffboardingExitTypeKey,
  OffboardingTaskDTO,
  OffboardingTaskStatusKey,
} from '../types';

export async function getOffboardingDashboardAction(input?: {
  search?: string;
  status?: 'ALL' | OffboardingCaseStatusKey;
  exitType?: 'ALL' | OffboardingExitTypeKey;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<OffboardingDashboardDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.offboarding.view',
      'hr.offboarding.create',
      'hr.offboarding.manage',
      'hr.offboarding.approve',
      'hr.offboarding.complete',
    ]);
    const parsed = offboardingListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid offboarding filters.',
      };
    }
    const data = await getOffboardingDashboardData(
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load offboarding dashboard.'),
    };
  }
}

export async function getOffboardingCaseDetailAction(
  caseId: string
): Promise<ActionResult<OffboardingCaseDetailDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.offboarding.view',
      'hr.offboarding.create',
      'hr.offboarding.manage',
      'hr.offboarding.approve',
      'hr.offboarding.complete',
    ]);
    const parsedId = hrEntityIdSchema.safeParse(caseId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid offboarding case ID.' };
    }
    const data = await getOffboardingCaseDetail(
      context.workspaceId,
      parsedId.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load offboarding case.'),
    };
  }
}

export async function initiateOffboardingCaseAction(input: {
  employeeId: string;
  initiationDate: string;
  lastWorkingDay: string;
  noticePeriodDays?: number;
  exitType: OffboardingExitTypeKey;
  exitReason: string;
  hrOwnerId?: string | null;
  managerId?: string | null;
  templateId?: string | null;
  internalRemarks?: string;
}): Promise<ActionResult<OffboardingCaseDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.offboarding.create',
      'hr.offboarding.manage',
    ]);
    const parsed = initiateOffboardingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid offboarding initiation payload.',
      };
    }
    const data = await initiateOffboardingCase(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to initiate offboarding case.'),
    };
  }
}

export async function updateOffboardingTaskAction(input: {
  taskId: string;
  status?: OffboardingTaskStatusKey;
  assignedToId?: string | null;
  dueDate?: string | null;
  remarks?: string;
  documentId?: string | null;
}): Promise<ActionResult<OffboardingTaskDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.manage');
    const parsed = updateOffboardingTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid checklist task update.',
      };
    }
    const data = await updateOffboardingTask(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update checklist task.'),
    };
  }
}

export async function executeOffboardingHandoverAction(input: {
  caseId: string;
  projectOwnerTransfers?: Array<{ projectId: string; newOwnerId: string }>;
  removeMembershipProjectIds?: string[];
  openTasksReassignToUserId?: string | null;
  reportingReassignToUserId?: string | null;
  leadTeamReassignToUserId?: string | null;
}): Promise<
  ActionResult<{
    transferredProjects: number;
    removedMemberships: number;
    reassignedOpenTasks: number;
    reassignedReports: number;
  }>
> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.manage');
    const parsed = executeHandoverSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid handover payload.',
      };
    }
    const data = await executeProjectAndTaskHandover(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to execute handover.'),
    };
  }
}

export async function decideOffboardingApprovalAction(input: {
  caseId: string;
  approvalType: OffboardingApprovalTypeKey;
  decision: 'APPROVED' | 'REJECTED';
  comments?: string;
}): Promise<ActionResult<OffboardingApprovalDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.approve');
    const parsed = decideOffboardingApprovalSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid approval payload.',
      };
    }
    const data = await decideOffboardingApproval(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to record approval decision.'),
    };
  }
}

export async function completeOffboardingCaseAction(input: {
  caseId: string;
  overrideUsed?: boolean;
  overrideReason?: string;
}): Promise<ActionResult<OffboardingCaseDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.complete');
    const parsed = completeOffboardingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid completion request.',
      };
    }
    const data = await completeOffboardingCase(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to complete offboarding case.'),
    };
  }
}

export async function cancelOffboardingCaseAction(input: {
  caseId: string;
  reason: string;
}): Promise<ActionResult<OffboardingCaseDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.manage');
    const parsed = cancelOffboardingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Cancellation reason required.',
      };
    }
    const data = await cancelOffboardingCase(
      user,
      context.workspaceId,
      parsed.data.caseId,
      parsed.data.reason
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to cancel offboarding case.'),
    };
  }
}

export async function listOffboardingTemplatesAction(): Promise<
  ActionResult<OffboardingChecklistTemplateDTO[]>
> {
  try {
    const { context } = await requireHrContext([
      'hr.offboarding.view',
      'hr.offboarding.create',
      'hr.offboarding.manage',
    ]);
    const data = await listOffboardingTemplates(context.workspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load checklist templates.'),
    };
  }
}

export async function createOffboardingTemplateAction(input: {
  name: string;
  description?: string;
  exitType?: OffboardingExitTypeKey | null;
  items: Array<{
    title: string;
    description?: string;
    defaultRoleHint: 'HR' | 'MANAGER' | 'FINANCE' | 'IT';
    dueDaysOffset: number;
    isRequired: boolean;
  }>;
}): Promise<ActionResult<OffboardingChecklistTemplateDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.offboarding.manage');
    const parsed = createOffboardingTemplateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid checklist template.',
      };
    }
    const data = await createOffboardingTemplate(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create checklist template.'),
    };
  }
}
