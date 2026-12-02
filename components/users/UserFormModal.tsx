'use client';

import React, { useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { AvailabilityStatus, TeamMember, UserStatus } from '@/types';
import { formatRoleLabel } from '@/lib/auth-client';

const AVAILABILITIES: AvailabilityStatus[] = [
  'Available',
  'In Meeting',
  'Focus Mode',
  'On Leave',
];

interface UserFormModalProps {
  open: boolean;
  onClose: () => void;
  editingUser?: TeamMember | null;
}

function UserFormBody({
  editingUser,
  onDone,
}: {
  editingUser: TeamMember | null;
  onDone: () => void;
}) {
  const {
    roles,
    departments,
    teams,
    teamMembers,
    permissions,
    currentMember,
    createUser,
    updateUser,
  } = useWorkspace();

  const isAdminActor = Boolean(
    currentMember?.isAdminRole || currentMember?.systemRole === 'ADMIN'
  );

  const defaultRoleId =
    editingUser?.roleId ??
    roles.find((r) => r.name === 'EMPLOYEE')?.id ??
    roles[0]?.id ??
    '';
  const operationalDepartments = departments.filter((d) => d.name !== 'Admin');
  const defaultDeptId =
    editingUser?.departmentId ??
    operationalDepartments.find((d) => d.name === 'IT')?.id ??
    operationalDepartments[0]?.id ??
    departments[0]?.id ??
    '';

  const [name, setName] = useState(editingUser?.name ?? '');
  const [email, setEmail] = useState(editingUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [roleTitle, setRoleTitle] = useState(editingUser?.roleTitle ?? '');
  const [roleId, setRoleId] = useState(defaultRoleId);
  const [departmentId, setDepartmentId] = useState(defaultDeptId);
  const [teamId, setTeamId] = useState(editingUser?.teamId ?? '');
  const [managerId, setManagerId] = useState(editingUser?.managerId ?? '');
  const [teamLeadId, setTeamLeadId] = useState(editingUser?.teamLeadId ?? '');
  const [status, setStatus] = useState<UserStatus>(
    editingUser?.status ?? 'ACTIVE'
  );
  const [availability, setAvailability] = useState<AvailabilityStatus>(
    editingUser?.availability ?? 'Available'
  );
  const [location, setLocation] = useState(
    editingUser?.location ?? 'Bengaluru, IN'
  );
  const [bio, setBio] = useState(editingUser?.bio ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const assignableRoles = roles.filter(
    (r) => isAdminActor || (!r.isAdmin && r.name !== 'ADMIN')
  );

  const managerCandidates = teamMembers.filter(
    (m) =>
      m.id !== editingUser?.id &&
      (m.systemRole === 'ADMIN' || m.systemRole === 'MANAGER')
  );
  const leadCandidates = teamMembers.filter(
    (m) =>
      m.id !== editingUser?.id &&
      (m.systemRole === 'TEAM_LEAD' ||
        m.systemRole === 'MANAGER' ||
        m.systemRole === 'ADMIN')
  );
  const deptTeams = teams.filter(
    (t) => !departmentId || t.departmentId === departmentId
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !roleTitle.trim() || !roleId || !departmentId) {
      setError('Name, email, job title, role, and department are required.');
      return;
    }

    setError('');
    setSubmitting(true);

    if (editingUser) {
      const updated = await updateUser(editingUser.id, {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        roleTitle: roleTitle.trim(),
        ...(permissions.canManageRoles ? { roleId } : {}),
        departmentId,
        teamId: teamId || null,
        managerId: managerId || null,
        teamLeadId: teamLeadId || null,
        status,
        availability,
        location: location.trim(),
        bio: bio.trim(),
      });
      setSubmitting(false);
      if (updated) onDone();
    } else {
      const created = await createUser({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: password.trim() || undefined,
        roleTitle: roleTitle.trim(),
        roleId,
        departmentId,
        teamId: teamId || null,
        managerId: managerId || null,
        teamLeadId: teamLeadId || null,
        status,
        availability,
        location: location.trim() || 'Remote',
        bio: bio.trim(),
      });
      setSubmitting(false);
      if (created) onDone();
    }
  };

  return (
    <form id="user-management-form" onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="user-full-name"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Full Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="user-full-name"
            name="name"
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Riya Kapoor"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-email"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Work Email <span className="text-rose-500">*</span>
          </label>
          <input
            id="user-email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="riya@arthovista.com"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>

        {!editingUser && (
          <div className="min-w-0">
            <label
              htmlFor="user-password"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Initial Password
            </label>
            <input
              id="user-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Default: welcome@123"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
        )}

        <div className="min-w-0">
          <label
            htmlFor="user-job-title"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Job Title <span className="text-rose-500">*</span>
          </label>
          <input
            id="user-job-title"
            name="roleTitle"
            type="text"
            required
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="e.g., Product Designer"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-role"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            RBAC Role
          </label>
          <select
            id="user-role"
            name="roleId"
            value={roleId}
            disabled={editingUser ? !permissions.canManageRoles : false}
            onChange={(e) => setRoleId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
          >
            {assignableRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {formatRoleLabel(r.name)}
                {r.isSystem ? '' : ' (Custom)'}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-department"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Department
          </label>
          <select
            id="user-department"
            name="departmentId"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setTeamId('');
            }}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            {departments
              .filter(
                (d) =>
                  d.name !== 'Admin' ||
                  d.id === editingUser?.departmentId ||
                  Boolean(
                    roles.find((r) => r.id === roleId)?.isAdmin ||
                      roles.find((r) => r.id === roleId)?.name === 'ADMIN'
                  )
              )
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-team"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Team
          </label>
          <select
            id="user-team"
            name="teamId"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            <option value="">No Team Assigned</option>
            {deptTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-manager"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Reporting Manager
          </label>
          <select
            id="user-manager"
            name="managerId"
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            <option value="">None</option>
            {managerCandidates.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({formatRoleLabel(m.systemRole)})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="user-team-lead"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Team Lead
          </label>
          <select
            id="user-team-lead"
            name="teamLeadId"
            value={teamLeadId}
            onChange={(e) => setTeamLeadId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            <option value="">None</option>
            {leadCandidates.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({formatRoleLabel(m.systemRole)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="user-status"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Account Status
          </label>
          <select
            id="user-status"
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as UserStatus)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="user-availability"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Availability
          </label>
          <select
            id="user-availability"
            name="availability"
            value={availability}
            onChange={(e) =>
              setAvailability(e.target.value as AvailabilityStatus)
            }
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            {AVAILABILITIES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="user-location"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Location
          </label>
          <input
            id="user-location"
            name="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="user-bio"
          className="block text-xs font-medium text-slate-700 mb-1.5"
        >
          Role Summary
        </label>
        <textarea
          id="user-bio"
          name="bio"
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Brief description of responsibilities..."
          className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
        />
      </div>

      <input type="hidden" value={submitting ? '1' : '0'} />
    </form>
  );
}

export function UserFormModal({
  open,
  onClose,
  editingUser = null,
}: UserFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingUser ? `Edit ${editingUser.name}` : 'Create Employee Account'}
      subtitle="Configure employee profile, department, reporting hierarchy, and RBAC role."
      maxWidth="620px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="user-management-form"
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            {editingUser ? 'Save Changes' : 'Create User'}
          </button>
        </>
      }
    >
      {open && (
        <UserFormBody
          key={editingUser?.id ?? 'new-user'}
          editingUser={editingUser}
          onDone={onClose}
        />
      )}
    </Modal>
  );
}

