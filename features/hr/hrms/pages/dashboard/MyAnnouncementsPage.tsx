'use client';

import React, { useEffect, useState } from 'react';
import { CheckCheck, Megaphone, Pin } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { AnnouncementPriorityPill } from '../../components/shared/AttendanceStatusPill';
import {
  listMyAnnouncementsAction,
  markAnnouncementReadAction,
} from '../../actions/announcements/announcement.actions';
import type { HrAnnouncementDTO } from '../../types';

export function MyAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<HrAnnouncementDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void listMyAnnouncementsAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setAnnouncements(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleMarkRead = async (id: string) => {
    const res = await markAnnouncementReadAction(id);
    if (res.ok) {
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === id ? { ...a, isReadByMe: true } : a))
      );
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        title="HR Announcements"
        subtitle="Company-wide and department notices published by Human Resources."
      />

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading announcements...
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No active announcements"
            description="Important HR updates targeted to your role or department will show here."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border p-4 transition-colors ${
                a.isReadByMe
                  ? 'border-slate-200 bg-white'
                  : 'border-indigo-200 bg-indigo-50/30'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.isPinned && <Pin className="h-3.5 w-3.5 text-[#635BDB]" />}
                    <h3 className="text-sm font-semibold text-slate-900">{a.title}</h3>
                    <AnnouncementPriorityPill priority={a.priority} />
                    {a.targetDepartmentName && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {a.targetDepartmentName}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Posted by {a.createdByName ?? 'HR'} ·{' '}
                    {a.createdAt.slice(0, 10)}
                  </p>
                </div>

                {a.isReadByMe ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <CheckCheck className="h-3.5 w-3.5" />
                    Read
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleMarkRead(a.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#635BDB] bg-white px-3 text-xs font-medium text-[#635BDB] hover:bg-indigo-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark as Read
                  </button>
                )}
              </div>

              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">
                {a.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
