'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Edit3, Megaphone, Pin, Plus, RotateCcw } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import type { HrAccessContextDTO } from '@/features/hr/types';
import { AnnouncementPriorityPill } from '../../components/shared/AttendanceStatusPill';
import { AnnouncementFormModal } from '../../components/announcements/AnnouncementFormModal';
import {
  archiveAnnouncementAction,
  listHrAnnouncementsWorkspaceAction,
} from '../../actions/announcements/announcement.actions';
import type { HrAnnouncementDTO } from '../../types';

export function HrAnnouncementsPage({
  context,
}: {
  context: HrAccessContextDTO;
}) {
  const canManage =
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.announcements.manage');

  const [includeArchived, setIncludeArchived] = useState(false);
  const [announcements, setAnnouncements] = useState<HrAnnouncementDTO[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HrAnnouncementDTO | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    const res = await listHrAnnouncementsWorkspaceAction({ includeArchived });
    setLoading(false);
    if (res.ok) {
      setAnnouncements(res.data.announcements);
      setDepartments(res.data.departments);
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  }, [includeArchived]);

  useEffect(() => {
    let active = true;
    void listHrAnnouncementsWorkspaceAction({ includeArchived }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setAnnouncements(res.data.announcements);
        setDepartments(res.data.departments);
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
    return () => {
      active = false;
    };
  }, [includeArchived]);

  const handleToggleArchive = async (a: HrAnnouncementDTO) => {
    const res = await archiveAnnouncementAction({
      announcementId: a.id,
      isArchived: !a.isArchived,
    });
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: a.isArchived ? 'Announcement restored.' : 'Announcement archived.',
    });
    await loadData();
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        title="HR Announcements Manager"
        subtitle="Publish targeted notices by department or role and track employee acknowledgement counts."
        actions={
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="rounded border-slate-300 text-[#635BDB]"
              />
              Show Archived
            </label>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Announcement
              </button>
            )}
          </div>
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

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading announcements...
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No HR announcements yet"
            description="Publish announcements to notify workspace employees and departments."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border bg-white p-4 space-y-2 ${
                a.isArchived ? 'border-slate-200 opacity-75' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.isPinned && <Pin className="h-3.5 w-3.5 text-[#635BDB]" />}
                    <h3 className="text-sm font-semibold text-slate-900">{a.title}</h3>
                    <AnnouncementPriorityPill priority={a.priority} />
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      Role: {a.targetRole}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      Dept: {a.targetDepartmentName ?? 'All'}
                    </span>
                    {a.isArchived && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        Archived
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    By {a.createdByName ?? 'HR'} · {a.createdAt.slice(0, 10)} · Read by{' '}
                    <strong className="text-slate-700">{a.readCount}</strong> user(s)
                  </p>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(a);
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(a)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {a.isArchived ? (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </>
                      ) : (
                        <>
                          <Archive className="h-3 w-3" />
                          Archive
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <p className="whitespace-pre-wrap text-sm text-slate-700">{a.content}</p>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <AnnouncementFormModal
          key={editing?.id ?? 'new'}
          open={modalOpen}
          editing={editing}
          departments={departments}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setBanner({ type: 'success', text: 'Announcement saved.' });
            void loadData();
          }}
        />
      )}
    </div>
  );
}
