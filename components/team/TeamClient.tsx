'use client';

import React, { useMemo, useState } from 'react';
import { Edit3, Mail, Plus, UserCheck } from 'lucide-react';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { UserAvatar } from '@/components/common/UserAvatar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RoleBadge } from '@/components/common/RoleBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { AccessDenied } from '@/components/common/AccessDenied';
import { UserFormModal } from '@/components/users/UserFormModal';
import { UserDetailsDrawer } from '@/components/users/UserDetailsDrawer';
import { AvailabilityStatus, TeamMember } from '@/types';

const AVAILABILITIES: AvailabilityStatus[] = [
  'Available',
  'In Meeting',
  'Focus Mode',
  'On Leave',
];

export function TeamClient() {
  const { teamMembers, departments, tasks, permissions } = useWorkspace();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [availFilter, setAvailFilter] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [drawerMember, setDrawerMember] = useState<TeamMember | null>(null);

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamMembers
      .filter((m) => {
        if (q) {
          const match =
            m.name.toLowerCase().includes(q) ||
            m.email.toLowerCase().includes(q) ||
            m.roleTitle.toLowerCase().includes(q) ||
            m.department.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (deptFilter !== 'all' && m.department !== deptFilter) return false;
        if (availFilter !== 'all' && m.availability !== availFilter) return false;
        return true;
      })
      .map((member) => {
        const assigned = tasks.filter((t) => t.assigneeId === member.id);
        const activeCount = assigned.filter(
          (t) => t.status !== 'Completed'
        ).length;
        const completedCount = assigned.filter(
          (t) => t.status === 'Completed'
        ).length;
        return { member, activeCount, completedCount };
      });
  }, [teamMembers, tasks, search, deptFilter, availFilter]);

  if (!permissions.canViewUsers) {
    return (
      <AccessDenied
        title="Team Directory Restricted (403)"
        description="You do not have the users.view permission required to browse the team directory."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Team Members"
        subtitle="Directory, workload distribution, and reporting lines across ArthoVista departments."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {enriched.length}
          </span>
        }
        actions={
          permissions.canCreateUsers ? (
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setAddOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Employee
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name, email, role, or department..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Department"
          value={deptFilter}
          onChange={setDeptFilter}
          options={[
            { label: 'All', value: 'all' },
            ...departments.map((d) => ({ label: d.name, value: d.name })),
          ]}
        />
        <FilterDropdown
          label="Availability"
          value={availFilter}
          onChange={setAvailFilter}
          options={[
            { label: 'All', value: 'all' },
            ...AVAILABILITIES.map((a) => ({ label: a, value: a })),
          ]}
        />
      </div>

      {enriched.length === 0 ? (
        <EmptyState
          title="No team members match your filters"
          description="Adjust your department or availability filter to view employees."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {enriched.map(({ member, activeCount, completedCount }) => (
            <div
              key={member.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar member={member} size="lg" showAvailability />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setDrawerMember(member)}
                        className="truncate text-sm font-semibold text-slate-900 hover:text-[#635BDB] text-left block"
                      >
                        {member.name}
                      </button>
                      <p className="truncate text-xs text-slate-500">
                        {member.roleTitle}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={member.availability} />
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{member.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{member.department}</span>
                    <RoleBadge role={member.systemRole} />
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-3.5">
                <div className="grid grid-cols-2 gap-3 mb-3.5">
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <div className="text-[11px] text-slate-500">Active Tasks</div>
                    <div className="text-base font-semibold text-slate-900 tabular-nums">
                      {activeCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <div className="text-[11px] text-slate-500">Completed</div>
                    <div className="text-base font-semibold text-emerald-700 tabular-nums">
                      {completedCount}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawerMember(member)}
                    className="h-8 flex-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    View Profile &amp; Permissions
                  </button>
                  {permissions.canEditUsers && !member.isAdminRole && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(member);
                        setAddOpen(true);
                      }}
                      aria-label={`Edit ${member.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <UserFormModal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setEditingMember(null);
        }}
        editingUser={editingMember}
      />

      <UserDetailsDrawer
        user={
          drawerMember
            ? teamMembers.find((m) => m.id === drawerMember.id) ?? null
            : null
        }
        onClose={() => setDrawerMember(null)}
        onEdit={(m) => {
          setEditingMember(m);
          setAddOpen(true);
        }}
      />
    </div>
  );
}
