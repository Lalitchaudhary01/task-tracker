'use client';

import React, { memo, useDeferredValue, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Edit3, Mail, Plus, UserCheck } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { PaginationBar } from '@/components/common/PaginationBar';
import { UserAvatar } from '@/components/common/UserAvatar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RoleBadge } from '@/components/common/RoleBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { AccessDenied } from '@/components/common/AccessDenied';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { AvailabilityStatus, TeamMember } from '@/types';

const UserFormModal = dynamic(
  () => import('@/features/users/components/UserFormModal').then((m) => m.UserFormModal),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const UserDetailsDrawer = dynamic(
  () =>
    import('@/features/users/components/UserDetailsDrawer').then(
      (m) => m.UserDetailsDrawer
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const AVAILABILITIES: AvailabilityStatus[] = [
  'Available',
  'In Meeting',
  'Focus Mode',
  'On Leave',
];

const TEAM_PAGE_SIZE = 12;

const TeamMemberCard = memo(function TeamMemberCard({
  member,
  activeCount,
  completedCount,
  canEdit,
  onOpenDrawer,
  onEdit,
}: {
  member: TeamMember;
  activeCount: number;
  completedCount: number;
  canEdit: boolean;
  onOpenDrawer: (member: TeamMember) => void;
  onEdit: (member: TeamMember) => void;
}) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar member={member} size="lg" showAvailability />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpenDrawer(member)}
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
            onClick={() => onOpenDrawer(member)}
            className="h-8 flex-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View Profile &amp; Permissions
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => onEdit(member)}
              aria-label={`Edit ${member.name}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export function TeamClient() {
  const { teamMembers, departments, tasks, permissions } = useWorkspace();

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [deptFilter, setDeptFilter] = useState('all');
  const [availFilter, setAvailFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [drawerMember, setDrawerMember] = useState<TeamMember | null>(null);

  // Single-pass O(T) task aggregation per assignee avoids O(U * T) scanning
  const taskCountsByAssignee = useMemo(() => {
    const map = new Map<string, { active: number; completed: number }>();
    for (const t of tasks) {
      const entry = map.get(t.assigneeId) ?? { active: 0, completed: 0 };
      if (t.status === 'Completed') entry.completed += 1;
      else entry.active += 1;
      map.set(t.assigneeId, entry);
    }
    return map;
  }, [tasks]);

  const enriched = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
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
        const stats = taskCountsByAssignee.get(member.id);
        return {
          member,
          activeCount: stats?.active ?? 0,
          completedCount: stats?.completed ?? 0,
        };
      });
  }, [teamMembers, taskCountsByAssignee, deferredSearch, deptFilter, availFilter]);

  const totalPages = Math.max(1, Math.ceil(enriched.length / TEAM_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleMembers =
    enriched.length > TEAM_PAGE_SIZE
      ? enriched.slice(
          (safePage - 1) * TEAM_PAGE_SIZE,
          safePage * TEAM_PAGE_SIZE
        )
      : enriched;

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
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Search name, email, role, or department..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Department"
          value={deptFilter}
          onChange={(val) => {
            setDeptFilter(val);
            setPage(1);
          }}
          options={[
            { label: 'All', value: 'all' },
            ...departments.map((d) => ({ label: d.name, value: d.name })),
          ]}
        />
        <FilterDropdown
          label="Availability"
          value={availFilter}
          onChange={(val) => {
            setAvailFilter(val);
            setPage(1);
          }}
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleMembers.map(({ member, activeCount, completedCount }) => (
              <TeamMemberCard
                key={member.id}
                member={member}
                activeCount={activeCount}
                completedCount={completedCount}
                canEdit={permissions.canEditUsers && !member.isAdminRole}
                onOpenDrawer={setDrawerMember}
                onEdit={(m) => {
                  setEditingMember(m);
                  setAddOpen(true);
                }}
              />
            ))}
          </div>

          {enriched.length > TEAM_PAGE_SIZE && (
            <PaginationBar
              page={safePage}
              pageSize={TEAM_PAGE_SIZE}
              total={enriched.length}
              itemLabel="members"
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      {(addOpen || Boolean(editingMember)) && (
        <UserFormModal
          open={addOpen}
          onClose={() => {
            setAddOpen(false);
            setEditingMember(null);
          }}
          editingUser={editingMember}
        />
      )}

      {Boolean(drawerMember) && (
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
      )}
    </div>
  );
}
