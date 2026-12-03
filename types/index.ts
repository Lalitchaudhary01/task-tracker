export type LoginRole =
  | 'Admin'
  | 'IT'
  | 'Marketing'
  | 'Operation'
  | 'Backend'
  | 'Finance';

export type SystemRoleName =
  | 'ADMIN'
  | 'MANAGER'
  | 'TEAM_LEAD'
  | 'EMPLOYEE'
  | 'VIEWER';

export type UserRole = SystemRoleName | (string & {});

export type PermissionKey =
  | 'users.view'
  | 'users.create'
  | 'users.edit'
  | 'users.delete'
  | 'users.manage_roles'
  | 'projects.view'
  | 'projects.create'
  | 'projects.edit'
  | 'projects.delete'
  | 'projects.manage_members'
  | 'tasks.view'
  | 'tasks.create'
  | 'tasks.edit'
  | 'tasks.delete'
  | 'tasks.assign'
  | 'tasks.update_status'
  | 'analytics.view'
  | 'analytics.team_view'
  | 'settings.view'
  | 'settings.manage';

export interface RolePermissionSet {
  canCreateProject: boolean;
  canEditProject: boolean;
  canCreateTask: boolean;
  canAssignTask: boolean;
  canDeleteTask: boolean;
  canManageTeam: boolean;
  canEditSettings: boolean;
}

export type UserStatus = 'ACTIVE' | 'INACTIVE';

export type AvailabilityStatus =
  | 'Available'
  | 'In Meeting'
  | 'Focus Mode'
  | 'On Leave';

export type DepartmentName =
  | 'Admin'
  | 'IT'
  | 'Marketing'
  | 'Operation'
  | 'Backend'
  | 'Finance'
  | (string & {});

export type TaskStatus =
  | 'Todo'
  | 'In Progress'
  | 'In Review'
  | 'Completed'
  | 'Blocked';

export type Priority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ProjectStatus = 'Active' | 'Planning' | 'On Hold' | 'Completed';

export type ActivityType =
  | 'task_created'
  | 'task_updated'
  | 'status_changed'
  | 'comment_added'
  | 'project_created'
  | 'project_updated'
  | 'member_added'
  | 'member_updated'
  | 'settings_updated'
  | string;

export interface PermissionDefinition {
  id: string;
  key: PermissionKey;
  resource: 'users' | 'projects' | 'tasks' | 'analytics' | 'settings';
  action: string;
  label: string;
  description: string;
  isAdminOnly: boolean;
}

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  isAdmin: boolean;
  userCount: number;
  permissions: PermissionKey[];
  createdAt?: string;
}

export interface DepartmentItem {
  id: string;
  name: string;
  description: string;
}

export interface TeamItem {
  id: string;
  name: string;
  departmentId: string;
  departmentName?: string;
  leadId: string | null;
}

export interface Attachment {
  id: string;
  name: string;
  size: string;
  type: string;
  uploadedAt: string;
}

export interface CommentReply {
  id: string;
  authorId: string;
  authorName?: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  authorId: string;
  authorName?: string;
  content: string;
  createdAt: string;
  kind?: 'comment' | 'admin_note';
  authorRole?: string;
  targetUserId?: string;
  replies?: CommentReply[];
}

export interface WorkspaceNote {
  id: string;
  title: string;
  content: string;
  projectId?: string;
  taskId?: string;
  mentionedUserId?: string;
  authorId: string;
  authorRole: string;
  pinned?: boolean;
  updatedAt: string;
}

export interface TimelineEntry {
  id: string;
  actorId: string;
  action: string;
  note?: string;
  timestamp: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  loginRole: LoginRole;
  roleTitle: string;
  systemRole: UserRole;
  roleId: string;
  isAdminRole?: boolean;
  department: DepartmentName;
  departmentId: string;
  teamId?: string | null;
  teamName?: string | null;
  managerId?: string | null;
  managerName?: string | null;
  teamLeadId?: string | null;
  teamLeadName?: string | null;
  status: UserStatus;
  availability: AvailabilityStatus;
  avatarColor: string;
  initials: string;
  location: string;
  joinedDate: string;
  bio: string;
  permissions?: PermissionKey[];
}

export type TaskSource = 'ADMIN_ASSIGNED' | 'SELF_ASSIGNED';

export interface Task {
  id: string;
  code: string;
  title: string;
  description: string;
  projectId: string;
  assignedById: string;
  assigneeId: string;
  priority: Priority;
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  plannedDate?: string | null;
  taskSource?: TaskSource;
  completedAt?: string | null;
  carriedForwardFromId?: string | null;
  estimatedMinutes?: number | null;
  plannerNotes?: string;
  createdAt: string;
  attachments: Attachment[];
  comments: CommentItem[];
  history: TimelineEntry[];
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  memberRoles?: Record<string, string>;
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  department: DepartmentName;
  departmentId: string;
}

export interface ActivityLogItem {
  id: string;
  type: ActivityType;
  actorId: string;
  actorName?: string;
  actorRole?: string;
  targetId?: string;
  targetType?: string;
  targetLabel?: string;
  projectId?: string;
  message: string;
  detail?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  link: string;
  targetId?: string;
  targetType?: string;
}

export interface WorkspaceSettings {
  workspaceName: string;
  workspaceSlug: string;
  workspacePlan: string;
  timezone: string;
  dateFormat: string;
  workingDays: string;
  defaultTaskView: 'list' | 'kanban';
  density: 'comfortable' | 'compact';
  emailNotifications: boolean;
  deadlineReminders: boolean;
  commentMentions: boolean;
}

export interface WorkspaceOption {
  id: string;
  name: string;
  plan: string;
  memberCount: number;
}

export interface ActionErrorResult {
  ok: false;
  error: string;
}

export interface ActionSuccessResult<T> {
  ok: true;
  data: T;
}

export type ActionResult<T = void> = ActionSuccessResult<T> | ActionErrorResult;

export type PasswordCategory =
  | 'Work'
  | 'Cloud & Dev'
  | 'Finance'
  | 'Social'
  | 'Personal'
  | 'Other';

export interface PasswordVaultEntry {
  id: string;
  title: string;
  username: string;
  url: string;
  category: PasswordCategory;
  password: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceBundle {
  currentUser: TeamMember;
  workspace: WorkspaceOption;
  settings: WorkspaceSettings;
  projects: Project[];
  tasks: Task[];
  teamMembers: TeamMember[];
  departments: DepartmentItem[];
  teams: TeamItem[];
  roles: RoleDefinition[];
  permissionsCatalog: PermissionDefinition[];
  notes: WorkspaceNote[];
  notifications: NotificationItem[];
  activities: ActivityLogItem[];
  auditLogs: AuditLogEntry[];
}
