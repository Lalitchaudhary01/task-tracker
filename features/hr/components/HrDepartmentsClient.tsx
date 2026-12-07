'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Edit3,
  Plus,
  Power,
  Trash2,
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
  createDepartmentAction,
  deleteDepartmentAction,
  listDepartmentsAction,
  toggleDepartmentStatusAction,
  updateDepartmentAction,
} from '../actions/department.actions';
import type { HrAccessContextDTO, HrDepartmentDTO } from '../types';
import { cn } from '@/lib/utils';

export function HrDepartmentsClient({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const { teamMembers, departments: allDepartments, pushToast, refreshWorkspace } =
    useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState<HrDepartmentDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HrDepartmentDTO | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [headId, setHeadId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deptToDelete, setDeptToDelete] = useState<HrDepartmentDTO | null>(null);
  const [reassignDeptId, setReassignDeptId] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const activeEmployees = teamMembers.filter(
    (m) => m.status === 'ACTIVE' && !m.deletedAt
  );

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    const res = await listDepartmentsAction({
      search,
      status: statusFilter,
      page,
      pageSize,
    });
    setLoading(false);
    if (res.ok) {
      setRows(res.data.items);
      setTotal(res.data.total);
    } else {
      pushToast({ title: 'Failed to load departments', description: res.error, variant: 'danger' });
    }
  }, [search, statusFilter, page, pageSize, pushToast]);

  useEffect(() => {
    let active = true;
    void listDepartmentsAction({
      search,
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
          title: 'Failed to load departments',
          description: res.error,
          variant: 'danger',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [search, statusFilter, page, pageSize, pushToast]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setHeadId('');
    setIsActive(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (dept: HrDepartmentDTO) => {
    setEditing(dept);
    setName(dept.name);
    setDescription(dept.description);
    setHeadId(dept.headId ?? '');
    setIsActive(dept.isActive);
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    const res = editing
      ? await updateDepartmentAction({
          id: editing.id,
          name: editing.name === 'Admin' ? undefined : name.trim(),
          description: description.trim(),
          headId: headId || null,
          isActive,
        })
      : await createDepartmentAction({
          name: name.trim(),
          description: description.trim(),
          headId: headId || null,
          isActive,
        });

    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    pushToast({
      title: editing ? 'Department updated' : 'Department created',
      variant: 'success',
    });
    setFormOpen(false);
    await refreshWorkspace();
    await loadDepartments();
  };

  const handleToggleStatus = async (dept: HrDepartmentDTO) => {
    const res = await toggleDepartmentStatusAction({
      id: dept.id,
      isActive: !dept.isActive,
    });
    if (!res.ok) {
      pushToast({ title: 'Action denied', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: res.data.isActive ? 'Department activated' : 'Department deactivated',
      variant: 'success',
    });
    await refreshWorkspace();
    await loadDepartments();
  };

  const handleDelete = async () => {
    if (!deptToDelete) return;
    setDeleteError('');
    setDeleting(true);
    const res = await deleteDepartmentAction({
      id: deptToDelete.id,
      reassignDepartmentId: reassignDeptId || null,
    });
    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    pushToast({ title: 'Department deleted', variant: 'warning' });
    setDeptToDelete(null);
    setReassignDeptId('');
    await refreshWorkspace();
    await loadDepartments();
  };

  const columns: ColumnDef<HrDepartmentDTO>[] = [
    {
      key: 'name',
      header: 'Department',
      render: (row) => (
        <div className="min-w-[190px]">
          <div className="flex items-center gap-2 font-semibold text-xs text-slate-900">
            <Building2 className="h-3.5 w-3.5 text-[#635BDB]" />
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
      key: 'head',
      header: 'Department Head',
      render: (row) => (
        <div className="text-xs text-slate-700">
          {row.headName ? (
            <>
              <div className="font-medium text-slate-900">{row.headName}</div>
              <div className="text-[11px] text-slate-400">{row.headEmail}</div>
            </>
          ) : (
            <span className="text-slate-400">Unassigned</span>
          )}
        </div>
      ),
    },
    {
      key: 'employees',
      header: 'Employees',
      render: (row) => (
        <div className="text-xs tabular-nums text-slate-700">
          <strong>{row.activeEmployeeCount}</strong> active{' '}
          <span className="text-slate-400">/ {row.employeeCount} total</span>
        </div>
      ),
    },
    {
      key: 'teams',
      header: 'Teams & Projects',
      render: (row) => (
        <div className="text-xs tabular-nums text-slate-600">
          {row.teamCount} team(s) · {row.projectCount} project(s)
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
      render: (row) => {
        if (!context.canManageDepartments) {
          return <span className="text-[11px] text-slate-400">Read-only</span>;
        }
        return (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => openEdit(row)}
              title="Edit department"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={row.name === 'Admin' && row.isActive}
              onClick={() => void handleToggleStatus(row)}
              title={row.isActive ? 'Deactivate department' : 'Activate department'}
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white disabled:opacity-40',
                row.isActive
                  ? 'text-amber-600 hover:bg-amber-50'
                  : 'text-emerald-600 hover:bg-emerald-50'
              )}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
            {row.name !== 'Admin' && (
              <button
                type="button"
                onClick={() => {
                  setDeptToDelete(row);
                  setReassignDeptId('');
                  setDeleteError('');
                }}
                title="Delete department"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const hasDependencies = Boolean(
    deptToDelete &&
      (deptToDelete.employeeCount > 0 ||
        deptToDelete.teamCount > 0 ||
        deptToDelete.projectCount > 0)
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Departments"
        subtitle="Manage organizational departments, department heads, status, and safe reassignments."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {total}
          </span>
        }
        actions={
          context.canManageDepartments ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Department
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
          placeholder="Search departments..."
          className="w-full sm:w-72"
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
            Loading departments...
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(row) => row.id}
            caption="Organization departments"
            emptyState={
              <div className="p-6">
                <EmptyState
                  title="No departments found"
                  description="Adjust filters or create a new department."
                />
              </div>
            }
          />
        )}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          itemLabel="departments"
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
        title={editing ? `Edit ${editing.name}` : 'Create Department'}
        subtitle="Configure department identity, head assignment, and active status."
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
              form="hr-dept-form"
              disabled={submitting}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editing ? 'Save Changes' : 'Create Department'}
            </button>
          </>
        }
      >
        <form id="hr-dept-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Department Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              disabled={editing?.name === 'Admin'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Human Resources"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Core responsibilities and operational scope..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Department Head / Manager
            </label>
            <select
              value={headId}
              onChange={(e) => setHeadId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
            >
              <option value="">Unassigned</option>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department} · {emp.roleTitle})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              disabled={editing?.name === 'Admin'}
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#635BDB]"
            />
            <span>Department is active for new hires and teams</span>
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(deptToDelete)}
        onClose={() => setDeptToDelete(null)}
        title={`Delete ${deptToDelete?.name ?? 'Department'}?`}
        subtitle="Departments with assigned employees, teams, or projects require safe reassignment before deletion."
        maxWidth="520px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeptToDelete(null)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting || (hasDependencies && !reassignDeptId)}
              onClick={() => void handleDelete()}
              className="h-9 rounded-[10px] bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete Department'}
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

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
            <div>Employees: <strong>{deptToDelete?.employeeCount ?? 0}</strong></div>
            <div>Teams: <strong>{deptToDelete?.teamCount ?? 0}</strong></div>
            <div>Projects: <strong>{deptToDelete?.projectCount ?? 0}</strong></div>
          </div>

          {hasDependencies && (
            <div className="space-y-2">
              <label className="block font-semibold text-slate-800">
                Reassign All Employees, Teams &amp; Projects To:
              </label>
              <select
                value={reassignDeptId}
                onChange={(e) => setReassignDeptId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value="">Select active target department...</option>
                {allDepartments
                  .filter((d) => d.isActive !== false && d.id !== deptToDelete?.id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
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
