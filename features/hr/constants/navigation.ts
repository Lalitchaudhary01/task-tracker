import type { EmploymentType } from '@/types';
import type {
  EmployeeDocumentCategoryKey,
  HrPermissionKey,
  OffboardingExitTypeKey,
  OnboardingOwnerTypeKey,
  OnboardingPhaseKey,
} from '../types';

export const DEFAULT_HR_WORKSPACE_ID = 'default';

export interface HrRouteItem {
  key: string;
  label: string;
  href: string;
  requiredPermission?: HrPermissionKey;
  anyOfPermissions?: HrPermissionKey[];
  description: string;
}

export const HR_ROUTES: HrRouteItem[] = [
  {
    key: 'overview',
    label: 'HR Overview',
    href: '/hr',
    requiredPermission: 'hr.view',
    description: 'Headcount analytics, department distribution, and workforce summary.',
  },
  {
    key: 'employees',
    label: 'Employees',
    href: '/hr/employees',
    requiredPermission: 'hr.view',
    description: 'Searchable, paginated employee directory, lifecycle metadata, and status controls.',
  },
  {
    key: 'documents',
    label: 'Documents',
    href: '/hr/documents',
    requiredPermission: 'hr.view',
    anyOfPermissions: [
      'hr.documents.view',
      'hr.documents.upload',
      'hr.documents.verify',
      'hr.documents.archive',
      'hr.documents.manage',
    ],
    description: 'Private HR employee document vault, verification, expiry tracking, and versioning.',
  },
  {
    key: 'onboarding',
    label: 'Onboarding',
    href: '/hr/onboarding',
    requiredPermission: 'hr.view',
    anyOfPermissions: [
      'hr.onboarding.view',
      'hr.onboarding.manage',
      'hr.onboarding.assign',
      'hr.onboarding.complete',
    ],
    description: 'New-hire onboarding templates, phased checklists, document readiness, and sign-offs.',
  },
  {
    key: 'training',
    label: 'Training',
    href: '/hr/training',
    requiredPermission: 'hr.view',
    anyOfPermissions: [
      'hr.training.view',
      'hr.training.manage',
      'hr.training.assign',
      'hr.training.complete',
    ],
    description: 'Internal enablement courses, team assignments, assessments, and certificates.',
  },
  {
    key: 'offboarding',
    label: 'Offboarding',
    href: '/hr/offboarding',
    requiredPermission: 'hr.view',
    anyOfPermissions: [
      'hr.offboarding.view',
      'hr.offboarding.create',
      'hr.offboarding.manage',
      'hr.offboarding.approve',
      'hr.offboarding.complete',
    ],
    description: 'Structured employee exits, checklists, handover reassignment, approvals, and access revocation.',
  },
  {
    key: 'departments',
    label: 'Departments',
    href: '/hr/departments',
    requiredPermission: 'hr.view',
    description: 'Department structure, department heads, headcount, and safe reassignment.',
  },
  {
    key: 'teams',
    label: 'Teams',
    href: '/hr/teams',
    requiredPermission: 'hr.view',
    description: 'Functional teams, team lead governance, and member rosters.',
  },
  {
    key: 'attendance',
    label: 'Attendance',
    href: '/hr/attendance',
    requiredPermission: 'hr.view',
    anyOfPermissions: ['hr.attendance.view', 'hr.attendance.manage', 'hr.attendance.enroll'],
    description: 'Daily attendance monitoring, biometric verification, geofencing, and correction reviews.',
  },
  {
    key: 'face-registration',
    label: 'Face Registration',
    href: '/hr/face-registration',
    requiredPermission: 'hr.view',
    anyOfPermissions: ['hr.attendance.enroll', 'hr.attendance.manage'],
    description: 'Admin/HR roster showing completed and pending employee face registrations across all roles.',
  },
  {
    key: 'leaves',
    label: 'Leave Management',
    href: '/hr/leaves',
    requiredPermission: 'hr.view',
    anyOfPermissions: ['hr.leaves.view', 'hr.leaves.approve'],
    description: 'Employee leave requests, balances, approvals, and team leave calendar.',
  },
  {
    key: 'holidays',
    label: 'Holidays',
    href: '/hr/holidays',
    requiredPermission: 'hr.view',
    description: 'Company & public holiday calendar and schedule management.',
  },
  {
    key: 'events',
    label: 'Events',
    href: '/hr/events',
    requiredPermission: 'hr.view',
    description: 'Company workshops, town halls, celebrations, and workplace events.',
  },
  {
    key: 'announcements',
    label: 'Announcements',
    href: '/hr/announcements',
    requiredPermission: 'hr.view',
    description: 'Targeted HR announcements, pinned notices, and acknowledgement tracking.',
  },
  {
    key: 'reports',
    label: 'HRMS Reports',
    href: '/hr/reports',
    requiredPermission: 'hr.view',
    anyOfPermissions: ['hr.reports.view', 'hr.reports.export'],
    description: 'Monthly attendance matrices, leave utilization, short-attendance flags, and CSV/Excel exports.',
  },
  {
    key: 'settings',
    label: 'HR Settings',
    href: '/hr/settings',
    requiredPermission: 'hr.view',
    description: 'Employee code conventions, lifecycle policies, and HR RBAC overview.',
  },
];

