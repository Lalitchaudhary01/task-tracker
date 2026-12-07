'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import type {
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
} from '@/features/hr/types';
import type { TeamMember } from '@/types';

interface UserLifecycleModalsProps {
  userToDeactivate: HrEmployeeDTO | null;
  userToDelete: HrEmployeeDTO | null;
  depLoading: boolean;
  depSummary: HrEmployeeDependencySummaryDTO | null;
  lifecycleBusy: boolean;
  hasOutstandingWork: boolean;
  reassignTargetId: string;
  onChangeReassignTargetId: (value: string) => void;
  acknowledgeOutstanding: boolean;
  onChangeAcknowledgeOutstanding: (checked: boolean) => void;
  activeSuccessorCandidates: TeamMember[];
  onCloseDeactivate: () => void;
  onConfirmDeactivate: () => void;
  onCloseDelete: () => void;
  onConfirmSoftDelete: () => void;
}

export function UserLifecycleModals({
  userToDeactivate,
  userToDelete,
  depLoading,
  depSummary,
  lifecycleBusy,
  hasOutstandingWork,
  reassignTargetId,
  onChangeReassignTargetId,
  acknowledgeOutstanding,
  onChangeAcknowledgeOutstanding,
  activeSuccessorCandidates,
  onCloseDeactivate,
  onConfirmDeactivate,
  onCloseDelete,
  onConfirmSoftDelete,
}: UserLifecycleModalsProps) {
  return (
    <>
      {userToDeactivate && (
        <Modal
          open={Boolean(userToDeactivate)}
          onClose={onCloseDeactivate}
          title={`Deactivate ${userToDeactivate.name}?`}
          subtitle="Deactivation immediately blocks sign-in and revokes all active authentication sessions while preserving task and project history."
          maxWidth="520px"
          footer={
            <>
              <button
                type="button"
                onClick={onCloseDeactivate}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={onConfirmDeactivate}
                className="h-9 rounded-[10px] bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {lifecycleBusy ? 'Deactivating...' : 'Confirm Deactivation'}
              </button>
            </>
          }
        >
          <div className="space-y-3 text-xs text-slate-600">
            {depLoading ? (
              <p className="text-slate-500">
                Checking outstanding assignments and module access...
              </p>
            ) : depSummary ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5 text-amber-900">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Outstanding Assignments &amp; Access
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  <li>Owned projects: {depSummary.ownedProjectCount}</li>
                  <li>Open assigned tasks: {depSummary.openAssignedTaskCount}</li>
                  <li>
                    Led teams / headed departments: {depSummary.ledTeamCount} /{' '}
                    {depSummary.headedDepartmentCount}
                  </li>
                  <li>
                    Active Finance access:{' '}
                    {depSummary.activeFinanceAccess ? 'Yes' : 'No'}
                  </li>
                  <li>
                    Active Drive permissions / Vault memberships:{' '}
                    {depSummary.activeDrivePermissionCount} /{' '}
                    {depSummary.activeVaultMembershipCount}
                  </li>
                </ul>
                <p className="pt-1 text-[11px] text-amber-800">
                  Existing projects, tasks, Finance, Drive, and audit records stay intact. Use the HR Workspace for formal reassignment if needed.
                </p>
              </div>
            ) : null}
          </div>
        </Modal>
      )}

      {userToDelete && (
        <Modal
          open={Boolean(userToDelete)}
          onClose={onCloseDelete}
          title={`Soft-Delete ${userToDelete.name}?`}
          subtitle="Soft deletion preserves all historical tasks, projects, Finance, Drive, and AuditLog records while revoking login and active sessions."
          maxWidth="540px"
          footer={
            <>
              <button
                type="button"
                onClick={onCloseDelete}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  lifecycleBusy ||
                  (hasOutstandingWork &&
                    !reassignTargetId &&
                    !acknowledgeOutstanding)
                }
                onClick={onConfirmSoftDelete}
                className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {lifecycleBusy ? 'Processing...' : 'Confirm Soft Delete'}
              </button>
            </>
          }
        >
          <div className="space-y-4 text-xs text-slate-600">
            {depLoading ? (
              <p className="text-slate-500">Checking dependencies...</p>
            ) : depSummary ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="font-semibold text-slate-800">
                  Account Dependency Impact
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div>
                    Owned projects: <strong>{depSummary.ownedProjectCount}</strong>
                  </div>
                  <div>
                    Open tasks: <strong>{depSummary.openAssignedTaskCount}</strong>
                  </div>
                  <div>
                    Completed tasks (preserved):{' '}
                    <strong>{depSummary.completedTaskCount}</strong>
                  </div>
                  <div>
                    Drive / Vault / Finance grants:{' '}
                    <strong>
                      {depSummary.activeDrivePermissionCount +
                        depSummary.activeVaultMembershipCount +
                        (depSummary.activeFinanceAccess ? 1 : 0)}
                    </strong>
                  </div>
                </div>
              </div>
            ) : null}

            {hasOutstandingWork && (
              <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                <div className="font-semibold text-rose-900">
                  Reassign Owned Projects &amp; Open Tasks (Recommended)
                </div>
                <select
                  value={reassignTargetId}
                  onChange={(e) => onChangeReassignTargetId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="">Do not reassign right now</option>
                  {activeSuccessorCandidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} ({candidate.department} ·{' '}
                      {candidate.roleTitle})
                    </option>
                  ))}
                </select>

                {!reassignTargetId && (
                  <label className="flex items-start gap-2 text-[11px] text-rose-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acknowledgeOutstanding}
                      onChange={(e) =>
                        onChangeAcknowledgeOutstanding(e.target.checked)
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-rose-300 text-rose-600"
                    />
                    <span>
                      I confirm soft-deleting without reassignment while leaving existing projects and tasks preserved as historical records.
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
