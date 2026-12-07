'use client';

import React, { memo, useState } from 'react';
import { UserMinus, UserPlus } from 'lucide-react';
import { UserAvatar } from '@/components/common/UserAvatar';
import type { Project, TeamMember } from '@/types';

interface ProjectMembersPanelProps {
  project: Project;
  availableMembers: TeamMember[];
  canManageMembers: boolean;
  getMemberById: (id?: string) => TeamMember | undefined;
  onAddMember: (projectId: string, userId: string) => Promise<boolean>;
  onRemoveMember: (projectId: string, userId: string) => Promise<boolean>;
}

export const ProjectMembersPanel = memo(function ProjectMembersPanel({
  project,
  availableMembers,
  canManageMembers,
  getMemberById,
  onAddMember,
  onRemoveMember,
}: ProjectMembersPanelProps) {
  const [memberToAdd, setMemberToAdd] = useState('');
  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    if (!memberToAdd || adding) return;
    setAdding(true);
    try {
      const ok = await onAddMember(project.id, memberToAdd);
      if (ok) setMemberToAdd('');
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (memberId: string) => {
    if (memberId === project.ownerId) return;
    await onRemoveMember(project.id, memberId);
  };

  return (
    <div className="xl:col-span-4 space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Project Members ({project.memberIds.length})
          </h2>
        </div>

        <div className="divide-y divide-slate-100">
          {project.memberIds.map((mId) => {
            const m = getMemberById(mId);
            if (!m) return null;
            const isOwner = m.id === project.ownerId;
            return (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 px-5 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar member={m} size="sm" showAvailability />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {m.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {m.roleTitle}
                      {isOwner ? ' · Owner' : ''}
                    </p>
                  </div>
                </div>
                {!isOwner && canManageMembers && (
                  <button
                    type="button"
                    onClick={() => void handleRemove(m.id)}
                    title={`Remove ${m.name}`}
                    aria-label={`Remove ${m.name} from project`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {canManageMembers && availableMembers.length > 0 && (
          <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 p-3">
            <select
              aria-label="Select member to add"
              value={memberToAdd}
              disabled={adding}
              onChange={(e) => setMemberToAdd(e.target.value)}
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 disabled:opacity-60"
            >
              <option value="">Add member to project...</option>
              {availableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.department})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!memberToAdd || adding}
              onClick={() => void handleAdd()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {adding ? 'Adding...' : 'Add'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
});