export const EMPLOYMENT_TYPE_OPTIONS: Array<{
  value: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
  label: string;
}> = [
  { value: 'FULL_TIME', label: 'Full-Time' },
  { value: 'PART_TIME', label: 'Part-Time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERN', label: 'Intern' },
];

export const ONBOARDING_STATUS_OPTIONS: Array<{
  value: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD';
  label: string;
}> = [
  { value: 'NOT_STARTED', label: 'Not Started' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'ON_HOLD', label: 'On Hold' },
];

export const ONBOARDING_PHASE_OPTIONS: Array<{
  value: OnboardingPhaseKey;
  label: string;
}> = [
  { value: 'BEFORE_JOINING', label: 'Before Joining' },
  { value: 'FIRST_DAY', label: 'First Day' },
  { value: 'FIRST_WEEK', label: 'First Week' },
  { value: 'FIRST_MONTH', label: 'First Month' },
];

export const TRAINING_CATEGORY_OPTIONS: string[] = [
  'Company & Culture',
  'Security & Privacy',
  'Engineering & Tooling',
  'Product & Operations',
  'Marketing & Brand',
  'Finance & Compliance',
  'Leadership & Management',
];

export interface DefaultOnboardingItemSeed {
  phase: OnboardingPhaseKey;
  title: string;
  description: string;
  ownerType: OnboardingOwnerTypeKey;
  dueDaysOffset: number;
  isMandatory: boolean;
  requiresDocument: boolean;
  documentCategory?: EmployeeDocumentCategoryKey;
}

