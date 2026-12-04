'use client';

import React, { useState } from 'react';
import { Activity, MessageSquarePlus, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  addCollectionFollowUpNoteAction,
  listCollectionActivitiesAction,
} from '../../actions/collection-activity.actions';
import type { CollectionActivityResponseDTO } from '../../types';
import { CollectionsSubnav } from './CollectionsSubnav';

export function CollectionActivityClient({
  initialData,
}: {
  initialData: CollectionActivityResponseDTO;
}) {
  const [data, setData] = useState<CollectionActivityResponseDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState('ALL');
  const [activityTypeFilter, setActivityTypeFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Add follow-up note state
  const [noteClientId, setNoteClientId] = useState(
    initialData.clients[0]?.id ?? ''
  );
  const [noteType, setNoteType] = useState<'MANUAL_FOLLOWUP' | 'CLIENT_RESPONSE'>(
    'MANUAL_FOLLOWUP'
  );
  const [notes, setNotes] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const reload = async (nextPage = page) => {
    setLoading(true);
    const res = await listCollectionActivitiesAction({
      workspaceId: data.context.workspaceId,
      search,
      clientId,
      activityType: activityTypeFilter,
      page: nextPage,
      pageSize: 20,
    });
    if (res.ok) {
      setData(res.data);
      setPage(res.data.page);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
    setLoading(false);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteClientId || !notes.trim()) return;
    setSavingNote(true);
    setFeedback(null);
    const res = await addCollectionFollowUpNoteAction({
      workspaceId: data.context.workspaceId,
      clientId: noteClientId,
      activityType: noteType,
      notes: notes.trim(),
    });
    setSavingNote(false);
    if (res.ok) {
      setNotes('');
      setFeedback({ type: 'success', text: 'Collection follow-up note recorded.' });
      await reload(1);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.totalCount / data.pageSize));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Collection Follow-Up & Delivery Activity"
        subtitle="Audit log of automated reminder events, provider delivery receipts, client responses, and manual follow-up calls."
        actions={
          <button
            type="button"
            onClick={() => reload()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh
          </button>
        }
      />

      <CollectionsSubnav />

      {feedback && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Log Manual Follow-Up / Client Response */}
      {data.context.canAddCollectionNotes && data.clients.length > 0 && (
        <form
          onSubmit={handleAddNote}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <MessageSquarePlus className="h-4 w-4 text-[#635BDB]" />
            Log Manual Follow-Up or Client Response
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <select
              value={noteClientId}
              onChange={(e) => setNoteClientId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={noteType}
              onChange={(e) =>
                setNoteType(
                  e.target.value as 'MANUAL_FOLLOWUP' | 'CLIENT_RESPONSE'
                )
              }
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              <option value="MANUAL_FOLLOWUP">Manual Follow-Up Call/Email</option>
              <option value="CLIENT_RESPONSE">Client Response / Promise to Pay</option>
            </select>

            <input
              type="text"
              required
              minLength={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Summarize call outcome, UTR promise date, or client reply..."
              className="md:col-span-2 rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingNote}
              className="rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {savingNote ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search client, installment ref, summary, notes..."
          className="min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 py-2"
        />
        <select
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-2"
        >
          <option value="ALL">All Clients</option>
          {data.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={activityTypeFilter}
          onChange={(e) => setActivityTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-2"
        >
          <option value="ALL">All Event Types</option>
          <option value="REMINDER_SCHEDULED">Reminder Scheduled</option>
          <option value="REMINDER_SENT">Reminder Sent</option>
          <option value="PROVIDER_ACCEPTED">Provider Accepted</option>
          <option value="DELIVERED">Delivered</option>
          <option value="READ">Read</option>
          <option value="FAILED">Failed</option>
          <option value="RETRY_ATTEMPTED">Retry Attempted</option>
          <option value="MANUAL_FOLLOWUP">Manual Follow-Up</option>
          <option value="CLIENT_RESPONSE">Client Response</option>
          <option value="PAYMENT_RECEIVED">Payment Received</option>
          <option value="REMINDER_CANCELLED">Reminder Cancelled</option>
          <option value="COLLECTION_ASSIGNED">Collection Assigned</option>
          <option value="PREFERENCE_UPDATED">Preference Updated</option>
        </select>
        <button
          type="button"
          onClick={() => reload(1)}
          className="rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white"
        >
          Filter
        </button>
      </div>

      {/* Activity Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {data.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Activity className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-xs font-semibold text-slate-700">
              No collection activity events recorded yet
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9]">
                      {item.activityType}
                    </span>
                    {item.channel && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {item.channel}
                      </span>
                    )}
                    <span className="font-semibold text-slate-900">
                      {item.clientName}
                    </span>
                    {item.installmentReference && (
                      <span className="font-mono text-[11px] text-slate-500">
                        • {item.installmentReference}
                      </span>
                    )}
                  </div>
                  <p className="font-medium text-slate-800">{item.summary}</p>
                  {item.notes && (
                    <p className="text-[11px] text-slate-600">{item.notes}</p>
                  )}
                </div>
                <div className="text-right text-[11px] text-slate-400">
                  <p>{item.actorName}</p>
                  <p>{item.createdAt.slice(0, 16).replace('T', ' ')}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
            <span>
              Page {data.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => reload(data.page - 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= totalPages}
                onClick={() => reload(data.page + 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
