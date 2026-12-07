import type { DepartmentName, Project, ProjectStatus } from '@/types';

export interface CreateProjectInputAction {
  name: string;
  code: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  department?: DepartmentName;
  departmentId?: string;
}

export type UpdateProjectInputAction = Partial<CreateProjectInputAction>;

export interface ProjectActionErrorWithStatus {
  ok: false;
  status: number;
  error: string;
}

export type ProjectByIdResult =
  | { ok: true; data: Project }
  | ProjectActionErrorWithStatus;

export interface ProjectMemberDetail {
  userId: string;
  name: string;
  email: string;
  roleTitle: string;
  departmentName: string;
  status: string;
  avatarColor: string;
  initials: string;
  projectRole: string;
  assignedAt: string;
}

export interface ProjectStatusUpdateInput {
  projectId: string;
  status: ProjectStatus;
}

export type ProjectSortField = 'createdAt' | 'deadline' | 'name' | 'status';
export type SortDirection = 'asc' | 'desc';

export interface ProjectSearchInput {
  query?: string;
  status?: ProjectStatus | 'all';
  departmentId?: string;
  page?: number;
  pageSize?: number;
  sortBy?: ProjectSortField;
  sortOrder?: SortDirection;
}

export interface ProjectSearchResult {
  items: Project[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProjectDashboardStatusBreakdown {
  status: ProjectStatus | string;
  count: number;
}

export interface ProjectDashboardDepartmentBreakdown {
  departmentId: string;
  departmentName: string;
  count: number;
}

export interface ProjectDashboardSummary {
  totalProjects: number;
  activeProjects: number;
  planningProjects: number;
  onHoldProjects: number;
  completedProjects: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  completionRate: number;
  byStatus: ProjectDashboardStatusBreakdown[];
  byDepartment: ProjectDashboardDepartmentBreakdown[];
  recentProjects: Project[];
}

export interface ProjectAccessRow {
  id: string;
  code: string;
  name: string;
  ownerId: string;
  departmentId: string;
  status: string;
  department: { workspaceId: string; name: string };
  members: Array<{ userId: string; projectRole: string }>;
}

export interface ProjectDtoRow {
  id: string;
  code: string;
  name: string;
  description: string;
  ownerId: string;
  departmentId: string;
  department: { name: string; workspaceId: string };
  status: string;
  startDate: string;
  deadline: string;
  members: Array<{ userId: string; projectRole: string }>;
}
