import { PermissionKey, SystemRoleName } from '@/types';

export interface PermissionSeedSpec {
  key: PermissionKey;
  resource:
    | 'users'
    | 'projects'
    | 'tasks'
    | 'analytics'
    | 'settings'
    | 'hr'
    | 'drive'
    | 'marketing';
  action: string;
  label: string;
  description: string;
  isAdminOnly: boolean;
}

export const PERMISSION_CATALOG: PermissionSeedSpec[] = [
  // Users
  {
    key: 'users.view',
    resource: 'users',
    action: 'view',
    label: 'View Users',
    description: 'View employee directory, profiles, departments, and status.',
    isAdminOnly: false,
  },
  {
    key: 'users.create',
    resource: 'users',
    action: 'create',
    label: 'Create Users',
    description: 'Create new employee accounts and assign initial departments.',
    isAdminOnly: false,
  },
  {
    key: 'users.edit',
    resource: 'users',
    action: 'edit',
    label: 'Edit Users',
    description: 'Update user profiles, departments, managers, and active status.',
    isAdminOnly: false,
  },
  {
    key: 'users.delete',
    resource: 'users',
    action: 'delete',
    label: 'Delete Users',
    description: 'Permanently remove non-admin user accounts from the workspace.',
    isAdminOnly: true,
  },
  {
    key: 'users.manage_roles',
    resource: 'users',
    action: 'manage_roles',
    label: 'Manage Roles & Assignments',
    description: 'Assign user roles and configure custom roles and permission matrices.',
    isAdminOnly: true,
  },

  // Projects
  {
    key: 'projects.view',
    resource: 'projects',
    action: 'view',
    label: 'View Projects',
    description: 'View authorized projects, milestones, and member rosters.',
    isAdminOnly: false,
  },
  {
    key: 'projects.create',
    resource: 'projects',
    action: 'create',
    label: 'Create Projects',
    description: 'Create new projects within authorized department scope.',
    isAdminOnly: false,
  },
  {
    key: 'projects.edit',
    resource: 'projects',
    action: 'edit',
    label: 'Edit Projects',
    description: 'Modify project timelines, status, descriptions, and owners.',
    isAdminOnly: false,
  },
  {
    key: 'projects.delete',
    resource: 'projects',
    action: 'delete',
    label: 'Delete Projects',
    description: 'Permanently delete projects and associated workstreams.',
    isAdminOnly: true,
  },
  {
    key: 'projects.manage_members',
    resource: 'projects',
    action: 'manage_members',
    label: 'Manage Project Members',
    description: 'Add or remove team members from authorized projects.',
    isAdminOnly: false,
  },

  // Tasks
  {
    key: 'tasks.view',
    resource: 'tasks',
    action: 'view',
    label: 'View Tasks',
    description: 'View tasks within authorized scope.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.create',
    resource: 'tasks',
    action: 'create',
    label: 'Create Tasks',
    description: 'Create new tasks inside authorized projects.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.edit',
    resource: 'tasks',
    action: 'edit',
    label: 'Edit Tasks',
    description: 'Edit task title, description, priority, and due dates.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.delete',
    resource: 'tasks',
    action: 'delete',
    label: 'Delete Tasks',
    description: 'Delete tasks from authorized projects.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.assign',
    resource: 'tasks',
    action: 'assign',
    label: 'Assign Tasks',
    description: 'Assign or reassign tasks to team members.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.update_status',
    resource: 'tasks',
    action: 'update_status',
    label: 'Update Task Status',
    description: 'Transition task status across workflow stages.',
    isAdminOnly: false,
  },

  // Analytics
  {
    key: 'analytics.view',
    resource: 'analytics',
    action: 'view',
    label: 'View Analytics & Reports',
    description: 'Access workspace or authorized project reports and delivery metrics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.team_view',
    resource: 'analytics',
    action: 'team_view',
    label: 'View Team Performance',
    description: 'View team workload, completion rates, and deadline health.',
    isAdminOnly: false,
  },
  // Business Analytics & MIS Portal (granular role opt-in)
  {
    key: 'analytics.portal.view',
    resource: 'analytics',
    action: 'portal.view',
    label: 'Open Business Analytics & MIS Portal',
    description: 'Enter the dedicated Business Analytics & MIS Portal shell and sidebar.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.overview.view',
    resource: 'analytics',
    action: 'overview.view',
    label: 'View Analytics Overview',
    description: 'View the Business Analytics & MIS Portal overview and workspace readiness.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.revenue.view',
    resource: 'analytics',
    action: 'revenue.view',
    label: 'View Revenue Analytics',
    description: 'View invoiced, collected, and contracted revenue analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.sales.view',
    resource: 'analytics',
    action: 'sales.view',
    label: 'View Sales Analytics',
    description: 'View sales conversion, pipeline, and telecaller follow-up analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.marketing.view',
    resource: 'analytics',
    action: 'marketing.view',
    label: 'View Marketing Analytics',
    description: 'View campaign performance and acquisition attribution analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.employee.view',
    resource: 'analytics',
    action: 'employee.view',
    label: 'View Employee Performance Analytics',
    description: 'View non-confidential workforce capacity, task, and training analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.service.view',
    resource: 'analytics',
    action: 'service.view',
    label: 'View Service Delivery Analytics',
    description: 'View client service delivery progress, milestones, and turnaround analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.collections.view',
    resource: 'analytics',
    action: 'collections.view',
    label: 'View Collections Analytics',
    description: 'View installment aging, overdue receivables, and collection effectiveness.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.operations.view',
    resource: 'analytics',
    action: 'operations.view',
    label: 'View Operations Analytics',
    description: 'View cross-department project, task, and compliance operations metrics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.partner.view',
    resource: 'analytics',
    action: 'partner.view',
    label: 'View Partner Analytics',
    description: 'View partner referral volume and revenue contribution analytics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.reports.view',
    resource: 'analytics',
    action: 'reports.view',
    label: 'View MIS Reports',
    description: 'View structured MIS summary and domain reports in the Analytics portal.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.reports.export',
    resource: 'analytics',
    action: 'reports.export',
    label: 'Export MIS Reports',
    description: 'Export authorized MIS reports to downloadable formats.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.reports.manage',
    resource: 'analytics',
    action: 'reports.manage',
    label: 'Manage Custom Reports',
    description: 'Configure and save custom MIS report definitions.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.schedules.view',
    resource: 'analytics',
    action: 'schedules.view',
    label: 'View Scheduled Reports',
    description: 'View automated MIS report schedules and execution history.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.schedules.manage',
    resource: 'analytics',
    action: 'schedules.manage',
    label: 'Manage Scheduled Reports',
    description: 'Create, edit, pause, resume, and cancel scheduled report automations.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.schedules.execute',
    resource: 'analytics',
    action: 'schedules.execute',
    label: 'Execute Scheduled Reports',
    description: 'Trigger immediate manual runs and retry failed scheduled report executions.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.goals.manage',
    resource: 'analytics',
    action: 'goals.manage',
    label: 'Manage Analytics Goals & Targets',
    description: 'Define and track department, revenue, and operational targets.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.settings.manage',
    resource: 'analytics',
    action: 'settings.manage',
    label: 'Manage Analytics Portal Settings',
    description: 'Configure Business Analytics fiscal rules, data sources, and guardrails.',
    isAdminOnly: false,
  },

  // Settings
  {
    key: 'settings.view',
    resource: 'settings',
    action: 'view',
    label: 'View Settings',
    description: 'View global workspace configuration and defaults.',
    isAdminOnly: false,
  },
  {
    key: 'settings.manage',
    resource: 'settings',
    action: 'manage',
    label: 'Manage System Settings',
    description: 'Modify global workspace settings and governance policies.',
    isAdminOnly: true,
  },

  // HR Management (explicit RBAC opt-in; never auto-granted to employees or all admins)
  {
    key: 'hr.view',
    resource: 'hr',
    action: 'view',
    label: 'View HR Workspace',
    description: 'Access HR overview metrics, employee directory, departments, and teams.',
    isAdminOnly: false,
  },
  {
    key: 'hr.manage_employees',
    resource: 'hr',
    action: 'manage_employees',
    label: 'Manage HR Employees & Lifecycle',
    description: 'Update HR employee lifecycle fields, deactivate, soft-delete, restore, and reassign employees.',
    isAdminOnly: false,
  },
  {
    key: 'hr.manage_departments',
    resource: 'hr',
    action: 'manage_departments',
    label: 'Manage Departments',
    description: 'Create, edit, activate/deactivate, and safely delete departments.',
    isAdminOnly: false,
  },
  {
    key: 'hr.manage_teams',
    resource: 'hr',
    action: 'manage_teams',
    label: 'Manage Teams',
    description: 'Create, edit, assign leads, activate/deactivate, and safely delete teams.',
    isAdminOnly: false,
  },
  {
    key: 'hr.documents.view',
    resource: 'hr',
    action: 'documents.view',
    label: 'View Employee Documents',
    description: 'View and download authorized employee HR document dossiers.',
    isAdminOnly: false,
  },
  {
    key: 'hr.documents.upload',
    resource: 'hr',
    action: 'documents.upload',
    label: 'Upload Employee Documents',
    description: 'Upload or replace employee documents (for HR or permitted employee self-service).',
    isAdminOnly: false,
  },
  {
    key: 'hr.documents.verify',
    resource: 'hr',
    action: 'documents.verify',
    label: 'Verify Employee Documents',
    description: 'Approve, reject, or flag employee documents as renewal required.',
    isAdminOnly: false,
  },
  {
    key: 'hr.documents.archive',
    resource: 'hr',
    action: 'documents.archive',
    label: 'Archive Employee Documents',
    description: 'Archive or restore employee documents while preserving retention audit history.',
    isAdminOnly: false,
  },
  {
    key: 'hr.documents.manage',
    resource: 'hr',
    action: 'documents.manage',
    label: 'Manage All HR Documents',
    description: 'Full governance over employee document metadata, expiry, visibility, versions, and reminders.',
    isAdminOnly: false,
  },
  {
    key: 'hr.offboarding.view',
    resource: 'hr',
    action: 'offboarding.view',
    label: 'View Offboarding Cases',
    description: 'View offboarding dashboard metrics, exit checklists, handover inventories, and timelines.',
    isAdminOnly: false,
  },
  {
    key: 'hr.offboarding.create',
    resource: 'hr',
    action: 'offboarding.create',
    label: 'Initiate Offboarding',
    description: 'Initiate new employee exit cases and assign checklist owners.',
    isAdminOnly: false,
  },
  {
    key: 'hr.offboarding.manage',
    resource: 'hr',
    action: 'offboarding.manage',
    label: 'Manage Offboarding Handover',
    description: 'Update checklist tasks, reassign project ownership & open tasks, and manage exit templates.',
    isAdminOnly: false,
  },
  {
    key: 'hr.offboarding.approve',
    resource: 'hr',
    action: 'offboarding.approve',
    label: 'Approve Offboarding Clearances',
    description: 'Record HR, Manager, or Finance clearance approvals on offboarding cases.',
    isAdminOnly: false,
  },
  {
    key: 'hr.offboarding.complete',
    resource: 'hr',
    action: 'offboarding.complete',
    label: 'Complete Offboarding & Revoke Access',
    description: 'Finalize employee exit, revoke cross-module access, and issue authorized completion overrides.',
    isAdminOnly: false,
  },
  {
    key: 'hr.onboarding.view',
    resource: 'hr',
    action: 'onboarding.view',
    label: 'View Onboarding Dashboard & Checklists',
    description: 'View employee onboarding dashboard metrics, active onboarding records, and templates.',
    isAdminOnly: false,
  },
  {
    key: 'hr.onboarding.manage',
    resource: 'hr',
    action: 'onboarding.manage',
    label: 'Manage Onboarding Templates & Records',
    description: 'Create, edit, duplicate, archive onboarding templates and manage employee onboarding items and holds.',
    isAdminOnly: false,
  },
  {
    key: 'hr.onboarding.assign',
    resource: 'hr',
    action: 'onboarding.assign',
    label: 'Assign & Initiate Onboarding',
    description: 'Initiate employee onboarding checklists from templates and assign responsible HR, manager, or IT owners.',
    isAdminOnly: false,
  },
  {
    key: 'hr.onboarding.complete',
    resource: 'hr',
    action: 'onboarding.complete',
    label: 'Complete & Approve Onboarding',
    description: 'Sign off manager/HR approvals and finalize employee onboarding completion.',
    isAdminOnly: false,
  },
  {
    key: 'hr.training.view',
    resource: 'hr',
    action: 'training.view',
    label: 'View Training Courses & Assignments',
    description: 'View HR training catalog, employee training progress, overdue records, and certificates.',
    isAdminOnly: false,
  },
  {
    key: 'hr.training.manage',
    resource: 'hr',
    action: 'training.manage',
    label: 'Manage Training Courses & Materials',
    description: 'Create, edit, archive internal training courses, passing scores, and certificate renewal rules.',
    isAdminOnly: false,
  },
  {
    key: 'hr.training.assign',
    resource: 'hr',
    action: 'training.assign',
    label: 'Assign Employee Training',
    description: 'Assign training courses individually or across departments/teams and manage training due dates.',
    isAdminOnly: false,
  },
  {
    key: 'hr.training.complete',
    resource: 'hr',
    action: 'training.complete',
    label: 'Verify Training & Issue Certificates',
    description: 'Review submitted training assessments, record completion, and issue training certificates.',
    isAdminOnly: false,
  },
  {
    key: 'hr.attendance.view',
    resource: 'hr',
    action: 'attendance.view',
    label: 'View HRMS Attendance',
    description: 'View team and organization attendance logs, daily stats, and attendance calendars.',
    isAdminOnly: false,
  },
  {
    key: 'hr.attendance.manage',
    resource: 'hr',
    action: 'attendance.manage',
    label: 'Manage Attendance & Geofencing',
    description: 'Review attendance correction requests, mark/adjust attendance, and configure office geofence/shift policy.',
    isAdminOnly: false,
  },
  {
    key: 'hr.attendance.enroll',
    resource: 'hr',
    action: 'attendance.enroll',
    label: 'Manage Biometric Face Enrollment',
    description: 'Enroll, view biometric status, and reset employee face recognition descriptors.',
    isAdminOnly: false,
  },
  {
    key: 'hr.leaves.view',
    resource: 'hr',
    action: 'leaves.view',
    label: 'View Leave Requests & Balances',
    description: 'View employee leave requests, leave balances, and team leave calendar.',
    isAdminOnly: false,
  },
  {
    key: 'hr.leaves.approve',
    resource: 'hr',
    action: 'leaves.approve',
    label: 'Approve / Reject Leave Requests',
    description: 'Approve or reject employee leave requests and manage yearly leave quotas.',
    isAdminOnly: false,
  },
  {
    key: 'hr.holidays.manage',
    resource: 'hr',
    action: 'holidays.manage',
    label: 'Manage Holidays & Company Events',
    description: 'Create, update, and remove workspace holidays and company calendar events.',
    isAdminOnly: false,
  },
  {
    key: 'hr.announcements.manage',
    resource: 'hr',
    action: 'announcements.manage',
    label: 'Manage HR Announcements',
    description: 'Publish, target, pin, and archive company-wide and department HR announcements.',
    isAdminOnly: false,
  },
  {
    key: 'hr.reports.view',
    resource: 'hr',
    action: 'reports.view',
    label: 'View HRMS Reports',
    description: 'Access monthly attendance, leave, and holiday analytical reports.',
    isAdminOnly: false,
  },
  {
    key: 'hr.reports.export',
    resource: 'hr',
    action: 'reports.export',
    label: 'Export HRMS Reports',
    description: 'Export CSV and Excel-compatible HRMS attendance, leave, and holiday summaries.',
    isAdminOnly: false,
  },

  // Drive Management Portal (Admin oversight + explicit role delegation)
  {
    key: 'drive.portal.view',
    resource: 'drive',
    action: 'portal.view',
    label: 'View Drive Management Portal',
    description: 'Open the dedicated Drive Management Portal and view storage overview & summaries.',
    isAdminOnly: false,
  },
  {
    key: 'drive.clients.manage',
    resource: 'drive',
    action: 'clients.manage',
    label: 'Manage Drive Clients & Folders',
    description: 'Create, edit, archive clients, organize folder trees, and upload/manage client Drive documents.',
    isAdminOnly: false,
  },
  {
    key: 'drive.access.manage',
    resource: 'drive',
    action: 'access.manage',
    label: 'Manage Drive Access & Matrix',
    description: 'Assign, modify, and revoke granular folder permissions across employees and teams.',
    isAdminOnly: false,
  },
  {
    key: 'drive.requests.review',
    resource: 'drive',
    action: 'requests.review',
    label: 'Review Drive Access Requests',
    description: 'Inspect, approve, or reject employee access requests for client Drive folders.',
    isAdminOnly: false,
  },
  {
    key: 'drive.shared_drives.manage',
    resource: 'drive',
    action: 'shared_drives.manage',
    label: 'Manage Shared Drives & Google Sync',
    description: 'Inspect Google Shared Drives, sync folders, and manage external/internal Drive members.',
    isAdminOnly: false,
  },
  {
    key: 'drive.security.view',
    resource: 'drive',
    action: 'security.view',
    label: 'View Drive Activity, Security & Reports',
    description: 'Inspect Drive activity logs, security audit scans, and export compliance reports.',
    isAdminOnly: false,
  },

  // Marketing & Campaign Management Portal (Admin oversight + explicit role delegation)
  {
    key: 'marketing.portal.view',
    resource: 'marketing',
    action: 'portal.view',
    label: 'View Marketing Portal',
    description: 'Open the dedicated Marketing & Campaign Management Portal and dashboard overview.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.campaigns.view',
    resource: 'marketing',
    action: 'campaigns.view',
    label: 'View Marketing Campaigns',
    description: 'View campaigns, run dates, targeting metadata, UTM presets, and channel performance.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.campaigns.manage',
    resource: 'marketing',
    action: 'campaigns.manage',
    label: 'Manage Marketing Campaigns',
    description: 'Create, edit, pause, archive, and assign marketing campaigns and manual metrics.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.leads.view',
    resource: 'marketing',
    action: 'leads.view',
    label: 'View Marketing Leads & Attribution',
    description: 'Inspect UTM attribution touchpoints, conversion funnel metrics, and CRM-linked leads.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.leads.manage',
    resource: 'marketing',
    action: 'leads.manage',
    label: 'Manage UTM Links & Attribution',
    description: 'Build UTM tracking links, associate leads to campaigns, and sync CRM attribution updates.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.budget.view',
    resource: 'marketing',
    action: 'budget.view',
    label: 'View Marketing Budget & ROI',
    description: 'Review planned budgets, actual spend, CPL, CPA, ROAS, and campaign ROI comparisons.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.budget.manage',
    resource: 'marketing',
    action: 'budget.manage',
    label: 'Manage Marketing Budgets',
    description: 'Allocate monthly campaign budgets and record reconciled spend adjustments.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.reports.view',
    resource: 'marketing',
    action: 'reports.view',
    label: 'View Marketing Reports',
    description: 'Access campaign, Google Ads, Meta Ads, attribution, spend, and ROI reports.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.reports.export',
    resource: 'marketing',
    action: 'reports.export',
    label: 'Export Marketing Reports',
    description: 'Export CSV datasets and generate print-ready Marketing reports.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.integrations.manage',
    resource: 'marketing',
    action: 'integrations.manage',
    label: 'Manage Google & Meta Ad Integrations',
    description: 'Connect Google Ads / Meta Ads OAuth accounts, select accounts, and trigger syncs.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.settings.manage',
    resource: 'marketing',
    action: 'settings.manage',
    label: 'Manage Marketing Settings',
    description: 'Configure CRM connector policies, attribution defaults, and portal preferences.',
    isAdminOnly: false,
  },
  {
    key: 'marketing.audit.view',
    resource: 'marketing',
    action: 'audit.view',
    label: 'View Marketing Audit & Sync Logs',
    description: 'Review Marketing campaign history, sync logs, and governance audit trails.',
    isAdminOnly: false,
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map(
  (p) => p.key
);

export const DEFAULT_ADMIN_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.filter(
  (p) => p.resource !== 'hr'
).map((p) => p.key);

export const HR_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.filter(
  (p) => p.resource === 'hr'
).map((p) => p.key);

export const DRIVE_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.filter(
  (p) => p.resource === 'drive'
).map((p) => p.key);

export const MARKETING_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.filter(
  (p) => p.resource === 'marketing'
).map((p) => p.key);

export const BUSINESS_ANALYTICS_PERMISSION_KEYS: PermissionKey[] = [
  'analytics.portal.view',
  'analytics.overview.view',
  'analytics.revenue.view',
  'analytics.sales.view',
  'analytics.marketing.view',
  'analytics.employee.view',
  'analytics.service.view',
  'analytics.collections.view',
  'analytics.operations.view',
  'analytics.partner.view',
  'analytics.reports.view',
  'analytics.reports.export',
  'analytics.reports.manage',
  'analytics.schedules.view',
  'analytics.schedules.manage',
  'analytics.schedules.execute',
  'analytics.goals.manage',
  'analytics.settings.manage',
];

export const ADMIN_ONLY_PERMISSION_KEYS = new Set<PermissionKey>(
  PERMISSION_CATALOG.filter((p) => p.isAdminOnly).map((p) => p.key)
);

export interface SystemRoleSpec {
  name: SystemRoleName;
  description: string;
  isAdmin: boolean;
  permissions: PermissionKey[];
}

export const SYSTEM_ROLE_SPECS: SystemRoleSpec[] = [
  {
    name: 'ADMIN',
    description:
      'Highest authority with unrestricted access across core departments, projects, users, roles, audit logs, and system settings. HR module access requires explicit hr.* permission assignment.',
    isAdmin: true,
    permissions: DEFAULT_ADMIN_PERMISSION_KEYS,
  },
  {
    name: 'MANAGER',
    description:
      'Manages assigned departments and projects, oversees tasks and team members, and views team performance analytics.',
    isAdmin: false,
    permissions: [
      'users.view',
      'projects.view',
      'projects.create',
      'projects.edit',
      'projects.manage_members',
      'tasks.view',
      'tasks.create',
      'tasks.edit',
      'tasks.delete',
      'tasks.assign',
      'tasks.update_status',
      'analytics.view',
      'analytics.team_view',
    ],
  },
  {
    name: 'TEAM_LEAD',
    description:
      'Leads execution within assigned projects, creates and assigns tasks, updates deadlines, and tracks team progress.',
    isAdmin: false,
    permissions: [
      'users.view',
      'projects.view',
      'tasks.view',
      'tasks.create',
      'tasks.edit',
      'tasks.assign',
      'tasks.update_status',
      'analytics.team_view',
    ],
  },
  {
    name: 'EMPLOYEE',
    description:
      'Works on assigned tasks, updates own task status, adds comments and attachments, and views authorized projects.',
    isAdmin: false,
    permissions: ['projects.view', 'tasks.view', 'tasks.update_status'],
  },
  {
    name: 'VIEWER',
    description:
      'Read-only access to explicitly authorized projects, permitted tasks, and reports.',
    isAdmin: false,
    permissions: ['projects.view', 'tasks.view', 'analytics.view'],
  },
];

export const SYSTEM_ROLE_NAMES: SystemRoleName[] = SYSTEM_ROLE_SPECS.map(
  (r) => r.name
);

