# Tasks Components — Complete Audit & Optimization Map

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Directory: `features/tasks/components/`  
Date: December 7, 2026

---

## 1. Component Inventory (`features/tasks/components/` — 4,370 LOC)

| Component | File Path | LOC | Purpose & Functionality | Category |
| --- | --- | --- | --- | --- |
| `TasksWorkspace` | `features/tasks/components/TasksWorkspace.tsx` | 1,068 | Main `/dashboard/tasks` & `/dashboard/my-tasks` view: quick daily plan form, search + multi-filter + sort toolbar, List (grouped by status) & Kanban toggle, inline comment expansion, CSV export, Employee Daily Summary drawer/modal, Delete confirm, `TaskNotepad`. | **B — Tasks-Specific** |
| `MyDayPlannerClient` | `features/tasks/components/MyDayPlannerClient.tsx` | 786 | `/dashboard/my-day` daily planner: date jump, 5 overview stats + progress track, Today plan & Carry-Forward batch trigger, 7-day bar summary, Daily Plan History table. | **B — Tasks-Specific** |
| `TaskNotepad` | `features/tasks/components/TaskNotepad.tsx` | 586 | Persistent database workspace/task notepad with debounced autosave, project/task/member mention linking, pinning, and one-click posting to task comments. | **B — Tasks-Specific** |
| `CreateTaskDialog` | `features/tasks/components/CreateTaskDialog.tsx` | 577 | Create & Edit Task modal (`title`, `description`, `projectId`, `assigneeId`, priority/status, dates, estimated minutes, planner notes, binary attachments with View/Download/Remove). | **B — Tasks-Specific** |
| `TaskDetailsDrawer` | `features/tasks/components/TaskDetailsDrawer.tsx` | 482 | Slide-over Task Details drawer: status/priority controls, assignee/project metadata, real `FormData` file upload (`Add File`), View/Download attachments, `TaskInlineComments`, Activity History, Delete confirm. | **B — Tasks-Specific** |
| `TaskInlineComments` | `features/tasks/components/TaskInlineComments.tsx` | 389 | Linked Notes display + threaded Task Comments / Admin Change Notes + inline reply forms. | **B — Tasks-Specific** |
| `TaskAttachmentPreviewModal` (+ `TaskAttachmentRowActions`, `triggerAttachmentDownload`) | `features/tasks/components/TaskAttachmentPreviewModal.tsx` | 303 | Document preview modal (PDF/image/text iframe or image preview, unsupported-format fallback, Open in New Tab, Blob/endpoint Download) & shared row action buttons. | **A/B — Shared Task Attachment Preview** |
| `TaskKanbanBoard` | `features/tasks/components/TaskKanbanBoard.tsx` | 169 | 5-column HTML5 drag-and-drop Kanban board grouped by `TaskStatus`, showing task notes, comments count, assignee avatar, priority, and due date. | **B — Tasks-Specific** |
| Barrel (`index.ts`) | `features/tasks/components/index.ts` | 9 | Re-exports `TasksWorkspace`, `TasksPage`, `MyDayPlannerClient`, `CreateTaskDialog`, `TaskDetailsDrawer`, `TaskInlineComments`, `TaskNotepad`. | **Barrel** |

---

## 2. Route & Consumer Mapping

- **Routes (App Router):**
  - `app/dashboard/tasks/page.tsx` (Server Component → `<TasksWorkspace />`)
  - `app/dashboard/my-tasks/page.tsx` (`'use client'` RBAC viewer check → `<TasksWorkspace onlyMine />`)
  - `app/dashboard/my-day/page.tsx` (Server Component → `<MyDayPlannerClient />`)
- **Cross-App Consumers:**
  - `components/layout/DashboardLayout.tsx`: `dynamic(() => import('@/features/tasks').then(...))` for `CreateTaskDialog` and `TaskDetailsDrawer` (**barrel pull issue**).
  - `features/projects/components/ProjectDetailClient.tsx`: uses `openCreateTaskModal` & `openTaskDrawer` via `useWorkspace()` (opened globally via `DashboardLayout`).

---

## 3. Reusability & Duplicate Audit

1. **Duplicate Progress Bar (`MyDayPlannerClient.tsx:432`):**
   `MyDayPlannerClient` still renders an inline `<div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#635BDB]" .../></div>` instead of reusing the global accessible `components/common/ProgressBar.tsx` created during the Projects refactor.
2. **Existing Global Primitives to Reuse Cleanly:**
   - `ProgressBar` (`components/common/ProgressBar.tsx`) for `MyDayPlannerClient` completion stat and `TasksWorkspace` employee daily summary cards.
   - `PaginationBar` (`components/common/PaginationBar.tsx`) for large task status groups in `TasksWorkspace` when a group exceeds threshold size.
   - `OverlayLoadingFallback` / `PanelLoadingFallback` (`components/common/LazyFallback.tsx`) for lazy-loaded modals, history tabs, and drawers.
