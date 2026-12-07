'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  Eye,
  Plus,
  Power,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import {
  createTeamAction,
  deleteTeamAction,
  listTeamsAction,
  toggleTeamStatusAction,
  updateTeamAction,
} from '../actions/team-hr.actions';
import type { HrAccessContextDTO, HrTeamDTO } from '../types';
import { cn } from '@/lib/utils';

export function HrTeamsClient({ context }: { context: HrAccessContextDTO }) {
  const { departments, teams: allTeams, teamMembers, pushToast, refreshWorkspace } =
    useWorkspace();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<HrTeamDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HrTeamDTO | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [leadId, setLeadId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [drawerTeam, setDrawerTeam] = useState<HrTeamDTO | null>(null);
  const [teamToDelete, setTeamToDelete] = useState<HrTeamDTO | null>(null);
  const [reassignTeamId, setReassignTeamId] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const activeDepartments = departments.filter((d) => d.isActive !== false);

  const loadTeams = useCallback(async () => {
    setLoading(true);
    const res = await listTeamsAction({
      search,
      departmentId: deptFilter,
      status: statusFilter,
      page,
      pageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRows(res.data.items);
      setTotal(res.data.total);
    } else {
      pushToast({ title: 'Failed to load teams', description: res.error, variant: 'danger' });
    }
  }, [search, deptFilter, statusFilter, page, pageSize, pushToast]);

  useEffect(() => {
    let active = true;
    void listTeamsAction({
      search,
      departmentId: deptFilter,
      status: statusFilter,
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setRows(res.data.items);
        setTotal(res.data.total);
      } else {
        pushToast({
          title: 'Failed to load teams',
          description: res.error,
          variant: 'danger',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [search, deptFilter, statusFilter, page, pageSize, pushToast]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setDepartmentId(activeDepartments[0]?.id ?? '');
    setLeadId('');
    setIsActive(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (team: HrTeamDTO) => {
    setEditing(team);
    setName(team.name);
    setDescription(team.description);
    setDepartmentId(team.departmentId);
    setLeadId(team.leadId ?? '');
    setIsActive(team.isActive);
    setFormError('');
    setFormOpen(true);
  };

  const eligibleLeadCandidates = teamMembers.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      !m.deletedAt &&
      m.departmentId === departmentId &&
      (!m.teamId || (editing && m.teamId === editing.id))
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    const res = editing
      ? await updateTeamAction({
          id: editing.id,
          name: name.trim(),
          description: description.trim(),
          departmentId,
          leadId: leadId || null,
          isActive,
        })
      : await createTeamAction({
          name: name.trim(),
          description: description.trim(),
          departmentId,
          leadId: leadId || null,
          isActive,
        });

    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    pushToast({
      title: editing ? 'Team updated' : 'Team created',
      variant: 'success',
    });
    setFormOpen(false);
    await refreshWorkspace();
    await loadTeams();
  };

  const handleToggleStatus = async (team: HrTeamDTO) => {
    const res = await toggleTeamStatusAction({
      id: team.id,
      isActive: !team.isActive,
    });
    if (!res.ok) {
      pushToast({ title: 'Action denied', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: res.data.isActive ? 'Team activated' : 'Team deactivated',
      variant: 'success',
    });
    await refreshWorkspace();
    await loadTeams();
  };

  const handleDelete = async () => {
    if (!teamToDelete) return;
    setDeleteError('');
    setDeleting(true);
    const res = await deleteTeamAction({
      id: teamToDelete.id,
      reassignToTeamId: reassignTeamId || null,
    });
    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    pushToast({ title: 'Team deleted', variant: 'warning' });
    setTeamToDelete(null);
    setReassignTeamId('');
    await refreshWorkspace();
    await loadTeams();
  };

  const columns: ColumnDef<HrTeamDTO>[] = [
    {
      key: 'name',
      header: 'Team',
      render: (row) => (
        <div className="min-w-[180px]">
          <div className="flex items-center gap-2 font-semibold text-xs text-slate-900">
            <UsersRound className="h-3.5 w-3.5 text-[#635BDB]" />
            <span>{row.name}</span>
          </div>
          {row.description && (
            <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
              {row.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {row.departmentName}
        </span>
      ),
    },
    {
      key: 'lead',
      header: 'Team Lead',
      render: (row) => (
        <div className="text-xs">
          {row.leadName ? (
            <>
              <div className="font-medium text-slate-900">{row.leadName}</div>
              <div className="text-[11px] text-slate-400">{row.leadEmail}</div>
            </>
          ) : (
            <span className="text-slate-400">Unassigned</span>
          )}
        </div>
      ),
    },
    {
      key: 'members',
      header: 'Active Members',
      render: (row) => (
        <div className="text-xs tabular-nums text-slate-700">
          <strong>{row.activeMemberCount}</strong> active{' '}
          <span className="text-slate-400">/ {row.memberCount} total</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium',
            row.isActive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-slate-100 text-slate-600'
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              row.isActive ? 'bg-emerald-500' : 'bg-slate-400'
            )}
          />
          {row.isActive ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setDrawerTeam(row)}
            title="View team members"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-[#635BDB]"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {context.canManageTeams && (
            <>
              <button
                type="button"
                onClick={() => openEdit(row)}
                title="Edit team"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleToggleStatus(row)}
                title={row.isActive ? 'Deactivate team' : 'Activate team'}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white',
                  row.isActive
                    ? 'text-amber-600 hover:bg-amber-50'
                    : 'text-emerald-600 hover:bg-emerald-50'
                )}
              >
                <Power className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTeamToDelete(row);
                  setReassignTeamId('');
                  setDeleteError('');
                }}
                title="Delete team"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const sameDeptReplacementTeams = allTeams.filter(
    (t) =>
      teamToDelete &&
      t.departmentId === teamToDelete.departmentId &&
      t.id !== teamToDelete.id &&
      t.isActive !== false
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Teams"
        subtitle="Manage department teams, validated team leads, member rosters, and safe deletion."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {total}
          </span>
        }
        actions={
          context.canManageTeams ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Team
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
          placeholder="Search teams..."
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
            { label: 'All Departments', value: 'ALL' },
            ...departments.map((d) => ({ label: d.name, value: d.id })),
          ]}
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val as 'ALL' | 'ACTIVE' | 'INACTIVE');
            setPage(1);
          }}
          options={[
            { label: 'All Statuses', value: 'ALL' },
            { label: 'Active', value: 'ACTIVE' },
            { label: 'Inactive', value: 'INACTIVE' },
          ]}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading teams...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            caption="Department teams"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No teams found"
                  description="Create your first team under an active department."
                />
              </div>
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          itemLabel="teams"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Team — ${editing.name}` : 'Create Team'}
        subtitle="Team leads must be active employees inside the selected department."
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="hr-team-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editing ? 'Save Team' : 'Create Team'}
            </button>
          </>
        }
      >
        <form id="hr-team-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Team Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Platform Core"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Department <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setLeadId('');
              }}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
            >
              {activeDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Team Lead (Active, Same Department)
            </label>
            <select
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
            >
              <option value="">Unassigned</option>
              {eligibleLeadCandidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.roleTitle})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
            />
            <span>Team is active</span>
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(drawerTeam)}
        onClose={() => setDrawerTeam(null)}
        title={drawerTeam?.name ?? 'Team Members'}
        subtitle={
          drawerTeam
            ? `${drawerTeam.departmentName} · ${drawerTeam.activeMemberCount} active / ${drawerTeam.memberCount} total members`
            : undefined
        }
        maxWidth="540px"
      >
        {drawerTeam && (
          <div className="space-y-2.5">
            {drawerTeam.members.length === 0 ? (
              <p className="text-xs text-slate-500">
                No employees are currently assigned to this team.
              </p>
            ) : (
              drawerTeam.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: m.avatarColor }}
                    >
                      {m.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900">
                        {m.name}
                        {drawerTeam.leadId === m.id && (
                          <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                            Lead
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {m.roleTitle} · {m.email}
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                      m.status === 'ACTIVE'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-slate-100 text-slate-600'
                    )}
                  >
                    {m.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(teamToDelete)}
        onClose={() => setTeamToDelete(null)}
        title={`Delete ${teamToDelete?.name ?? 'Team'}?`}
        subtitle="Teams with assigned members require selecting a replacement team in the same department."
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTeamToDelete(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                deleting ||
                ((teamToDelete?.memberCount ?? 0) > 0 && !reassignTeamId)
              }
              onClick={() => void handleDelete()}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete Team'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-600">
          {deleteError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {deleteError}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            Assigned members: <strong>{teamToDelete?.memberCount ?? 0}</strong>
          </div>

          {(teamToDelete?.memberCount ?? 0) > 0 && (
            <div className="space-y-2">
              <label className="block font-semibold text-slate-800">
                Reassign Members To Another Team in {teamToDelete?.departmentName}:
              </label>
              <select
                value={reassignTeamId}
                onChange={(e) => setReassignTeamId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value="">Select target team...</option>
                {sameDeptReplacementTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
