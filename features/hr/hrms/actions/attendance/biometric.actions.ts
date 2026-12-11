'use server';

import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import { enrollBiometricSchema, selfEnrollFirstTimeSchema } from '../../schemas';
import {
  acceptEmployeeBiometricConsent,
  enrollEmployeeBiometrics,
  getEmployeeBiometricStatus,
  listWorkspaceBiometricStatuses,
  registerMyFirstFaceBiometrics,
  resetEmployeeBiometrics,
  withdrawEmployeeBiometricConsent,
} from '../../services/biometric/biometric.service';
import type { BiometricRosterResponseDTO, BiometricStatusDTO } from '../../types';

export async function getMyBiometricStatusAction(): Promise<
  ActionResult<BiometricStatusDTO>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const status = await getEmployeeBiometricStatus(workspaceId, user.id);
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load biometric status.'),
    };
  }
}

export async function acceptBiometricConsentAction(
  policyVersion?: string
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const status = await acceptEmployeeBiometricConsent({
      actor: user,
      workspaceId,
      policyVersion,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to record biometric consent.'),
    };
  }
}

export async function withdrawBiometricConsentAction(
  targetUserId?: string
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    let effectiveTargetId = user.id;

    if (targetUserId && targetUserId !== user.id) {
      const { context } = await requireHrContext([
        'hr.attendance.enroll',
        'hr.attendance.manage',
      ]);
      if (context.workspaceId !== workspaceId) {
        return { ok: false, error: 'Workspace mismatch.' };
      }
      effectiveTargetId = targetUserId;
    }

    const status = await withdrawEmployeeBiometricConsent({
      actor: user,
      workspaceId,
      targetUserId: effectiveTargetId,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to withdraw biometric consent.'),
    };
  }
}

export async function getEmployeeBiometricStatusAction(
  targetUserId: string
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.attendance.enroll',
      'hr.attendance.manage',
    ]);
    const status = await getEmployeeBiometricStatus(
      context.workspaceId,
      targetUserId
    );
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load employee biometric status.'),
    };
  }
}

export async function listBiometricStatusesAction(params?: {
  departmentId?: string;
  search?: string;
  enrollmentStatus?: 'ALL' | 'COMPLETED' | 'PENDING';
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<BiometricRosterResponseDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.attendance.enroll',
      'hr.attendance.manage',
    ]);
    const list = await listWorkspaceBiometricStatuses({
      workspaceId: context.workspaceId,
      departmentId: params?.departmentId,
      search: params?.search,
      enrollmentStatus: params?.enrollmentStatus,
      page: params?.page,
      pageSize: params?.pageSize,
    });
    return { ok: true, data: list };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load biometric roster.'),
    };
  }
}

export async function registerMyFirstFaceAction(
  input: unknown
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const parsed = selfEnrollFirstTimeSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid face registration payload.',
      };
    }

    const status = await registerMyFirstFaceBiometrics({
      actor: user,
      workspaceId,
      descriptors: parsed.data.descriptors,
      acceptConsent: parsed.data.acceptConsent,
      referenceSnapshotDataUrl: parsed.data.referenceSnapshotDataUrl,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to register your face biometrics.'),
    };
  }
}

export async function enrollBiometricAction(
  input: unknown
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.attendance.enroll',
      'hr.attendance.manage',
    ]);
    const parsed = enrollBiometricSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid biometric enrollment payload.',
      };
    }

    const status = await enrollEmployeeBiometrics({
      actor: user,
      workspaceId: context.workspaceId,
      targetUserId: parsed.data.targetUserId,
      descriptors: parsed.data.descriptors,
      referenceSnapshotDataUrl: parsed.data.referenceSnapshotDataUrl,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to enroll employee face biometric.'),
    };
  }
}

export async function resetBiometricAction(
  targetUserId: string
): Promise<ActionResult<BiometricStatusDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.attendance.enroll',
      'hr.attendance.manage',
    ]);
    const status = await resetEmployeeBiometrics({
      actor: user,
      workspaceId: context.workspaceId,
      targetUserId,
    });
    return { ok: true, data: status };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to reset employee biometric data.'),
    };
  }
}
