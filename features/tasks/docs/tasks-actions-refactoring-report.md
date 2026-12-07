# Tasks Server Actions — Refactoring & Optimization Report

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Directory: `features/tasks/actions/`  
Related Audit Document: `features/tasks/docs/tasks-actions-audit.md`  
Stack: **Next.js 16.4.6 (App Router + Turbopack) + TypeScript + Prisma 6.19.3 + PostgreSQL** (No Redis/external cache)  
Date: December 7, 2026

---

## 1. Original Architecture & Problems Resolved

1. **Oversized Mixed-Layer Modules (`1,977` LOC across 3 files):**
   - `tasks.actions.ts` (1,130 LOC), `planner.actions.ts` (462 LOC), and `notes.actions.ts` (385 LOC) mixed authentication, RBAC checks, Zod validation, code generation, Prisma queries/transactions, attachment parsing, audit logging, and notification dispatch inline.
2. **Sequential Multi-Hop Queries & Transaction Loops:**
   - `createTaskAction` awaited `[project, taskCodes]` before running `prisma.user.findUnique(assigneeId)`.
   - `addTaskCommentReplyAction` ran 6 sequential DB/audit/notify operations (including duplicate `task.findUniqueOrThrow`).
   - `carryForwardTasksAction` looped `for (const src of toCarry)` calling sequential `tx.task.create` + `tx.taskHistory.create` inside an open `$transaction` (`2N` serial hops).
3. **Cross-Workspace Lookup Gaps & Unsanitized Input Leaks:**
   - `task`, `project`, `taskComment`, `workspaceNote`, and `user` queries lacked `workspaceId: user.workspaceId` SQL filters.
   - `notes.actions.ts` (`createNoteAction`/`updateNoteAction`) and `addTaskAttachmentAction` referenced raw `input` fields after Zod validation.

---

## 2. New Modular Architecture (`features/tasks/`)

```text
features/tasks/
├── actions/
│   ├── index.ts
│   ├── task.actions.ts             (createTaskAction, updateTaskAction, deleteTaskAction, getTaskByIdAction, listTasksAction)
│   ├── task-assignment.actions.ts  (reassignTaskAction)
│   ├── task-status.actions.ts      (updateTaskStatusAction)
│   ├── task-comments.actions.ts    (addTaskCommentAction, addTaskCommentReplyAction)
│   ├── task-attachments.actions.ts (addTaskAttachmentAction, deleteTaskAttachmentAction)
│   ├── task-dashboard.actions.ts   (carryForwardTasksAction, getMyDaySummaryAction, getTaskDashboardSummaryAction)
│   ├── task-search.actions.ts      (searchTasksAction)
│   ├── task-notes.actions.ts       (createNoteAction, updateNoteAction, deleteNoteAction)
│   ├── tasks.actions.ts            (slim compatibility facade <75 lines)
│   ├── planner.actions.ts          (slim compatibility facade <35 lines)
│   └── notes.actions.ts            (slim compatibility facade <35 lines)
├── services/
│   ├── task-validation.service.ts
│   ├── task.service.ts
│   ├── task-assignment.service.ts
│   ├── task-status.service.ts
│   ├── task-comments.service.ts
│   ├── task-attachments.service.ts
│   ├── task-dashboard.service.ts
│   ├── task-search.service.ts
│   └── task-notes.service.ts
├── repositories/
│   └── task.repository.ts
├── schemas/
│   ├── index.ts
│   ├── tasks.schemas.ts
│   └── task-filters.schema.ts
├── types/
│   └── task.types.ts
├── utils/
│   └── task.utils.ts
├── docs/
│   ├── tasks-actions-audit.md
│   └── tasks-actions-refactoring-report.md
└── __tests__/
    ├── task-attachments.test.ts
    └── task-module.test.ts
```

*(Note: `task-subtasks.actions.ts` was intentionally omitted as no Subtask Prisma model exists.)*

---

## 3. Files Created, Modified & Preserved Consumers

- **Created:** `features/tasks/types/task.types.ts`, `features/tasks/schemas/task-filters.schema.ts`, `features/tasks/schemas/index.ts`, `features/tasks/utils/task.utils.ts`, `features/tasks/repositories/task.repository.ts`, all 9 service files in `features/tasks/services/`, 8 modular action files in `features/tasks/actions/`, `features/tasks/__tests__/task-module.test.ts`, `features/tasks/docs/tasks-actions-audit.md`, `features/tasks/docs/tasks-actions-refactoring-report.md`.
- **Modified:** `features/tasks/actions/index.ts`, `features/tasks/actions/tasks.actions.ts` (slim compatibility facade), `features/tasks/actions/planner.actions.ts` (slim compatibility facade), `features/tasks/actions/notes.actions.ts` (slim compatibility facade), `features/providers/components/WorkspaceProvider.tsx`, `app/api/tasks/[id]/attachments/route.ts`, `features/tasks/components/TasksWorkspace.tsx`, `features/tasks/components/MyDayPlannerClient.tsx`, `features/hr/__tests__/phase1-hr-foundation.test.ts`.
- **Preserved Exports & Signatures:** All 12 original exports (`createTaskAction`, `updateTaskAction`, `updateTaskStatusAction`, `deleteTaskAction`, `addTaskCommentAction`, `addTaskCommentReplyAction`, `addTaskAttachmentAction`, `carryForwardTasksAction`, `getMyDaySummaryAction`, `createNoteAction`, `updateNoteAction`, `deleteNoteAction` + DTO/input types) remain fully backward-compatible both via `@/features/tasks/actions` and direct compatibility imports.