3. **Pure Helper Extraction (`features/tasks/utils/task.utils.ts`):**
   - Task filtering, sorting, and grouping helpers can stay clean and testable alongside memoized components.

---

## 4. Performance, Bundling & Rendering Bottlenecks Identified

| ID | File & Lines | Issue | Severity |
| --- | --- | --- | --- |
| **T1** | `components/layout/DashboardLayout.tsx:14-21, 102-103` | `dynamic(() => import('@/features/tasks').then(...))` imports from `@/features/tasks` barrel, dragging `TasksWorkspace` (1,068 LOC), `MyDayPlannerClient` (786 LOC), `TaskNotepad` (586 LOC), etc. into the shared dialog/drawer chunks, and mounts `<CreateTaskDialog />` & `<TaskDetailsDrawer />` eagerly on every `/dashboard/*` route even when closed. | **Critical** |
| **T2** | `TasksWorkspace.tsx:159-224, 728-731` | `filteredTasks` filters & sorts synchronously on every keystroke (`search`) without `useDeferredValue`; List view then runs `filteredTasks.filter(t => t.status === status)` **5 separate times** per render instead of single-pass `Map` grouping. Inline row rendering re-renders every visible task row on quick-add typing or comment expansion. | **High** |
| **T3** | `TasksWorkspace.tsx:32, 37, 975-1065` | Statically imports `ConfirmDialog` and renders the Employee Daily Plan History `Modal` inline, increasing initial route JS even when neither overlay is open. No group pagination for huge workspaces. | **Medium** |
| **T4** | `TaskKanbanBoard.tsx:48, 90` | Re-filters `tasks.filter(t => t.status === status)` 5× AND filters `notes.filter(n => n.taskId === task.id ...)` **inside every card** (`O(S × T × N)` per drag-hover frame when `setDragOverStatus` updates!). | **High** |
| **T5** | `MyDayPlannerClient.tsx:223-364, 432, 631-784` | Inline `renderTaskRow` recreates per-row JSX for every task on quick-add typing; History tab (`7-day bar summary` + `Daily Plan History table`) is bundled eagerly even when on `Today` tab; `ConfirmDialog` is statically imported; Completion bar duplicates `ProgressBar`. | **Medium** |
| **T6** | `TaskDetailsDrawer.tsx:20, 31, 46` & `CreateTaskDialog.tsx:17` | Statically imports `TaskAttachmentPreviewModal` (303 LOC) in both components, plus statically imports `ConfirmDialog` and `TaskInlineComments` (389 LOC) in `TaskDetailsDrawer` even before preview/delete overlays open. | **Medium** |
| **T7** | `TaskNotepad.tsx:257` & `TaskInlineComments.tsx:41` | `TaskNotepad` executes `tasks.find(t => t.id === note.taskId)` per note row inside `.map()` (`O(N × T)`); `TaskInlineComments` filters `notes` array on every comment draft keystroke instead of memoizing by `[notes, task.id]`. | **Medium** |

---

## 5. Planned Refactoring Sequence

1. **Global Layout & Shared Primitive Consolidation:**
   - Update `DashboardLayout.tsx` to import `CreateTaskDialog` & `TaskDetailsDrawer` via direct component paths and gate rendering on `createTaskModalOpen || Boolean(editingTask)` and `Boolean(selectedTaskId)`.
   - Reuse `ProgressBar` in `MyDayPlannerClient` and `TaskEmployeeSummariesPanel`.
2. **Modularization & Lazy Loading (`features/tasks/components/`):**
   - Extract `TaskListRow` (`React.memo`), `TaskDailyPlanQuickForm`, `TaskEmployeeSummariesPanel`, and lazy `TaskHistoryInspectionModal` from `TasksWorkspace.tsx`, adding `useDeferredValue`, single-pass status grouping, group `PaginationBar` for large lists (>25 tasks/group), and lazy `ConfirmDialog`.
   - Extract `MyDayTaskRow` (`React.memo`) and lazy `MyDayHistoryTab` from `MyDayPlannerClient.tsx`, plus lazy `ConfirmDialog`.
   - Dynamic-import `TaskAttachmentPreviewModal` in `CreateTaskDialog.tsx` and `TaskDetailsDrawer.tsx` (gated on `previewAttachment`), plus lazy `ConfirmDialog` & `TaskInlineComments` in `TaskDetailsDrawer.tsx`.
3. **Render Optimization Across Kanban, Notepad & Comments:**
   - Index `tasksByStatus` and `notesByTaskId` via `useMemo` + memoized cards in `TaskKanbanBoard.tsx`.
   - Index `taskById` in `TaskNotepad.tsx` (`O(1)` lookup) and memoize `linkedNotes` in `TaskInlineComments.tsx`.
