'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Edit3,
  Mail,
  MapPin,
  Shield,
  UserCheck,
  Users,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { useWorkspace } from '@/features/providers';
import { getUserByIdAction } from '@/features/team/actions/team.actions';
import { PermissionKey, TeamMember } from '@/types';
import { cn, formatShortDate } from '@/lib/utils';

interface UserDetailsDrawerProps {
  user: TeamMember | null;
  onClose: () => void;
  onEdit: (user: TeamMember) => void;
}

const PERMISSION_GROUPS: Array<{
  resource: string;
  items: Array<{ key: PermissionKey; label: string }>;
}> = [
  {
    resource: 'Users',
    items: [
      { key: 'users.view', label: 'users.view' },
      { key: 'users.create', label: 'users.create' },
      { key: 'users.edit', label: 'users.edit' },
      { key: 'users.delete', label: 'users.delete' },
      { key: 'users.manage_roles', label: 'users.manage_roles' },
    ],
  },
  {
    resource: 'Projects',
    items: [
      { key: 'projects.view', label: 'projects.view' },
      { key: 'projects.create', label: 'projects.create' },
      { key: 'projects.edit', label: 'projects.edit' },
      { key: 'projects.delete', label: 'projects.delete' },
      { key: 'projects.manage_members', label: 'projects.manage_members' },
    ],
  },
  {
    resource: 'Tasks',
    items: [
      { key: 'tasks.view', label: 'tasks.view' },
      { key: 'tasks.create', label: 'tasks.create' },
      { key: 'tasks.edit', label: 'tasks.edit' },
      { key: 'tasks.delete', label: 'tasks.delete' },
      { key: 'tasks.assign', label: 'tasks.assign' },
      { key: 'tasks.update_status', label: 'tasks.update_status' },
    ],
  },
  {
    resource: 'Analytics & Settings',
    items: [
      { key: 'analytics.view', label: 'analytics.view' },
      { key: 'analytics.team_view', label: 'analytics.team_view' },
      { key: 'settings.view', label: 'settings.view' },
      { key: 'settings.manage', label: 'settings.manage' },
    ],
  },
  {
    resource: 'HR Management',
    items: [
      { key: 'hr.view', label: 'hr.view' },
      { key: 'hr.manage_employees', label: 'hr.manage_employees' },
      { key: 'hr.manage_departments', label: 'hr.manage_departments' },
      { key: 'hr.manage_teams', label: 'hr.manage_teams' },
      { key: 'hr.documents.view', label: 'hr.documents.view' },
      { key: 'hr.documents.upload', label: 'hr.documents.upload' },
      { key: 'hr.documents.verify', label: 'hr.documents.verify' },
      { key: 'hr.documents.archive', label: 'hr.documents.archive' },
      { key: 'hr.documents.manage', label: 'hr.documents.manage' },
      { key: 'hr.offboarding.view', label: 'hr.offboarding.view' },
      { key: 'hr.offboarding.create', label: 'hr.offboarding.create' },
      { key: 'hr.offboarding.manage', label: 'hr.offboarding.manage' },
      { key: 'hr.offboarding.approve', label: 'hr.offboarding.approve' },
      { key: 'hr.offboarding.complete', label: 'hr.offboarding.complete' },
      { key: 'hr.onboarding.view', label: 'hr.onboarding.view' },
      { key: 'hr.onboarding.manage', label: 'hr.onboarding.manage' },
      { key: 'hr.onboarding.assign', label: 'hr.onboarding.assign' },
      { key: 'hr.onboarding.complete', label: 'hr.onboarding.complete' },
      { key: 'hr.training.view', label: 'hr.training.view' },
      { key: 'hr.training.manage', label: 'hr.training.manage' },
      { key: 'hr.training.assign', label: 'hr.training.assign' },
      { key: 'hr.training.complete', label: 'hr.training.complete' },
    ],
  },
  {
    resource: 'Drive Management Portal',
    items: [
      { key: 'drive.portal.view', label: 'drive.portal.view' },
      { key: 'drive.clients.manage', label: 'drive.clients.manage' },
      { key: 'drive.access.manage', label: 'drive.access.manage' },
      { key: 'drive.requests.review', label: 'drive.requests.review' },
      { key: 'drive.shared_drives.manage', label: 'drive.shared_drives.manage' },
      { key: 'drive.security.view', label: 'drive.security.view' },
    ],
  },
];

