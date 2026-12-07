'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CornerDownRight,
  FileEdit,
  Lock,
  Maximize2,
  MessageSquare,
  NotebookPen,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Task } from '@/types';
import { cn, formatTimestamp } from '@/lib/utils';

interface TaskInlineCommentsProps {
  task: Task;
  inDrawer?: boolean;
}

export function TaskInlineComments({
  task,
  inDrawer = false,
}: TaskInlineCommentsProps) {
  const {
    activeRole,
    currentMember,
    permissions,
    teamMembers,
    notes,
    getMemberById,
    getProjectById,
    addTaskComment,
    addTaskCommentReply,
    openTaskDrawer,
    ensureTaskDetailsLoaded,
  } = useWorkspace();

  useEffect(() => {
    if (task.detailsLoaded === false) {
      void ensureTaskDetailsLoaded(task.id);
    }
  }, [task.id, task.detailsLoaded, ensureTaskDetailsLoaded]);

  const linkedNotes = useMemo(
    () =>
      notes.filter(
        (n) => n.taskId === task.id && Boolean(n.content.trim() || n.title.trim())
      ),
    [notes, task.id]
  );

  const isAdmin = Boolean(currentMember?.isAdminRole || activeRole === 'ADMIN');
  const isReadOnly = permissions.isReadOnly;

  const [content, setContent] = useState('');
  const [noteKind, setNoteKind] = useState<'comment' | 'admin_note'>(
    isAdmin ? 'admin_note' : 'comment'
  );
  const [targetUserId, setTargetUserId] = useState<string>(task.assigneeId);

  const [activeReplyCommentId, setActiveReplyCommentId] = useState<string | null>(
    null
  );
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !content.trim()) return;
    const ok = await addTaskComment(
      task.id,
      content,
      isAdmin ? noteKind : 'comment',
      targetUserId || task.assigneeId
    );
    if (ok) setContent('');
  };

  const handleReplySubmit = async (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    if (isReadOnly) return;
    const draft = replyDrafts[commentId] ?? '';
    if (!draft.trim()) return;
    const ok = await addTaskCommentReply(task.id, commentId, draft);
    if (ok) {
      setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      setActiveReplyCommentId(null);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-3.5 w-3.5 text-[#635BDB]" />
          <span className="text-xs font-semibold text-slate-900">
            Comments &amp; Notes — {task.code}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums">
            {task.comments.length + linkedNotes.length}
          </span>
        </div>

        {!inDrawer && (
          <button
            type="button"
            onClick={() => openTaskDrawer(task.id)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB] hover:underline"
          >
            <Maximize2 className="h-3 w-3" />
            Open Full Details
          </button>
        )}
      </div>

      {linkedNotes.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#5249C9]">
            <NotebookPen className="h-3 w-3" />
            Linked Notes ({linkedNotes.length})
          </div>
          {linkedNotes.map((note) => {
            const noteAuthor = getMemberById(note.authorId);
            const mentioned = note.mentionedUserId
              ? getMemberById(note.mentionedUserId)
              : undefined;
            const noteProject = note.projectId
              ? getProjectById(note.projectId)
              : undefined;
            const isFromAdmin =
              note.authorRole === 'Admin' || noteAuthor?.systemRole === 'ADMIN';

            return (
              <div
                key={note.id}
                className="rounded-lg border border-indigo-200/80 bg-indigo-50/50 p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <UserAvatar member={noteAuthor} size="xs" />
                    <span className="text-xs font-semibold text-slate-900">
                      {noteAuthor?.name ?? `${note.authorRole} User`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9] border border-indigo-200">
                      {isFromAdmin && <ShieldCheck className="h-2.5 w-2.5" />}
                      {isFromAdmin ? 'Admin Note' : `${note.authorRole} Note`}
                    </span>
                    {noteProject && (
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 border border-slate-200">
                        {noteProject.name}
                      </span>
                    )}
                    {mentioned && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                        @{mentioned.name}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {formatTimestamp(note.updatedAt)}
                  </span>
                </div>
                {note.title && (
                  <p className="text-xs font-medium text-slate-800">{note.title}</p>
                )}
                {note.content && (
                  <p className="whitespace-pre-wrap text-xs text-slate-700 leading-relaxed">
                    {note.content}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {task.comments.length === 0 ? (
        linkedNotes.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-1">
            No comments yet on this task.
          </p>
        ) : null
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {task.comments.map((c) => {
            const author = getMemberById(c.authorId);
            const recipientId = c.targetUserId ?? task.assigneeId;
            const recipient = getMemberById(recipientId);
            const replies = c.replies ?? [];
            const isReplying = activeReplyCommentId === c.id;
            const replyText = replyDrafts[c.id] ?? '';

            return (
              <div
                key={c.id}
                className="rounded-lg border border-indigo-200/80 bg-indigo-50/35 px-3 py-2.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <UserAvatar member={author} size="xs" />
                    <span className="text-xs font-semibold text-slate-800">
                      {c.authorName ?? author?.name ?? 'User'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#5249C9]">
                      {c.kind === 'admin_note' && (
                        <ShieldCheck className="h-2.5 w-2.5" />
                      )}
                      {c.kind === 'admin_note'
                        ? 'Admin Note'
                        : c.authorRole ?? 'Member'}
                    </span>
                    {recipient && (
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        For: {recipient.name}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {formatTimestamp(c.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line pl-7">
                  {c.content}
                </p>

                {replies.length > 0 && (
                  <div className="ml-6 space-y-1.5 border-l-2 border-indigo-200 pl-3 pt-1">
                    {replies.map((rep) => {
                      const repAuthor = getMemberById(rep.authorId);
                      return (
                        <div
                          key={rep.id}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-1.5">
                              <UserAvatar member={repAuthor} size="xs" />
                              <span className="text-xs font-semibold text-slate-800">
                                {rep.authorName ?? repAuthor?.name ?? 'Team Member'}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {rep.authorRole}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {formatTimestamp(rep.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line pl-7">
                            {rep.content}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!isReadOnly && (
                  <div className="pl-7 pt-0.5">
                    {isReplying ? (
                      <form
                        onSubmit={(e) => void handleReplySubmit(e, c.id)}
                        className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-end"
                      >
                        <textarea
                          rows={2}
                          autoFocus
                          value={replyText}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                          placeholder="Write a reply..."
                          className="w-full flex-1 rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveReplyCommentId(null)}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={!replyText.trim()}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-[11px] font-medium text-white hover:bg-[#5249C9] disabled:opacity-40"
                          >
                            <Send className="h-3 w-3" />
                            Reply
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveReplyCommentId(c.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB] hover:underline"
                      >
                        <CornerDownRight className="h-3 w-3" />
                        Reply
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isReadOnly ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>Viewer accounts have read-only access and cannot post comments.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2 border-t border-slate-100 pt-2.5">
          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setNoteKind('admin_note')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                      noteKind === 'admin_note'
                        ? 'bg-[#635BDB] text-white shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    <FileEdit className="h-3 w-3" />
                    Admin Change Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteKind('comment')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                      noteKind === 'comment'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    <MessageSquare className="h-3 w-3" />
                    Comment
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">For:</span>
                  <select
                    aria-label="Select teammate"
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 focus:border-[#635BDB] focus:outline-none"
                  >
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write a comment or progress update..."
              className="w-full flex-1 rounded-[10px] border border-slate-200 bg-[#FCFDFE] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
            <button
              type="submit"
              disabled={!content.trim()}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Post Comment
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