export const DEFAULT_ONBOARDING_CHECKLIST_ITEMS: DefaultOnboardingItemSeed[] = [
  // Before Joining (7)
  {
    phase: 'BEFORE_JOINING',
    title: 'Offer letter issued',
    description: 'Prepare and issue formal Offer Letter into Employee Documents.',
    ownerType: 'HR',
    dueDaysOffset: -7,
    isMandatory: true,
    requiresDocument: true,
    documentCategory: 'OFFER_LETTER',
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'Offer letter acceptance',
    description: 'Employee reviews and confirms signed Offer Letter acceptance.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: -5,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'Required identity documents',
    description: 'Upload Government Identity Proof and PAN Card to your Employee Document Vault.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: -3,
    isMandatory: true,
    requiresDocument: true,
    documentCategory: 'IDENTITY_PROOF',
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'Educational certificates',
    description: 'Upload highest degree/educational qualification certificates for verification.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: -2,
    isMandatory: true,
    requiresDocument: true,
    documentCategory: 'EDUCATIONAL_CERTIFICATES',
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'Bank details',
    description: 'Submit payroll bank account details / cancelled cheque in Employee Documents.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: -2,
    isMandatory: true,
    requiresDocument: true,
    documentCategory: 'BANK_DETAILS',
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'NDA / employment agreement',
    description: 'Upload signed NDA and Employment Agreement.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: -1,
    isMandatory: true,
    requiresDocument: true,
    documentCategory: 'NDA_EMPLOYMENT_AGREEMENT',
  },
  {
    phase: 'BEFORE_JOINING',
    title: 'Joining date confirmation',
    description: 'Confirm Day 1 arrival schedule, reporting contact, and workstation readiness.',
    ownerType: 'HR',
    dueDaysOffset: -1,
    isMandatory: true,
    requiresDocument: false,
  },
  // First Day (6)
  {
    phase: 'FIRST_DAY',
    title: 'Employee profile verification',
    description: 'Verify employee directory code, contact number, location, and emergency details.',
    ownerType: 'HR',
    dueDaysOffset: 0,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_DAY',
    title: 'Department and team assignment',
    description: 'Confirm active department and functional team assignment.',
    ownerType: 'HR',
    dueDaysOffset: 0,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_DAY',
    title: 'Manager assignment',
    description: 'Assign reporting manager and team lead in HR profile.',
    ownerType: 'HR',
    dueDaysOffset: 0,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_DAY',
    title: 'Account and workspace access',
    description: 'Provision email, workspace credentials, Password Manager, and required Drive access.',
    ownerType: 'IT',
    dueDaysOffset: 0,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_DAY',
    title: 'Company policies acknowledgement',
    description: 'Read and digitally acknowledge ArthoVista company policies and code of conduct.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: 1,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_DAY',
    title: 'Introduction to team',
    description: 'Host welcome kickoff and introduce the employee to team members and peers.',
    ownerType: 'MANAGER',
    dueDaysOffset: 1,
    isMandatory: true,
    requiresDocument: false,
  },
  // First Week (5)
  {
    phase: 'FIRST_WEEK',
    title: 'Project introduction',
    description: 'Walk through active projects, architecture overview, and delivery milestones.',
    ownerType: 'MANAGER',
    dueDaysOffset: 3,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_WEEK',
    title: 'Tools and workflow training',
    description: 'Complete internal tools, communication channels, and security workflow walkthrough.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: 4,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_WEEK',
    title: 'Task management training',
    description: 'Learn ArthoVista Task Tracker workflows, boards, status updates, and handoffs.',
    ownerType: 'EMPLOYEE',
    dueDaysOffset: 5,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_WEEK',
    title: 'Department-specific training',
    description: 'Complete role and department-specific enablement sessions.',
    ownerType: 'MANAGER',
    dueDaysOffset: 6,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_WEEK',
    title: 'Initial manager review',
    description: 'First week 1:1 check-in with reporting manager to resolve blockers.',
    ownerType: 'MANAGER',
    dueDaysOffset: 7,
    isMandatory: true,
    requiresDocument: false,
  },
  // First Month (4)
  {
    phase: 'FIRST_MONTH',
    title: 'Training completion review',
    description: 'Verify all assigned mandatory onboarding training courses are completed.',
    ownerType: 'HR',
    dueDaysOffset: 21,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_MONTH',
    title: 'Probation goals',
    description: 'Set and agree on 30/60/90-day deliverables and probation objectives.',
    ownerType: 'MANAGER',
    dueDaysOffset: 24,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_MONTH',
    title: 'Performance expectations',
    description: 'Review role expectations, quality standards, and feedback cadence.',
    ownerType: 'MANAGER',
    dueDaysOffset: 26,
    isMandatory: true,
    requiresDocument: false,
  },
  {
    phase: 'FIRST_MONTH',
    title: 'Manager feedback & onboarding approval',
    description: 'Record 30-day manager feedback and authorize final onboarding completion sign-off.',
    ownerType: 'HR',
    dueDaysOffset: 30,
    isMandatory: true,
    requiresDocument: false,
  },
];

export interface DefaultOnboardingTemplatePreset {
  name: string;
  description: string;
  departmentNameHint?: string;
  employmentType?: EmploymentType | null;
  isDefault: boolean;
  extraItems?: DefaultOnboardingItemSeed[];
}

