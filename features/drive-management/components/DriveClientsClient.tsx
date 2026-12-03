'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  Building2,
  Edit3,
  Eye,
  FileText,
  FolderTree,
  Mail,
  Phone,
  Plus,
  UserCheck,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { cn, formatTimestamp } from '@/lib/utils';
import { useWorkspace } from '@/features/providers';
import {
  archiveDriveClientAction,
  listDriveClientsAction,
} from '../actions/clients.actions';
import { getDriveOverviewAction } from '../actions/overview.actions';
import type {
  DriveClientDTO,
  DriveClientListResultDTO,
  DriveIntegrationStatusDTO,
} from '../types';
import { ClientFormModal } from './ClientFormModal';
import { DriveSectionHeader } from './DriveSectionHeader';

const PAGE_SIZE = 10;

export function DriveClientsClient() {
  const { pushToast } = useWorkspace();
  const [listData, setListData] = useState<DriveClientListResultDTO | null>(null);
  const [integration, setIntegration] = useState<DriveIntegrationStatusDTO | undefined>();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ARCHIVED'>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'updatedAt' | 'createdAt' | 'name' | 'code'>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<DriveClientDTO | null>(null);
  const [drawerClient, setDrawerClient] = useState<DriveClientDTO | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DriveClientDTO | null>(null);

  const loadClients = useCallback(async () => {
    setLoading(true);
    const [clientsRes, overviewRes] = await Promise.all([
      listDriveClientsAction({
        search,
        status: statusFilter,
        assignedEmployeeId: employeeFilter,
        sortBy,
        sortDir,
        page,
        pageSize: PAGE_SIZE,
      }),
      getDriveOverviewAction(),
    ]);
    setLoading(false);

    if (!clientsRes.ok) {
      pushToast({ title: clientsRes.error, variant: 'danger' });
      return;
    }
    setListData(clientsRes.data);
    if (overviewRes.ok) {
      setIntegration(overviewRes.data.integration);
    }
  }, [search, statusFilter, employeeFilter, sortBy, sortDir, page, pushToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadClients();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadClients]);

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const nextArchived = archiveTarget.status !== 'ARCHIVED';
    const res = await archiveDriveClientAction({
      clientId: archiveTarget.id,
      archived: nextArchived,
    });
    setArchiveTarget(null);
    if (!res.ok) {
      pushToast({ title: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: nextArchived ? 'Client archived' : 'Client restored',
      variant: 'success',
    });
    if (drawerClient?.id === res.data.client.id) {
      setDrawerClient(res.data.client);
    }
    void loadClients();
  };

  const totalPages = Math.max(1, Math.ceil((listData?.total ?? 0) / PAGE_SIZE));
  const summary = listData?.summary;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <DriveSectionHeader
        title="Drive Clients"
        subtitle="Manage client organizations, relationship managers, and configurable document folder trees."
        integration={integration}
        onRefresh={() => void loadClients()}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={() => {
              setEditingClient(null);
              setFormOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Client
          </button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {[
          { label: 'Total Clients', value: summary?.totalClients ?? 0, icon: Building2 },
          { label: 'Active Clients', value: summary?.activeClients ?? 0, icon: UserCheck },
          { label: 'Active Folders', value: summary?.totalFolders ?? 0, icon: FolderTree },
          { label: 'Active Documents', value: summary?.totalDocuments ?? 0, icon: FileText },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{card.label}</span>
                <Icon className="h-4 w-4 text-[#635BDB]" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search client name, code, contact, business type..."
            className="w-full sm:w-72"
          />

          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val as 'ALL' | 'ACTIVE' | 'ARCHIVED');
              setPage(1);
            }}
            options={[
              { label: 'All', value: 'ALL' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Archived', value: 'ARCHIVED' },
            ]}
          />

          <FilterDropdown
            label="Manager"
            value={employeeFilter}
            onChange={(val) => {
              setEmployeeFilter(val);
              setPage(1);
            }}
            options={[
              { label: 'All Employees', value: 'ALL' },
              { label: 'Unassigned', value: 'UNASSIGNED' },
              ...(listData?.employees ?? []).map((e) => ({
                label: e.name,
                value: e.id,
              })),
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':');
              setSortBy(field as 'updatedAt' | 'createdAt' | 'name' | 'code');
              setSortDir(dir as 'asc' | 'desc');
            }}
            aria-label="Sort clients"
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-700"
          >
            <option value="updatedAt:desc">Recently Updated</option>
            <option value="createdAt:desc">Newest Created</option>
            <option value="name:asc">Name (A-Z)</option>
            <option value="code:asc">Client Code (A-Z)</option>
          </select>
        </div>
      </div>

      {/* Clients Data Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading && !listData ? (
          <div className="p-6 space-y-3">
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : !listData || listData.clients.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No clients found"
              description="Create your first Drive client to generate a customizable service & document folder hierarchy."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingClient(null);
                    setFormOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Client
                </button>
              }
            />
          </div>
        ) : (
          <div className="table-scroll-region">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Contact &amp; Business</th>
                  <th className="px-4 py-3">Assigned Manager</th>
                  <th className="px-4 py-3">Folders / Docs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listData.clients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{client.name}</div>
                      <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {client.code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 font-medium">
                        {client.contactPerson || client.contactEmail || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {client.businessType || 'General'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {client.assignedEmployeeName ?? (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {client.folderCount} folders · {client.documentCount} docs
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          client.status === 'ACTIVE'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        )}
                      >
                        {client.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {formatTimestamp(client.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/admin/drive-management/folders?clientId=${client.id}`}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-50"
                        >
                          Folders
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDrawerClient(client)}
                          title="View client details"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClient(client);
                            setFormOpen(true);
                          }}
                          title="Edit client"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(client)}
                          title={client.status === 'ARCHIVED' ? 'Restore client' : 'Archive client'}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                        >
                          {client.status === 'ARCHIVED' ? (
                            <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Archive className="h-3.5 w-3.5 text-amber-600" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {listData && listData.total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} ({listData.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Client Modal */}
      {formOpen && (
        <ClientFormModal
          key={editingClient?.id ?? 'new'}
          open={formOpen}
          editingClient={editingClient}
          employees={listData?.employees ?? []}
          onClose={() => {
            setFormOpen(false);
            setEditingClient(null);
          }}
          onSaved={(_saved, isEdit) => {
            pushToast({
              title: isEdit ? 'Client updated' : 'Client created with folder hierarchy',
              variant: 'success',
            });
            void loadClients();
          }}
          onError={(err) => pushToast({ title: err, variant: 'danger' })}
        />
      )}

      {/* Client Details Drawer */}
      <Modal
        open={Boolean(drawerClient)}
        onClose={() => setDrawerClient(null)}
        title={drawerClient?.name ?? 'Client Details'}
        subtitle={drawerClient ? `Code ${drawerClient.code} · ${drawerClient.status}` : undefined}
        variant="drawer"
        maxWidth="460px"
        footer={
          drawerClient && (
            <div className="flex w-full items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingClient(drawerClient);
                  setDrawerClient(null);
                  setFormOpen(true);
                }}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit Details
              </button>
              <Link
                href={`/admin/drive-management/folders?clientId=${drawerClient.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <FolderTree className="h-3.5 w-3.5" />
                Open Folders &amp; Docs
              </Link>
            </div>
          )
        }
      >
        {drawerClient && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div>
                <div className="text-[11px] text-slate-400">Folders</div>
                <div className="mt-0.5 text-lg font-semibold text-slate-900">
                  {drawerClient.folderCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Documents</div>
                <div className="mt-0.5 text-lg font-semibold text-slate-900">
                  {drawerClient.documentCount}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Contact Person</span>
                <span className="font-medium text-slate-900">
                  {drawerClient.contactPerson || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Mail className="h-3 w-3" /> Email
                </span>
                <span className="font-medium text-slate-900">
                  {drawerClient.contactEmail || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Phone className="h-3 w-3" /> Phone
                </span>
                <span className="font-medium text-slate-900">{drawerClient.phone || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Business Type</span>
                <span className="font-medium text-slate-900">
                  {drawerClient.businessType || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Assigned Manager</span>
                <span className="font-medium text-slate-900">
                  {drawerClient.assignedEmployeeName || 'Unassigned'}
                </span>
              </div>
            </div>

            {drawerClient.notes && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Notes
                </div>
                <p className="text-slate-700 whitespace-pre-wrap">{drawerClient.notes}</p>
              </div>
            )}

            <div className="text-[11px] text-slate-400 space-y-1">
              <div>Created {formatTimestamp(drawerClient.createdAt)}</div>
              <div>Last updated {formatTimestamp(drawerClient.updatedAt)}</div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => void handleConfirmArchive()}
        title={
          archiveTarget?.status === 'ARCHIVED'
            ? `Restore "${archiveTarget?.name}"?`
            : `Archive "${archiveTarget?.name}"?`
        }
        description={
          archiveTarget?.status === 'ARCHIVED'
            ? 'This marks the client ACTIVE again without altering existing folders or documents.'
            : 'Archiving marks the client inactive while preserving all folders and documents cleanly.'
        }
        confirmLabel={archiveTarget?.status === 'ARCHIVED' ? 'Restore' : 'Archive'}
        variant={archiveTarget?.status === 'ARCHIVED' ? 'primary' : 'danger'}
      />
    </div>
  );
}
