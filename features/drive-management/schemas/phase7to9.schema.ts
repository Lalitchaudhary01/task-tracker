import { z } from 'zod';

export const securityPolicySchema = z.object({
  allowExternalSharing: z.boolean(),
  maxPermissionDurationDays: z.number().int().min(1).max(3650).nullable(),
  requireExpiryForSensitive: z.boolean(),
  restrictDeleteCapability: z.boolean(),
  restrictShareCapability: z.boolean(),
  alertUnusualAccess: z.boolean(),
  repeatedDeniedThreshold: z.number().int().min(2).max(100),
});

export const securityFindingUpdateSchema = z
  .object({
    findingId: z.string().min(1).max(128),
    action: z.enum(['RESOLVE', 'DISMISS', 'REOPEN', 'UPDATE_NOTES']),
    assignedToId: z.string().max(128).nullable().optional(),
    investigationNotes: z.string().trim().max(2000).optional(),
    dismissReason: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => {
      if (data.action === 'DISMISS') {
        return Boolean(data.dismissReason && data.dismissReason.trim().length >= 5);
      }
      return true;
    },
    {
      message: 'A mandatory dismiss reason (at least 5 characters) is required when dismissing a finding.',
    }
  );

export const documentExplorerQuerySchema = z.object({
  clientId: z.string().max(128).optional().default('ALL'),
  folderId: z.string().max(128).optional().default('ALL'),
  search: z.string().trim().max(140).optional().default(''),
  fileType: z.enum(['all', 'pdf', 'word', 'excel', 'image']).optional().default('all'),
  uploaderId: z.string().max(128).optional().default('ALL'),
  dateFrom: z.string().max(40).optional().default(''),
  dateTo: z.string().max(40).optional().default(''),
  includeArchived: z.boolean().optional().default(false),
  sortBy: z.enum(['updatedAt', 'name', 'sizeBytes']).optional().default('updatedAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().int().min(1).max(500).optional().default(1),
  pageSize: z.number().int().min(6).max(100).optional().default(24),
});

export const copyDocumentSchema = z.object({
  documentId: z.string().min(1).max(128),
  targetFolderId: z.string().min(1).max(128),
  newName: z.string().trim().min(1).max(180).optional(),
});

export const bulkDocumentActionSchema = z.object({
  operation: z.enum(['MOVE', 'ARCHIVE', 'RESTORE', 'DELETE', 'UPDATE_METADATA']),
  documentIds: z.array(z.string().min(1).max(128)).min(1).max(100),
  targetFolderId: z.string().max(128).optional(),
  description: z.string().trim().max(500).optional(),
});

export const reportFilterSchema = z.object({
  reportKind: z.enum([
    'EMPLOYEE_ACCESS',
    'CLIENT_FOLDER_ACCESS',
    'DOCUMENT_ACTIVITY',
    'PERMISSION_CHANGES',
    'ACCESS_REQUESTS',
    'GOOGLE_SYNC',
    'SECURITY_FINDINGS',
    'STORAGE_USAGE',
  ]),
  dateFrom: z.string().max(40).optional().default(''),
  dateTo: z.string().max(40).optional().default(''),
  clientId: z.string().max(128).optional().default('ALL'),
  employeeId: z.string().max(128).optional().default('ALL'),
  departmentId: z.string().max(128).optional().default('ALL'),
  folderId: z.string().max(128).optional().default('ALL'),
  fileType: z.enum(['ALL', 'pdf', 'word', 'excel', 'image']).optional().default('ALL'),
  activityCategory: z
    .enum(['ALL', 'FILE_OPERATIONS', 'PERMISSIONS', 'ACCESS_REQUESTS', 'GOOGLE_SYNC', 'SECURITY'])
    .optional()
    .default('ALL'),
  permissionType: z
    .enum(['ALL', 'VIEW', 'UPLOAD', 'EDIT', 'DOWNLOAD', 'DELETE', 'SHARE'])
    .optional()
    .default('ALL'),
  syncStatus: z
    .enum(['ALL', 'SYNCED', 'PENDING', 'CONFLICT', 'FAILED', 'REMOTE_DELETED', 'LOCAL_ONLY'])
    .optional()
    .default('ALL'),
});
