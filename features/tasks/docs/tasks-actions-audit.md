# Tasks Server Actions — Complete Audit & Dependency Map

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Directory: `features/tasks/actions/`  
Date: December 7, 2026

---

## 1. Current File Inventory (`features/tasks/actions/`)

| File | LOC | Exported Functions / Types |
| --- | --- | --- |
| `tasks.actions.ts` | 1,130 | `CreateTaskInputAction` (type), `createTaskAction`, `updateTaskAction`, `updateTaskStatusAction`, `deleteTaskAction`, `addTaskCommentAction`, `addTaskCommentReplyAction`, `addTaskAttachmentAction` |
| `planner.actions.ts` | 462 | `DailyPlanHistoryRow`, `MyDaySummaryDTO`, `carryForwardTasksAction`, `getMyDaySummaryAction` |
| `notes.actions.ts` | 385 | `createNoteAction`, `updateNoteAction`, `deleteNoteAction` |
| `index.ts` | 3 | Re-exports `./tasks.actions`, `./notes.actions`, `./planner.actions` |

---

## 2. Action-by-Action Audit & Consumer Mapping

| Action | Consumers | Permissions & Auth | Current DB Queries / Issues |
| --- | --- | --- | --- |
| `createTaskAction` | `WorkspaceProvider.tsx` (`createTask`) | `requireAuth()`, `canCreateSelfAssignedTask`, `tasks.assign` for others | Creates `__personal__` project sequentially if needed; waits on `[project, taskCodes]` THEN sequentially queries `user.findUnique(assigneeId)`; does not scope `project` or `assignee` queries by `user.workspaceId`; reads `input.assigneeId` alongside `parsed.data`. |
| `updateTaskAction` | `WorkspaceProvider.tsx` (`updateTask`) | `requireAuth()`, `canAccessTask`, `canEditTaskDetails`, `tasks.update_status`, `tasks.assign` | Queries `task` -> sequentially queries `nextProj` -> sequentially queries `user` -> sequentially queries `taskAttachment.findMany` -> opens `$transaction` even when `attachments` is undefined -> runs notification & audit log. Lacks SQL `workspaceId` filter on `task` & `project` & `user`. |
| `updateTaskStatusAction` | `WorkspaceProvider.tsx` (`updateTaskStatus`) | `requireAuth()`, `tasks.update_status`, `canAccessTask`, Employee own-task check | Queries `task` without SQL `workspaceId` filter -> updates task -> audit log. |
| `deleteTaskAction` | `WorkspaceProvider.tsx` (`deleteTask`) | `requireAuth()`, `canDeleteOwnedTask` | Queries `task` without `workspaceId` filter -> runs parallel delete + audit log. |
| `addTaskCommentAction` | `WorkspaceProvider.tsx` (`addTaskComment`) | `requireAuth()`, non-`VIEWER`, `canAccessTask` | Queries `task` without `workspaceId` filter -> updates task creating comment & history -> **sequentially** awaits `notification.create` and THEN `recordAuditLog`. |
| `addTaskCommentReplyAction` | `WorkspaceProvider.tsx` (`addTaskCommentReply`) | `requireAuth()`, non-`VIEWER`, `canAccessTask` | **6 sequential queries**: `taskComment.findUnique` -> `taskCommentReply.create` -> `taskHistory.create` -> `notification.create` -> `task.findUniqueOrThrow` -> `recordAuditLog`. Lacks `workspaceId` filter and `use`-parsed payload consistency. |
| `addTaskAttachmentAction` | `app/api/tasks/[id]/attachments/route.ts` | `requireAuth()`, non-`VIEWER`, `canAccessTask`, Employee assignee check | Queries `task` without `workspaceId` filter -> updates task creating attachment + history -> logs `input.name` instead of sanitized `parsedBytes.cleanName`. |
| `carryForwardTasksAction` | `MyDayPlannerClient.tsx` | `requireAuth()`, non-`VIEWER`, `isSelfAssignedTask` | **N+1 Serial Loop Inside `$transaction`:** runs `for (const src of toCarry) { await tx.task.create(...); await tx.taskHistory.create(...); }` serially (`2N` queries inside open transaction). Also `sources` lacks `workspaceId` scope and fetches full `project` relation instead of `{ id, code }`. |
| `getMyDaySummaryAction` | `TasksWorkspace.tsx`, `MyDayPlannerClient.tsx` | `requireAuth()`, self or `isAdmin` or `directLeadReportIds` / `directManagerReportIds` | `prisma.user.findUnique` does not verify `workspaceId: actor.workspaceId` or `deletedAt === null`; `task.findMany` also lacks `project: { department: { workspaceId: actor.workspaceId } }`. |
| `createNoteAction` / `updateNoteAction` / `deleteNoteAction` | `WorkspaceProvider.tsx` | `requireAuth()`, non-`VIEWER`, `canAccessTask` / `canAccessProject`, author-or-admin edit/delete | `resolveNoteTargets` queries `task`, `project`, and `mentionedUser` sequentially without `workspaceId` scoping; `createNoteAction` / `updateNoteAction` read raw `input` fields instead of `parsed.data`, and execute `notification.create` sequentially. `updateNoteAction`/`deleteNoteAction` lack `author.workspaceId` check. |