export function UserDetailsDrawer({
  user,
  onClose,
  onEdit,
}: UserDetailsDrawerProps) {
  const { permissions, roles, tasks, projects, currentMember } = useWorkspace();
  const [detailedUser, setDetailedUser] = useState<TeamMember | null>(user);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getUserByIdAction(user.id)
      .then((res) => {
        if (active && res.ok) {
          setDetailedUser(res.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const target = detailedUser?.id === user?.id ? detailedUser : user;
  const roleObj = target ? roles.find((r) => r.id === target.roleId) : undefined;
  const effectivePermissions = new Set<PermissionKey>(
    target?.permissions ?? roleObj?.permissions ?? []
  );

  const canEditTarget =
    permissions.canEditUsers &&
    (!target?.isAdminRole ||
      Boolean(currentMember?.isAdminRole || currentMember?.systemRole === 'ADMIN'));

  const assignedTaskCount = target
    ? tasks.filter((t) => t.assigneeId === target.id).length
    : 0;
  const projectCount = target
    ? projects.filter(
        (p) => p.ownerId === target.id || p.memberIds.includes(target.id)
      ).length
    : 0;

  return (
    <Modal
      open={Boolean(user)}
      onClose={onClose}
      title={target ? target.name : 'User Details'}
      subtitle={target ? `${target.roleTitle} · ${target.department}` : undefined}
      variant="drawer"
      maxWidth="560px"
      footer={
        target ? (
          <div className="flex w-full items-center justify-between">
            {canEditTarget ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(target);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Account
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              Close
            </button>
          </div>
        ) : undefined
      }
    >
      {target && (
        <div className="space-y-5">
          {/* Identity Card */}
          <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <UserAvatar member={target} size="lg" showAvailability />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  {target.name}
                </h2>
                <RoleBadge role={target.systemRole} />
                <span
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                    target.status === 'ACTIVE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  )}
                >
                  {target.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{target.roleTitle}</p>
              <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  {target.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {target.location}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  Joined {formatShortDate(target.joinedDate)}
                </span>
              </div>
            </div>
          </div>

          {/* Reporting & Org Structure */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <Building2 className="h-3.5 w-3.5" />
                Department &amp; Team
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-900">
                {target.department}
              </div>
              <div className="text-[11px] text-slate-500">
                {target.teamName || 'No specific team'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <Users className="h-3.5 w-3.5" />
                Reporting Line
              </div>
              <div className="mt-1 text-xs text-slate-700">
                <span className="text-slate-400">Manager:</span>{' '}
                <strong className="text-slate-900">
                  {target.managerName || '—'}
                </strong>
              </div>
              <div className="text-xs text-slate-700">
                <span className="text-slate-400">Team Lead:</span>{' '}
                <strong className="text-slate-900">
                  {target.teamLeadName || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Scope Metrics */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Authorized Projects</div>
              <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
                {projectCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Assigned Tasks</div>
              <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
                {assignedTaskCount}
              </div>
            </div>
          </div>

          {/* Effective Permissions */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-[#635BDB]" />
                <h3 className="text-xs font-semibold text-slate-900">
                  Effective Granular Permissions ({effectivePermissions.size})
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Inherited from {target.systemRole}
              </span>
            </div>

            <div className="space-y-3">
              {PERMISSION_GROUPS.map((group) => (
                <div key={group.resource}>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {group.resource}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.map((item) => {
                      const granted =
                        (!item.key.startsWith('hr.') &&
                          (target.isAdminRole ||
                            target.systemRole === 'ADMIN')) ||
                        effectivePermissions.has(item.key);
                      return (
                        <span
                          key={item.key}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px]',
                            granted
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                          )}
                        >
                          {granted && <CheckCircle2 className="h-2.5 w-2.5" />}
                          {item.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {target.bio && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                <UserCheck className="h-3.5 w-3.5" />
                Summary
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{target.bio}</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

