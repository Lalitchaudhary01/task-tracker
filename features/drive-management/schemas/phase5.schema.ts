import { z } from 'zod';

const GOOGLE_ID_REGEX = /^[A-Za-z0-9_-]{4,128}$/;

export const googleDriveIdSchema = z
  .string()
  .trim()
  .regex(GOOGLE_ID_REGEX, 'Invalid Google Drive resource ID.');

export const sharedDriveQuerySchema = z.object({
  driveId: googleDriveIdSchema,
  parentId: googleDriveIdSchema.optional(),
  search: z.string().trim().max(120).optional().default(''),
  mimeCategory: z.enum(['ALL', 'FOLDER', 'DOCUMENT', 'IMAGE', 'SPREADSHEET']).optional().default('ALL'),
});

export const mapApplicationFolderSchema = z.object({
  folderId: z.string().min(1).max(128),
  googleDriveId: googleDriveIdSchema.nullable().optional().default(null),
  googleFolderId: googleDriveIdSchema.optional(),
  createRemoteIfMissing: z.boolean().optional().default(false),
  remoteParentId: googleDriveIdSchema.optional(),
});

export const mapApplicationClientSchema = z.object({
  clientId: z.string().min(1).max(128),
  googleSharedDriveId: googleDriveIdSchema.nullable().optional().default(null),
  googleRootFolderId: googleDriveIdSchema.optional(),
  createRemoteFolder: z.boolean().optional().default(false),
});

export const mapApplicationDocumentSchema = z.object({
  documentId: z.string().min(1).max(128),
  googleFileId: googleDriveIdSchema,
  googleDriveId: googleDriveIdSchema.nullable().optional().default(null),
});

export const syncScopeSchema = z.object({
  sharedDriveId: z.string().min(1).max(128).optional(),
  clientId: z.string().min(1).max(128).optional(),
  folderId: z.string().min(1).max(128).optional(),
  mode: z.enum(['FULL', 'INCREMENTAL']).optional().default('INCREMENTAL'),
});

export const resolveSyncConflictSchema = z.object({
  resourceType: z.enum(['FOLDER', 'DOCUMENT']),
  resourceId: z.string().min(1).max(128),
  resolution: z.enum(['KEEP_LOCAL', 'ACCEPT_REMOTE', 'RE_LINK_REMOTE', 'MARK_LOCAL_ONLY']),
  newGoogleId: googleDriveIdSchema.optional(),
});

export const sharedDriveMemberAddSchema = z.object({
  targetId: googleDriveIdSchema,
  emailAddress: z.string().trim().email().max(180),
  role: z.enum(['reader', 'commenter', 'writer', 'fileOrganizer']),
  allowExternal: z.boolean().optional().default(false),
});

export const sharedDriveMemberUpdateSchema = z.object({
  targetId: googleDriveIdSchema,
  permissionId: z.string().trim().min(1).max(128),
  role: z.enum(['reader', 'commenter', 'writer', 'fileOrganizer']),
});

export const sharedDriveMemberRemoveSchema = z.object({
  targetId: googleDriveIdSchema,
  permissionId: z.string().trim().min(1).max(128),
  confirmInheritedRemoval: z.boolean().optional().default(false),
});

export const resolveSecurityFindingSchema = z.object({
  findingId: z.string().min(1).max(128),
  action: z.enum(['RESOLVE', 'DISMISS', 'REOPEN']),
});
