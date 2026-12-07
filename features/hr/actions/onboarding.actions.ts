'use server';

import {
  getActionErrorMessage,
  requireAuth,
} from '@/lib/rbac';
import type { ActionResult, EmploymentType } from '@/types';
import { DEFAULT_HR_WORKSPACE_ID } from '../constants/navigation';
import { requireHrContext } from '../lib/authorization';
import {
  acknowledgePolicySchema,
  assignEmployeeOnboardingSchema,
  createOnboardingTemplateSchema,
  hrEntityIdSchema,
  listOnboardingTemplatesOptionsSchema,
  onboardingListQuerySchema,
  selfCompleteOnboardingItemSchema,
  toggleOnboardingTemplateStateSchema,
  updateOnboardingItemSchema,
  updateOnboardingRecordStatusSchema,
  updateOnboardingTemplateSchema,
} from '../schemas/hr.schemas';
import {
  acknowledgeOnboardingPolicy,
  createOnboardingTemplate,
  duplicateOnboardingTemplate,
  getEmployeeOnboardingDetail,
  getMyOnboardingDetail,
  getOnboardingDashboardData,
  initiateEmployeeOnboarding,
  listOnboardingTemplates,
  toggleOnboardingTemplateState,
  updateOnboardingItemByHr,
  updateOnboardingRecordStatus,
  updateOnboardingTemplate,
  updateSelfOnboardingItem,
} from '../services/onboarding.service';
import { generateOnboardingAndTrainingReminders } from '../services/training.service';
import type {
  EmployeeDocumentCategoryKey,
  EmployeeOnboardingDetailDTO,
  EmployeeOnboardingItemDTO,
  EmployeeOnboardingSummaryDTO,
  OnboardingAcknowledgementDTO,
  OnboardingDashboardDTO,
  OnboardingItemStatusKey,
  OnboardingOwnerTypeKey,
  OnboardingPhaseKey,
  OnboardingRecordStatusKey,
  OnboardingTemplateDTO,
} from '../types';

export async function getOnboardingDashboardAction(input?: {
  search?: string;
  status?: 'ALL' | OnboardingRecordStatusKey;
  departmentId?: string;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<OnboardingDashboardDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.onboarding.view',
      'hr.onboarding.manage',
      'hr.onboarding.assign',
      'hr.onboarding.complete',
    ]);
    const parsed = onboardingListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid onboarding query.',
      };
    }
    const data = await getOnboardingDashboardData(
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load onboarding dashboard.'),
    };
  }
}

export async function listOnboardingTemplatesAction(options?: {
  includeArchived?: boolean;
  activeOnly?: boolean;
}): Promise<ActionResult<OnboardingTemplateDTO[]>> {
  try {
    const user = await requireAuth();
    // Allow users.create actors (during Add Employee) or HR onboarding readers to fetch templates
    if (
      !user.isAdmin &&
      !user.permissions.includes('users.create') &&
      !user.permissions.some((p) => p.startsWith('hr.onboarding.')) &&
      !user.permissions.includes('hr.view')
    ) {
      return {
        ok: false,
        error: 'Forbidden: missing onboarding template view permissions.',
      };
    }
    const parsedOpts = listOnboardingTemplatesOptionsSchema.safeParse(options);
    if (!parsedOpts.success) {
      return { ok: false, error: 'Invalid template list options.' };
    }
    const data = await listOnboardingTemplates(
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID,
      parsedOpts.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load onboarding templates.'),
    };
  }
}

export async function createOnboardingTemplateAction(input: {
  name: string;
  description: string;
  departmentId?: string | null;
  roleId?: string | null;
  employmentType?: EmploymentType | null;
  requiredDocCategories: EmployeeDocumentCategoryKey[];
  policyTitle?: string;
  policySummary?: string;
  items: Array<{
    phase: OnboardingPhaseKey;
    title: string;
    description: string;
    ownerType: OnboardingOwnerTypeKey;
    assignedUserId?: string | null;
    dueDaysOffset: number;
    isMandatory: boolean;
    requiresDocument: boolean;
    documentCategory?: EmployeeDocumentCategoryKey | null;
  }>;
}): Promise<ActionResult<OnboardingTemplateDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.onboarding.manage');
    const parsed = createOnboardingTemplateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid onboarding template.',
      };
    }
    const data = await createOnboardingTemplate(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create onboarding template.'),
    };
  }
}

export async function updateOnboardingTemplateAction(input: {
  templateId: string;
  name: string;
  description: string;
  departmentId?: string | null;
  roleId?: string | null;
  employmentType?: EmploymentType | null;
  requiredDocCategories: EmployeeDocumentCategoryKey[];
  policyTitle?: string;
  policySummary?: string;
  isActive?: boolean;
  items: Array<{
    phase: OnboardingPhaseKey;
    title: string;
    description: string;
    ownerType: OnboardingOwnerTypeKey;
    assignedUserId?: string | null;
    dueDaysOffset: number;
    isMandatory: boolean;
    requiresDocument: boolean;
    documentCategory?: EmployeeDocumentCategoryKey | null;
  }>;
}): Promise<ActionResult<OnboardingTemplateDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.onboarding.manage');
    const parsed = updateOnboardingTemplateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid template payload.',
      };
    }
    const data = await updateOnboardingTemplate(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update onboarding template.'),
    };
  }
}