---

## 3. Additional Feature Audit Notes

- **Consumers Found Across Repo:**
  - `features/providers/components/WorkspaceProvider.tsx` (`tasks.actions.ts`, `notes.actions.ts`)
  - `app/api/tasks/[id]/attachments/route.ts` (`addTaskAttachmentAction` in `tasks.actions.ts`)
  - `features/tasks/components/TasksWorkspace.tsx` (`getMyDaySummaryAction` in `planner.actions.ts`)
  - `features/tasks/components/MyDayPlannerClient.tsx` (`carryForwardTasksAction`, `getMyDaySummaryAction` in `planner.actions.ts`)
  - `features/hr/__tests__/phase1-hr-foundation.test.ts:352` (asserts `isUserAssignable` enforcement)
  - `lib/__tests__/audit-hardening.test.ts` (imports schemas from `features/tasks/schemas/tasks.schemas.ts`)
- **Database Indexes (`prisma/schema.prisma`):**
  `Task` already has composite and sort indexes covering all query patterns (`[projectId, createdAt]`, `[assigneeId, createdAt]`, `[assignedById]`, `[createdAt]`, `[status]`, `[projectId, status]`, `[assigneeId, plannedDate]`, `[assigneeId, status]`, `[taskSource]`). No blind index additions are required.
- **No Subtasks Model Exists:** `prisma/schema.prisma` contains `Task`, `TaskAttachment`, `TaskComment`, `TaskCommentReply`, `TaskHistory`, and `WorkspaceNote` — no `Subtask` model exists, so `task-subtasks.actions.ts` will not be created as empty boilerplate.

---

## 4. Target Modular Architecture (`features/tasks/`)

```text
features/tasks/
├── actions/
│   ├── index.ts
│   ├── task.actions.ts              (createTaskAction, updateTaskAction, deleteTaskAction, getTaskByIdAction, listTasksAction)
│   ├── task-assignment.actions.ts   (reassignTaskAction)
│   ├── task-status.actions.ts       (updateTaskStatusAction)
│   ├── task-comments.actions.ts     (addTaskCommentAction, addTaskCommentReplyAction)
│   ├── task-attachments.actions.ts  (addTaskAttachmentAction, deleteTaskAttachmentAction)
│   ├── task-dashboard.actions.ts    (getMyDaySummaryAction, carryForwardTasksAction, getTaskDashboardSummaryAction)
│   ├── task-search.actions.ts       (searchTasksAction)
│   ├── task-notes.actions.ts        (createNoteAction, updateNoteAction, deleteNoteAction)
│   ├── tasks.actions.ts             (slim backward-compatible facade)
│   ├── planner.actions.ts           (slim backward-compatible facade)
│   └── notes.actions.ts             (slim backward-compatible facade)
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
```
