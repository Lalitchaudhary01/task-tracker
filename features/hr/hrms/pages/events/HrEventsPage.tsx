'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Edit3, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import type { HrAccessContextDTO } from '@/features/hr/types';
import { EventFormModal } from '../../components/events/EventFormModal';
import {
  deleteCompanyEventAction,
  listCompanyEventsAction,
} from '../../actions/events/event.actions';
import type { CompanyEventDTO } from '../../types';

export function HrEventsPage({ context }: { context: HrAccessContextDTO }) {
  const canManage =
    context.isMainAdmin || context.grantedPermissions.includes('hr.holidays.manage');

  const [events, setEvents] = useState<CompanyEventDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyEventDTO | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    const res = await listCompanyEventsAction();
    setLoading(false);
    if (res.ok) setEvents(res.data);
    else setBanner({ type: 'error', text: res.error });
  }, []);

  useEffect(() => {
    let active = true;
    void listCompanyEventsAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setEvents(res.data);
      else setBanner({ type: 'error', text: res.error });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDelete = async (id: string) => {
    const res = await deleteCompanyEventAction(id);
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({ type: 'success', text: 'Company event removed.' });
    await loadData();
  };

  const columns: ColumnDef<CompanyEventDTO>[] = [
    {
      key: 'title',
      header: 'Event',
      render: (e) => (
        <div>
          <div className="font-medium text-slate-900">{e.title}</div>
          {e.description && (
            <div className="max-w-md truncate text-[11px] text-slate-500">
              {e.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (e) => (
        <span className="tabular-nums text-slate-700">{e.startDateKey}</span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (e) => (
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-[#5249C9]">
          {e.eventType.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (e) => (
        <span className="text-xs text-slate-600">{e.location || '—'}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) =>
        canManage ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditing(e);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="h-3 w-3" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => void handleDelete(e.id)}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">Read-only</span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        title="Company Events"
        subtitle="Schedule town halls, workshops, training sessions, and celebrations."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Event
            </button>
          ) : undefined
        }
      />

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading company events...
          </div>
        ) : (
          <DataTable
            data={events}
            columns={columns}
            keyExtractor={(e) => e.id}
            emptyState={
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No company events scheduled"
                description="Schedule town halls or workshops to notify employees automatically."
              />
            }
          />
        )}
      </div>

      {modalOpen && (
        <EventFormModal
          key={editing?.id ?? 'new'}
          open={modalOpen}
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setBanner({ type: 'success', text: 'Company event saved.' });
            void loadData();
          }}
        />
      )}
    </div>
  );
}