export async function duplicateOnboardingTemplateAction(
  templateId: string
): Promise<ActionResult<OnboardingTemplateDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.onboarding.manage');
    const idCheck = hrEntityIdSchema.safeParse(templateId);
    if (!idCheck.success) {
      return { ok: false, error: 'Invalid template ID.' };
    }
    const data = await duplicateOnboardingTemplate(
      user,
      context.workspaceId,
      idCheck.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to duplicate onboarding template.'),
    };
  }
}

export async function toggleOnboardingTemplateStateAction(input: {
  templateId: string;
  isActive?: boolean;
  isArchived?: boolean;
}): Promise<ActionResult<OnboardingTemplateDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.onboarding.manage');
    const parsed = toggleOnboardingTemplateStateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid template state payload.',
      };
    }
    const data = await toggleOnboardingTemplateState(
      user,
      context.workspaceId,
      parsed.data.templateId,
      {
        isActive: parsed.data.isActive,
        isArchived: parsed.data.isArchived,
      }
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update template state.'),
    };
  }
}

export async function initiateEmployeeOnboardingAction(input: {
  employeeId: string;
  templateId?: string | null;
  joiningDate: string;
  hrOwnerId?: string | null;
  managerId?: string | null;
  hrNotes?: string;
}): Promise<ActionResult<EmployeeOnboardingSummaryDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.onboarding.assign',
      'hr.onboarding.manage',
    ]);
    const parsed = assignEmployeeOnboardingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid onboarding details.',
      };
    }
    const data = await initiateEmployeeOnboarding(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to initiate employee onboarding.'),
    };
  }
}

export async function getEmployeeOnboardingDetailAction(
  onboardingId: string
): Promise<ActionResult<EmployeeOnboardingDetailDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.onboarding.view',
      'hr.onboarding.manage',
      'hr.onboarding.assign',
      'hr.onboarding.complete',
    ]);
    const idCheck = hrEntityIdSchema.safeParse(onboardingId);
    if (!idCheck.success) {
      return { ok: false, error: 'Invalid onboarding ID.' };
    }
    const data = await getEmployeeOnboardingDetail(
      context.workspaceId,
      idCheck.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load onboarding record.'),
    };
  }
}

export async function updateOnboardingItemByHrAction(input: {
  itemId: string;
  status?: OnboardingItemStatusKey;
  assignedToId?: string | null;
  dueDate?: string;
  employeeNotes?: string;
  reviewerComments?: string;
  documentId?: string | null;
}): Promise<ActionResult<EmployeeOnboardingItemDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.onboarding.manage',
      'hr.onboarding.complete',
    ]);
    const parsed = updateOnboardingItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid checklist item update.',
      };
    }
    const data = await updateOnboardingItemByHr(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update checklist item.'),
    };
  }
}

export async function updateOnboardingRecordStatusAction(input: {
  onboardingId: string;
  status: OnboardingRecordStatusKey;
  holdReason?: string;
  hrNotes?: string;
}): Promise<ActionResult<EmployeeOnboardingSummaryDTO>> {
  try {
    const parsed = updateOnboardingRecordStatusSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid status update.',
      };
    }
    const required =
      parsed.data.status === 'COMPLETED'
        ? (['hr.onboarding.complete'] as const)
        : (['hr.onboarding.manage', 'hr.onboarding.complete'] as const);
    const { user, context } = await requireHrContext([...required]);
    const data = await updateOnboardingRecordStatus(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update onboarding status.'),
    };
  }
}

export async function getMyOnboardingAction(): Promise<
  ActionResult<EmployeeOnboardingDetailDTO | null>
> {
  try {
    const user = await requireAuth();
    const data = await getMyOnboardingDetail(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load your onboarding checklist.'),
    };
  }
}

export async function selfUpdateOnboardingItemAction(input: {
  itemId: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  employeeNotes?: string;
  documentId?: string | null;
}): Promise<ActionResult<EmployeeOnboardingItemDTO>> {
  try {
    const user = await requireAuth();
    const parsed = selfCompleteOnboardingItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid self-service task update.',
      };
    }
    const data = await updateSelfOnboardingItem(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update your onboarding task.'),
    };
  }
}

export async function acknowledgeOnboardingPolicyAction(input: {
  onboardingId: string;
  policyKey?: string;
  notes?: string;
}): Promise<ActionResult<OnboardingAcknowledgementDTO>> {
  try {
    const user = await requireAuth();
    const parsed = acknowledgePolicySchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid policy acknowledgement.',
      };
    }
    const data = await acknowledgeOnboardingPolicy(
      user,
      user.workspaceId || DEFAULT_HR_WORKSPACE_ID,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to record policy acknowledgement.'),
    };
  }
}

export async function runHrRemindersSweepAction(): Promise<
  ActionResult<{
    onboardingRemindersSent: number;
    trainingRemindersSent: number;
  }>
> {
  try {
    const { user, context } = await requireHrContext([
      'hr.onboarding.manage',
      'hr.onboarding.assign',
      'hr.training.manage',
      'hr.training.assign',
    ]);
    const data = await generateOnboardingAndTrainingReminders(
      user,
      context.workspaceId
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to generate HR reminders.'),
    };
  }
}
