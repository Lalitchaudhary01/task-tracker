export interface DriveNavRoute {
  key: string;
  label: string;
  href: string;
  phase: number;
  summary: string;
  implementedInPhase1?: boolean;
}

export const DRIVE_MANAGEMENT_ROUTES: DriveNavRoute[] = [
  {
    key: 'overview',
    label: 'Drive Overview',
    href: '/admin/drive-management',
    phase: 1,
    implementedInPhase1: true,
    summary: 'Real-time workspace client storage, access coverage, security warnings, and activity overview.',
  },
  {
    key: 'clients',
    label: 'Clients',
    href: '/admin/drive-management/clients',
    phase: 2,
    summary: 'Create, edit, archive clients and provision standardized or custom service folder trees.',
  },
  {
    key: 'folders',
    label: 'Folders & Documents',
    href: '/admin/drive-management/folders',
    phase: 2,
    summary: 'Browse hierarchical folders, upload/move documents, preview supported files, and inspect metadata.',
  },
  {
    key: 'access',
    label: 'Access Management',
    href: '/admin/drive-management/access',
    phase: 3,
    summary: 'Assign granular employee permissions (View, Upload, Edit, Download, Delete, Share) with expiry and overrides.',
  },
  {
    key: 'permissions',
    label: 'Permission Matrix',
    href: '/admin/drive-management/permissions',
    phase: 4,
    summary: 'Cross-table employee vs. client/folder effective permissions with sensitive-folder highlights and exports.',
  },
  {
    key: 'team',
    label: 'Team Access',
    href: '/admin/drive-management/team',
    phase: 4,
    summary: 'Employee-wise folder assignments, expiration visibility, manager attribution, and rapid revocation.',
  },
  {
    key: 'shared-drives',
    label: 'Shared Drives',
    href: '/admin/drive-management/shared-drives',
    phase: 5,
    summary: 'Manage connected company Google Shared Drives, owners, internal/external members, and sync status.',
  },
  {
    key: 'requests',
    label: 'Access Requests',
    href: '/admin/drive-management/requests',
    phase: 6,
    summary: 'Approve, reject, and review employee client-folder access requests with internal audit notes.',
  },
  {
    key: 'activity',
    label: 'Activity Logs',
    href: '/admin/drive-management/activity',
    phase: 7,
    summary: 'Immutable server-generated audit trail for folder, document, sharing, and permission events.',
  },
  {
    key: 'security',
    label: 'Security & Audit',
    href: '/admin/drive-management/security',
    phase: 8,
    summary: 'Automated risk scans for broad sharing, orphaned folders, missing owners, and guided remediation.',
  },
];

export const DRIVE_PERMISSION_CAPABILITIES = [
  { key: 'VIEW', label: 'View', description: 'View files and folders' },
  { key: 'UPLOAD', label: 'Upload', description: 'Upload new documents' },
  { key: 'EDIT', label: 'Edit', description: 'Modify permitted documents' },
  { key: 'DOWNLOAD', label: 'Download', description: 'Download documents' },
  { key: 'DELETE', label: 'Delete', description: 'Delete documents' },
  { key: 'SHARE', label: 'Share', description: 'Share with other authorised users' },
] as const;