export const DEFAULT_ONBOARDING_TEMPLATE_PRESETS: DefaultOnboardingTemplatePreset[] = [
  {
    name: 'General Employee Onboarding',
    description: 'Comprehensive 30-day company-wide onboarding checklist from pre-joining through probation goal sign-off.',
    isDefault: true,
  },
  {
    name: 'Developer Onboarding',
    description: 'Engineering & IT new-hire track covering repositories, local environment, security practices, and sprint workflows.',
    departmentNameHint: 'IT',
    isDefault: false,
    extraItems: [
      {
        phase: 'FIRST_WEEK',
        title: 'Engineering codebase, CI/CD & security setup',
        description: 'Configure Git access, staging credentials via Password Manager, and review engineering PR standards.',
        ownerType: 'IT',
        dueDaysOffset: 3,
        isMandatory: true,
        requiresDocument: false,
      },
    ],
  },
  {
    name: 'Marketing Employee Onboarding',
    description: 'Marketing team track including brand guidelines, campaign calendar, and client asset Drive structure.',
    departmentNameHint: 'Marketing',
    isDefault: false,
    extraItems: [
      {
        phase: 'FIRST_WEEK',
        title: 'Brand kit, analytics & campaign calendar walkthrough',
        description: 'Review ArthoVista brand playbook, CRM/analytics tools, and shared Drive brand folders.',
        ownerType: 'MANAGER',
        dueDaysOffset: 4,
        isMandatory: true,
        requiresDocument: false,
      },
    ],
  },
  {
    name: 'Finance Employee Onboarding',
    description: 'Finance compliance track covering reconciliation workflows, confidentiality obligations, and audit controls.',
    departmentNameHint: 'Finance',
    isDefault: false,
    extraItems: [
      {
        phase: 'FIRST_WEEK',
        title: 'Finance compliance, approval matrix & audit controls briefing',
        description: 'Complete Finance RBAC separation-of-duties and confidentiality walkthrough.',
        ownerType: 'MANAGER',
        dueDaysOffset: 4,
        isMandatory: true,
        requiresDocument: false,
      },
    ],
  },
  {
    name: 'Intern Onboarding',
    description: 'Structured mentorship, task readiness, and fortnightly review plan tailored for interns.',
    employmentType: 'INTERN',
    isDefault: false,
    extraItems: [
      {
        phase: 'FIRST_DAY',
        title: 'Assign dedicated mentor & learning schedule',
        description: 'Pair intern with a senior mentor and confirm weekly learning check-ins.',
        ownerType: 'MANAGER',
        dueDaysOffset: 1,
        isMandatory: true,
        requiresDocument: false,
      },
    ],
  },
];

export const EMPLOYEE_DOCUMENT_CATEGORIES: Array<{
  value: EmployeeDocumentCategoryKey;
  label: string;
  defaultRequired: boolean;
}> = [
  { value: 'OFFER_LETTER', label: 'Offer Letter', defaultRequired: true },
  { value: 'APPOINTMENT_LETTER', label: 'Appointment Letter', defaultRequired: false },
  { value: 'IDENTITY_PROOF', label: 'Identity Proof', defaultRequired: true },
  { value: 'ADDRESS_PROOF', label: 'Address Proof', defaultRequired: false },
  { value: 'PAN_CARD', label: 'PAN Card', defaultRequired: true },
  { value: 'AADHAAR_CARD', label: 'Aadhaar Card', defaultRequired: false },
  { value: 'BANK_DETAILS', label: 'Bank Details', defaultRequired: false },
  { value: 'EDUCATIONAL_CERTIFICATES', label: 'Educational Certificates', defaultRequired: false },
  { value: 'EXPERIENCE_LETTER', label: 'Experience Letter', defaultRequired: false },
  { value: 'NDA_EMPLOYMENT_AGREEMENT', label: 'NDA / Employment Agreement', defaultRequired: true },
  { value: 'SALARY_SLIPS', label: 'Salary Slips', defaultRequired: false },
  { value: 'APPRAISAL_LETTERS', label: 'Appraisal Letters', defaultRequired: false },
  { value: 'RESIGNATION_LETTER', label: 'Resignation Letter', defaultRequired: false },
  { value: 'RELIEVING_LETTER', label: 'Relieving Letter', defaultRequired: false },
  { value: 'OTHER', label: 'Other', defaultRequired: false },
];