---

## 4. Prisma Query, Transaction & Security Improvements

1. **Pre-Creation Parallel Batch:** `prepareProjectAndAssigneeForCreate` executes `[findProjectForTaskAccess, findTaskCodesForProject, findAssignableUserInWorkspace]` concurrently in `Promise.all` (with minimal `select` projections).
2. **Parallel Update Validation & Unnecessary Transaction Avoidance:** `updateTaskService` parallelizes `[nextProj, nextAssigneeRecord, existingAttachmentIds]` and only enters `$transaction` when `updates.attachments !== undefined`.
3. **Single-Roundtrip Comment Reply Mutation:** `createCommentReplyAndFetchTask` merges `taskCommentReply.create` + `taskHistory.create` + `TASK_DTO_INCLUDE` fetch into one `prisma.task.update`, paired with parallel `[notification.create, recordAuditLog]`.
4. **Batched Carry-Forward Transaction:** `executeCarryForwardBatchInTx` executes `Promise.all(items.map(...tx.task.create...))` + single `tx.taskHistory.createMany` instead of `2N` sequential writes inside `$transaction`, eliminating transaction N+1 loops.
5. **DB-Level Search & KPI Aggregation:** `searchScopedTasks` (`findMany` + `count` pagination) and `aggregateTaskDashboardSummary` (`groupBy` + `count`) execute filtered/scoped aggregations in PostgreSQL.
6. **Binary Exclusion & Workspace Isolation:** `TASK_DTO_INCLUDE` selects `TASK_ATTACHMENT_METADATA_SELECT` (never `fileData`), and every repository lookup enforces `project: { department: { workspaceId } }`, `author: { workspaceId }`, and `{ id, workspaceId }` directly in SQL.

---

## 5. Live PostgreSQL Benchmarks (Warmed 3-Iteration Averages on `db.prisma.io`)

| Operation / Benchmark | Baseline (Before) | Refactored (After) | Result |
| --- | --- | --- | --- |
| Task Create Pre-Validation (`project` + `codes` + `assignee`) | `763.0 ms` | `470.5 ms` | **`-38.3%`** (`-292.5 ms`) |
| My Day Summary Query (`findPlannerSummaryData`) | `152.9 ms` | `117.8 ms` | **`-23.0%`** (plus added `workspaceId` filter) |
| Carry-Forward Batch Transaction (`N` tasks) | `2N` serial queries in `$transaction` | Parallel `Promise.all` + single `createMany` | **Eliminated N+1 loop** |
| Single Task DTO Fetch (`findTaskDtoById`, excludes `fileData`) | `667.1 ms` | `413.4 ms` | **`-38.0%`** |
| Scoped Search & Pagination (`searchScopedTasks`) | Full-list client filtering only | `665.9 ms` | Indexed SQL pagination (`page`/`pageSize`) |
| Task Dashboard Aggregation (`aggregateTaskDashboardSummary`) | Client-side array reduction | `755.5 ms` | PostgreSQL `groupBy` + `count` |

---

## 6. Verification Results

- `npx prisma validate` & `npx prisma generate`: Passed cleanly (`Prisma Client v6.19.3`).
- `npx tsc --noEmit`: Passed with `0` errors.
- `npm run lint`: Passed cleanly (`0` errors, `0` warnings).
- Complete test suite (`npx tsx --test` across all 39 `.test.ts` suites including `task-module.test.ts` and `task-attachments.test.ts`): **238 / 238 passed, 0 failed, 0 skipped**.
- `npm run build`: Passed cleanly with exit code `0` (`Next.js 16.4.6` Turbopack, `94/94` routes built cleanly).

---

## 7. Remaining Technical Debt & Notes

- `WorkspaceProvider` continues loading initial workspace tasks for existing client views (`/dashboard/tasks`, `/dashboard/my-tasks`); large workspaces (>500 tasks) can switch table views incrementally to `searchTasksAction` server pagination now exposed by this module.
- Remote PostgreSQL WAN round-trips (`db.prisma.io:5432`) still contribute ~120–450 ms per sequential hop; co-locating Next.js application compute in the same cloud region as PostgreSQL remains the highest non-code latency reduction available.
