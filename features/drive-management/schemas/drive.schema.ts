import { z } from 'zod';

export const driveOverviewQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
});

export const driveEntityIdSchema = z
  .string()
  .trim()
  .min(1, 'Valid identifier is required.')
  .max(128, 'Identifier exceeds maximum length.');

export const restoreDocumentVersionSchema = z.object({
  documentId: driveEntityIdSchema,
  versionId: driveEntityIdSchema,
});

export const driveSectionPathSchema = z.enum([
  '/admin/drive-management',
  '/admin/drive-management/clients',
  '/admin/drive-management/folders',
  '/admin/drive-management/access',
  '/admin/drive-management/permissions',
  '/admin/drive-management/team',
  '/admin/drive-management/shared-drives',
  '/admin/drive-management/requests',
  '/admin/drive-management/activity',
  '/admin/drive-management/security',
]);
