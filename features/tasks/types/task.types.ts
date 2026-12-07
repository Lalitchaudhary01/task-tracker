import type { Priority, Task, TaskSource, TaskStatus } from '@/types';

export interface TaskAttachmentInput {
  id?: string;
  name: string;
  size: string;
  type: string;
  mimeType?: string;
  hasFile?: boolean;
  dataBase64?: string;
  uploadedAt?: string;
  uploadedBy?: string;
}

export interface CreateTaskInputAction {
  title: string;
  description: string;
  projectId: string;
  assigneeId: string;
  priority: Priority;
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  plannedDate?: string | null;
  estimatedMinutes?: number | null;
  plannerNotes?: string;
  attachments: TaskAttachmentInput[];
}

export type UpdateTaskInputAction = Partial<CreateTaskInputAction>;

export type TaskByIdResult =
  | { ok: true; data: Task }
  | { ok: false; status: number; error: string };

export interface ReassignTaskInput {
  taskId: string;
  assigneeId: string;
  projectId?: string;
}

export type TaskSortField = 'createdAt' | 'dueDate' | 'priority' | 'status' | 'title';
export type SortDirection = 'asc' | 'desc';

export interface TaskSearchInput {
  query?: string;
  status?: TaskStatus | 'all';
  priority?: Priority | 'all';
  projectId?: string;
  assigneeId?: string;
  taskSource?: TaskSource | 'all';
  page?: number;
  pageSize?: number;
  sortBy?: TaskSortField;
  sortOrder?: SortDirection;
}

export interface TaskSearchResult {
  items: Task[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface TaskDashboardSummary {
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  inReviewTasks: number;
  blockedTasks: number;
  completedTasks: number;
  overdueTasks: number;
  completionRate: number;
  byStatus: Array<{ status: string; count: number }>;
  byPriority: Array<{ priority: string; count: number }>;
  recentTasks: Task[];
}

export interface DailyPlanHistoryRow {
  date: string;
  plannedCount: number;
  completedCount: number;
  pendingCount: number;
  carryForwardCount: number;
  selfCreatedCount: number;
  adminAssignedCount: number;
  completionRate: number;
}

export interface MyDaySummaryDTO {
  employeeId: string;
  employeeName: string;
  date: string;
  todayStats: {
    totalPlanned: number;
    completedCount: number;
    pendingCount: number;
    overdueCount: number;
    completionRate: number;
    selfCreatedCount: number;
    adminAssignedCount: number;
  };
  historyByDate: DailyPlanHistoryRow[];
  weeklySummary: Array<{
    date: string;
    label: string;
    completedCount: number;
    plannedCount: number;
  }>;
}

export interface ProjectForTaskAccess {
  id: string;
  code: string;
  name: string;
  ownerId: string;
  departmentId: string;
  members: Array<{ userId: string }>;
}

export interface TaskAccessRow {
  id: string;
  code: string;
  title: string;
  projectId: string;
  assigneeId: string;
  assignedById: string;
  status: string;
  taskSource: string;
  completedAt: Date | null;
  project: ProjectForTaskAccess;
}

export interface PlannerTaskRow {
  id: string;
  status: string;
  taskSource: string;
  assignedById: string;
  assigneeId: string;
  startDate: string;
  dueDate: string;
  plannedDate: string | null;
  carriedForwardFromId: string | null;
  completedAt: Date | null;
  createdAt: string;
}

export interface CreateNoteInput {
  title: string;
  content: string;
  projectId?: string | null;
  taskId?: string | null;
  mentionedUserId?: string | null;
  pinned?: boolean;
}

export type UpdateNoteInput = Partial<CreateNoteInput>;
