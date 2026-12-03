import { z } from 'zod';

export const roleIdSchema = z
  .string()
  .trim()
  .min(1, 'Role ID is required.')
  .max(80);

export const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters.').max(80),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
  cloneFromRoleId: z.string().trim().max(80).optional(),
});

export const updateRolePermissionsSchema = z.object({
  roleId: roleIdSchema,
  permissions: z.array(z.string().trim().min(1).max(120)).max(200),
  description: z.string().trim().max(300).optional(),
});