export const DEFAULT_REQUIRED_DOC_CATEGORIES: EmployeeDocumentCategoryKey[] = [
  'IDENTITY_PROOF',
  'PAN_CARD',
  'OFFER_LETTER',
  'NDA_EMPLOYMENT_AGREEMENT',
];

export const OFFBOARDING_EXIT_TYPES: Array<{
  value: OffboardingExitTypeKey;
  label: string;
}> = [
  { value: 'RESIGNATION', label: 'Resignation' },
  { value: 'TERMINATION', label: 'Termination' },
  { value: 'CONTRACT_END', label: 'Contract End' },
  { value: 'OTHER', label: 'Other Exit' },
];

export const EXIT_DOCUMENT_CATEGORIES: EmployeeDocumentCategoryKey[] = [
  'RESIGNATION_LETTER',
  'RELIEVING_LETTER',
  'EXPERIENCE_LETTER',
  'NDA_EMPLOYMENT_AGREEMENT',
  'OTHER',
];

export const DEFAULT_OFFBOARDING_CHECKLIST_ITEMS: Array<{
  title: string;
  description: string;
  defaultRoleHint: 'HR' | 'MANAGER' | 'FINANCE' | 'IT';
  dueDaysOffset: number;
  isRequired: boolean;
}> = [
  {
    title: 'Resignation / termination acknowledgement',
    description: 'Confirm formal exit notice and record acknowledgement document.',
    defaultRoleHint: 'HR',
    dueDaysOffset: -7,
    isRequired: true,
  },
  {
    title: 'Knowledge transfer',
    description: 'Document key workflows, runbooks, credentials procedures, and domain notes.',
    defaultRoleHint: 'MANAGER',
    dueDaysOffset: -3,
    isRequired: true,
  },
  {
    title: 'Project handover',
    description: 'Transfer owned projects to designated successor owners.',
    defaultRoleHint: 'MANAGER',
    dueDaysOffset: -2,
    isRequired: true,
  },
  {
    title: 'Open task reassignment',
    description: 'Reassign open assigned tasks while preserving completed task history.',
    defaultRoleHint: 'MANAGER',
    dueDaysOffset: -2,
    isRequired: true,
  },
  {
    title: 'Company asset return',
    description: 'Collect laptop, ID badge, keys, hardware tokens, and asset receipt.',
    defaultRoleHint: 'IT',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Company account access review',
    description: 'Verify email, SSO, VPN, and workspace session termination schedule.',
    defaultRoleHint: 'IT',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Finance clearance',
    description: 'Review expenses, advances, payroll items, and Finance module access.',
    defaultRoleHint: 'FINANCE',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Drive document review',
    description: 'Audit client Drive permissions and confirm clean access revocation plan.',
    defaultRoleHint: 'IT',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Password Manager access review',
    description: 'Verify shared vault access removal and credential rotation review.',
    defaultRoleHint: 'IT',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Final settlement confirmation',
    description: 'Prepare and archive Full & Final settlement statement.',
    defaultRoleHint: 'FINANCE',
    dueDaysOffset: 0,
    isRequired: true,
  },
  {
    title: 'Exit interview',
    description: 'Conduct optional exit interview and record feedback.',
    defaultRoleHint: 'HR',
    dueDaysOffset: -1,
    isRequired: false,
  },
  {
    title: 'Relieving letter issuance',
    description: 'Issue signed Relieving Letter / Experience Certificate into Employee Documents.',
    defaultRoleHint: 'HR',
    dueDaysOffset: 0,
    isRequired: true,
  },
];


