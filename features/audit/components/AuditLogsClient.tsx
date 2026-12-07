'use client';

import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { getAuditLogsAction } from '@/features/providers/actions/workspace.actions';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { AccessDenied } from '@/components/common/AccessDenied';
import { RoleBadge } from '@/components/common/RoleBadge';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState } from '@/components/common/EmptyState';
import { AuditLogEntry } from '@/types';
import { formatTimestamp } from '@/lib/utils';

const PAGE_SIZE = 20;

export function AuditLogsClient() {
  const { permissions } = useWorkspace();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(permissions.canViewAuditLogs);
  const [forbidden, setForbidden] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [targetFilter, setTargetFilter] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!permissions.canViewAuditLogs) {
      return;
    }
    let active = true;
    getAuditLogsAction({
      search: deferredSearch.trim() || undefined,
      targetType: targetFilter !== 'all' ? targetFilter : undefined,
    })
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          if (res.status === 403) setForbidden(true);
          return;
        }
        setLogs(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [permissions.canViewAuditLogs, deferredSearch, targetFilter]);

  const metadataTextById = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of logs) {
      map.set(row.id, JSON.stringify(row.metadata));
    }
    return map;
  }, [logs]);

  const columns = useMemo<ColumnDef<AuditLogEntry>[]>(
    () => [
      {
        key: 'timestamp',
        header: 'Timestamp',
        render: (row) => (
          <span className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
            {formatTimestamp(row.createdAt)}
          </span>
        ),
      },
      {
        key: 'actor',
        header: 'Actor',
        render: (row) => (
          <div className="flex items-center gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {row.actorName}
              </div>
              <div className="text-[11px] text-slate-400">{row.actorEmail}</div>
            </div>
            <RoleBadge role={row.actorRole} />
          </div>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        render: (row) => (
          <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5249C9]">
            {row.action}
          </span>
        ),
      },
      {
        key: 'target',
        header: 'Target',
        render: (row) => (
          <div>
            <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              {row.targetType}
            </span>
            <span className="text-xs font-medium text-slate-800">
              {row.targetLabel}
            </span>
          </div>
        ),
      },
      {
        key: 'metadata',
        header: 'Metadata',
        render: (row) => (
          <code className="block max-w-[260px] truncate rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-600">
            {metadataTextById.get(row.id) ?? '{}'}
          </code>
        ),
      },
    ],
    [metadataTextById]
  );

  if (!permissions.canViewAuditLogs || forbidden) {
    return (
      <AccessDenied
        title="Audit Logs Restricted (403)"
        description="Global security and governance audit logs are accessible only to ADMIN accounts."
      />
    );
  }

  const safePage = Math.min(page, Math.max(1, Math.ceil(logs.length / PAGE_SIZE)));
  const pagedLogs = logs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Audit Logs"
        subtitle="Immutable record of user lifecycle events, role & permission mutations, project changes, and task assignments."
        badge={
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#5249C9]">
            <ShieldAlert className="h-3 w-3" />
            ADMIN ONLY
          </span>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <SearchInput
          value={search}
          onChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          placeholder="Search actor, action, or target..."
          className="w-full sm:w-72"
        />
        <FilterDropdown
          label="Target"
          value={targetFilter}
          onChange={(next) => {
            setTargetFilter(next);
            setPage(1);
          }}
          options={[
            { label: 'All', value: 'all' },
            { label: 'Users', value: 'USER' },
            { label: 'Roles', value: 'ROLE' },
            { label: 'Projects', value: 'PROJECT' },
            { label: 'Tasks', value: 'TASK' },
            { label: 'Settings', value: 'SETTINGS' },
            { label: 'Auth', value: 'AUTH' },
          ]}
        />
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading audit logs...
        </div>
      ) : (
        <div className="space-y-3">
          <DataTable
            data={pagedLogs}
            columns={columns}
            keyExtractor={(row) => row.id}
            caption="Global workspace security audit logs"
            emptyState={
              <EmptyState
                title="No audit events match your filters"
                description="Try clearing your search or target filter."
              />
            }
          />
          {logs.length > PAGE_SIZE && (
            <PaginationBar
              page={safePage}
              pageSize={PAGE_SIZE}
              total={logs.length}
              itemLabel="events"
              onPageChange={setPage}
            />
          )}
        </div>
      )}
    </div>
  );
}

