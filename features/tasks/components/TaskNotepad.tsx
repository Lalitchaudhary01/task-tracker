'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Check,
  FolderKanban,
  ListTodo,
  Lock,
  MessageSquarePlus,
  NotebookPen,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatRoleLabel } from '@/lib/auth-client';
import { Task, WorkspaceNote } from '@/types';
import { cn, formatTimestamp } from '@/lib/utils';

interface TaskNotepadProps {
  tasks: Task[];
}

export function TaskNotepad({ tasks }: TaskNotepadProps) {
  const {
    notes,
    projects,
    teamMembers,
    addNote,
    updateNote,
    deleteNote,
    addTaskComment,
    getMemberById,
    getProjectById,
    activeRole,
    currentMember,
  } = useWorkspace();

  const [selectedNoteId, setSelectedNoteId] = useState<string>(
    notes[0]?.id ?? ''
  );

  const isAdmin = Boolean(currentMember?.isAdminRole || activeRole === 'ADMIN');

  const activeNote =
    notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null;

  const canEditActiveNote = Boolean(
    activeNote && (isAdmin || activeNote.authorId === currentMember?.id)
  );

  const [draft, setDraft] = useState<{
    noteId: string;
    title: string;
    content: string;
  }>({
    noteId: activeNote?.id ?? '',
    title: activeNote?.title ?? '',
    content: activeNote?.content ?? '',
  });
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentTitle =
    activeNote && draft.noteId === activeNote.id
      ? draft.title
      : (activeNote?.title ?? '');
  const currentContent =
    activeNote && draft.noteId === activeNote.id
      ? draft.content
      : (activeNote?.content ?? '');

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const flushDraft = async (
    note: WorkspaceNote | null,
    nextTitle: string,
    nextContent: string
  ) => {
    if (!note || (!isAdmin && note.authorId !== currentMember?.id)) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (nextTitle === note.title && nextContent === note.content) return;
    setSaving(true);
    await updateNote(note.id, { title: nextTitle, content: nextContent });
    setSaving(false);
  };

  const scheduleDraftSave = (
    note: WorkspaceNote,
    nextTitle: string,
    nextContent: string
  ) => {
    setDraft({ noteId: note.id, title: nextTitle, content: nextContent });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void flushDraft(note, nextTitle, nextContent);
    }, 350);
  };

  const taskByIdMap = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const activeLinkedTask = activeNote?.taskId
    ? taskByIdMap.get(activeNote.taskId)
    : undefined;

  const effectiveProjectId =
    activeNote?.projectId ?? activeLinkedTask?.projectId ?? '';

  const filteredTasksForProject = useMemo(() => {
    if (!effectiveProjectId) return tasks;
    return tasks.filter((t) => t.projectId === effectiveProjectId);
  }, [tasks, effectiveProjectId]);

  const activeMembers = useMemo(
    () => teamMembers.filter((m) => m.status === 'ACTIVE'),
    [teamMembers]
  );

  const selectedProject = effectiveProjectId
    ? getProjectById(effectiveProjectId)
    : undefined;
  const selectedMentionedMember = activeNote?.mentionedUserId
    ? getMemberById(activeNote.mentionedUserId)
    : undefined;
  const activeAuthor = activeNote ? getMemberById(activeNote.authorId) : undefined;

  const handleSelectNote = async (note: WorkspaceNote) => {
    if (activeNote && activeNote.id !== note.id) {
      await flushDraft(activeNote, currentTitle, currentContent);
    }
    setSelectedNoteId(note.id);
    setDraft({ noteId: note.id, title: note.title, content: note.content });
  };

  const handleCreateNote = async () => {
    if (activeNote) {
      await flushDraft(activeNote, currentTitle, currentContent);
    }
    const defaultTask = tasks[0];
    const defaultProjectId = defaultTask?.projectId ?? projects[0]?.id ?? null;
    const created = await addNote({
      title: isAdmin ? 'Admin Change Note' : 'Task Note',
      content: '',
      projectId: defaultProjectId,
      taskId: defaultTask?.id ?? null,
    });
    if (created) {
      setSelectedNoteId(created.id);
      setDraft({ noteId: created.id, title: created.title, content: created.content });
    }
  };

  const handleProjectChange = (nextProjectId: string) => {
    if (!activeNote || !canEditActiveNote) return;
    const nextProj = nextProjectId || null;
    const keepTask =
      activeNote.taskId &&
      nextProj &&
      tasks.some((t) => t.id === activeNote.taskId && t.projectId === nextProj);

    void updateNote(activeNote.id, {
      projectId: nextProj,
      taskId: keepTask ? activeNote.taskId : null,
    });
  };

  const handleTaskChange = (nextTaskId: string) => {
    if (!activeNote || !canEditActiveNote) return;
    const chosenTask = nextTaskId
      ? tasks.find((t) => t.id === nextTaskId)
      : undefined;
    void updateNote(activeNote.id, {
      taskId: nextTaskId || null,
      projectId: chosenTask ? chosenTask.projectId : effectiveProjectId || null,
    });
  };

  const handleInsertReference = () => {
    if (!activeNote || !canEditActiveNote) return;
    const parts: string[] = [];
    if (selectedProject) parts.push(`[Project: ${selectedProject.name}]`);
    if (activeLinkedTask) {
      parts.push(`[Task: ${activeLinkedTask.code} — ${activeLinkedTask.title}]`);
    }
    if (selectedMentionedMember) {
      parts.push(`@${selectedMentionedMember.name}`);
    }
    if (parts.length === 0) return;

    const tagLine = `${parts.join(' ')}: `;
    const separator =
      currentContent && !currentContent.endsWith('\n') ? '\n' : '';
    const updatedContent = `${currentContent}${separator}${tagLine}`;
    setDraft({ noteId: activeNote.id, title: currentTitle, content: updatedContent });
    void flushDraft(activeNote, currentTitle, updatedContent);
  };

  const handleSendToTask = async () => {
    if (!activeNote || !activeNote.taskId || !currentContent.trim()) return;
    await flushDraft(activeNote, currentTitle, currentContent);
    const targetTask = tasks.find((t) => t.id === activeNote.taskId);
    const projectPrefix = selectedProject ? `[${selectedProject.name}] ` : '';
    await addTaskComment(
      activeNote.taskId,
      `${projectPrefix}${currentTitle}\n${currentContent}`,
      isAdmin ? 'admin_note' : 'comment',
      activeNote.mentionedUserId ?? targetTask?.assigneeId
    );
  };

  return (
    <section
      aria-label="Task and Workspace Notepad"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-[#635BDB]">
            <NotebookPen className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Task Notepad
            </h2>
            <p className="text-[11px] text-slate-500">
              Draft notes or task instructions stored in the database.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCreateNote()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Note
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r bg-slate-50/40 max-h-[340px] overflow-y-auto divide-y divide-slate-100">
          {notes.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No notes yet. Click &ldquo;New Note&rdquo; to start writing.
            </div>
          ) : (
            notes.map((note) => {
              const selected = activeNote?.id === note.id;
              const linkedTask = note.taskId
                ? taskByIdMap.get(note.taskId)
                : undefined;
              const linkedProject = getProjectById(
                note.projectId ?? linkedTask?.projectId ?? ''
              );
              const mentioned = note.mentionedUserId
                ? getMemberById(note.mentionedUserId)
                : undefined;
              const author = getMemberById(note.authorId);
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => void handleSelectNote(note)}
                  className={cn(
                    'flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors',
                    selected
                      ? 'bg-indigo-50/70 border-l-2 border-l-[#635BDB]'
                      : 'hover:bg-slate-50'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-900">
                      {note.title || 'Untitled Note'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {note.pinned && (
                        <Pin className="h-3 w-3 text-[#635BDB]" />
                      )}
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                        {note.authorRole}
                      </span>
                    </div>
                  </div>
                  <p className="line-clamp-1 text-[11px] text-slate-500">
                    {note.content || 'Empty note...'}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <UserAvatar member={author} size="xs" />
                      {author?.name.split(' ')[0]}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {linkedProject && (
                        <span className="max-w-[110px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {linkedProject.name}
                        </span>
                      )}
                      {linkedTask && (
                        <span className="font-mono text-[#5249C9]">
                          {linkedTask.code}
                        </span>
                      )}
                      {mentioned && (
                        <span className="text-emerald-700 font-medium">
                          @{mentioned.name.split(' ')[0]}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8 p-4 sm:p-5">
          {!activeNote ? (
            <div className="flex h-56 flex-col items-center justify-center text-center text-xs text-slate-400">
              <NotebookPen className="h-6 w-6 mb-2 text-slate-300" />
              <p>Select a note or create a new one.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {!canEditActiveNote && (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-[11px] font-medium text-[#5249C9]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Shared note from {activeAuthor?.name ?? activeNote.authorRole} (Read-only)
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label="Note title"
                  readOnly={!canEditActiveNote}
                  value={currentTitle}
                  onChange={(e) =>
                    scheduleDraftSave(activeNote, e.target.value, currentContent)
                  }
                  onBlur={() =>
                    void flushDraft(activeNote, currentTitle, currentContent)
                  }
                  placeholder="Note title"
                  className="min-w-[200px] flex-1 border-b border-transparent bg-transparent text-sm font-semibold text-slate-900 focus:border-[#635BDB] focus:outline-none py-0.5 read-only:cursor-default"
                />

                {canEditActiveNote && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateNote(activeNote.id, { pinned: !activeNote.pinned })
                      }
                      className={cn(
                        'inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors',
                        activeNote.pinned
                          ? 'border-indigo-200 bg-indigo-50 text-[#5249C9]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      <Pin className="h-3 w-3" />
                      {activeNote.pinned ? 'Pinned' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteNote(activeNote.id)}
                      aria-label="Delete note"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Project, Task & Member Mention Controls */}
              <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-slate-200/80 bg-slate-50/70 p-2.5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="note-project-select"
                    className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    <FolderKanban className="h-3 w-3 text-slate-400" />
                    Project
                  </label>
                  <select
                    id="note-project-select"
                    aria-label="Mention project in note"
                    disabled={!canEditActiveNote}
                    value={effectiveProjectId}
                    onChange={(e) => handleProjectChange(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                  >
                    <option value="">General / All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="note-task-select"
                    className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    <ListTodo className="h-3 w-3 text-slate-400" />
                    Task
                  </label>
                  <select
                    id="note-task-select"
                    aria-label="Mention task in note"
                    disabled={!canEditActiveNote}
                    value={activeNote.taskId ?? ''}
                    onChange={(e) => handleTaskChange(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                  >
                    <option value="">
                      {effectiveProjectId && filteredTasksForProject.length === 0
                        ? 'No tasks in this project yet'
                        : 'No specific task'}
                    </option>
                    {filteredTasksForProject.slice(0, 60).map((t) => {
                      const proj = !effectiveProjectId
                        ? getProjectById(t.projectId)
                        : undefined;
                      return (
                        <option key={t.id} value={t.id}>
                          {proj ? `[${proj.name}] ` : ''}
                          {t.code} — {t.title}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="note-member-select"
                    className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    <AtSign className="h-3 w-3 text-slate-400" />
                    Mention Member
                  </label>
                  <select
                    id="note-member-select"
                    aria-label="Mention member in note"
                    disabled={!canEditActiveNote}
                    value={activeNote.mentionedUserId ?? ''}
                    onChange={(e) =>
                      void updateNote(activeNote.id, {
                        mentionedUserId: e.target.value || null,
                      })
                    }
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                  >
                    <option value="">No specific person</option>
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatRoleLabel(m.systemRole)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(selectedProject || activeLinkedTask || selectedMentionedMember) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedProject && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-[#5249C9]">
                        <FolderKanban className="h-3 w-3" />
                        {selectedProject.name}
                      </span>
                    )}
                    {activeLinkedTask && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        <span className="font-mono text-[#5249C9]">
                          {activeLinkedTask.code}
                        </span>
                        <span className="max-w-[180px] truncate">
                          {activeLinkedTask.title}
                        </span>
                      </span>
                    )}
                    {selectedMentionedMember && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                        @{selectedMentionedMember.name}
                      </span>
                    )}
                  </div>

                  {canEditActiveNote && (
                    <button
                      type="button"
                      onClick={handleInsertReference}
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <AtSign className="h-3 w-3" />
                      Insert Mention in Note
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {selectedProject
                    ? `Target: ${selectedProject.name}${activeLinkedTask ? ` → ${activeLinkedTask.code}` : ''}`
                    : 'General workspace note'}
                </span>
                <span>
                  {saving ? 'Saving...' : `Saved · ${formatTimestamp(activeNote.updatedAt)}`}
                </span>
              </div>

              <textarea
                rows={7}
                aria-label="Notepad content"
                readOnly={!canEditActiveNote}
                value={currentContent}
                onChange={(e) =>
                  scheduleDraftSave(activeNote, currentTitle, e.target.value)
                }
                onBlur={() =>
                  void flushDraft(activeNote, currentTitle, currentContent)
                }
                placeholder={
                  canEditActiveNote
                    ? 'Write changes, checklist items, or task notes here...'
                    : 'No instructions added yet.'
                }
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(transparent, transparent 27px, #F1F5F9 27px, #F1F5F9 28px)',
                  lineHeight: '28px',
                }}
                className="w-full rounded-[10px] border border-slate-200 bg-[#FCFDFE] px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#635BDB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15 read-only:cursor-default"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  Synced with PostgreSQL backend
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {canEditActiveNote && (
                    <button
                      type="button"
                      onClick={() =>
                        void flushDraft(activeNote, currentTitle, currentContent)
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Save Note
                    </button>
                  )}
                  {canEditActiveNote && activeNote.taskId && (
                    <button
                      type="button"
                      disabled={!currentContent.trim()}
                      onClick={() => void handleSendToTask()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-medium text-[#5249C9] hover:bg-indigo-100/70 disabled:opacity-40"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Post Note as Task Comment
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
