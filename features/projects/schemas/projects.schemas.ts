import { z } from 'zod';

export const projectIdSchema = z
  .string()
  .trim()
  .min(1, 'Project ID is required.')
  .max(80);

export const projectDepartmentSchema = z.enum([
  'Admin',
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
]);

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required.').max(160),
  code: z.string().trim().max(32),
  description: z.string().max(4000),
  ownerId: z.string().trim().max(80),
  memberIds: z.array(z.string().trim().min(1).max(80)).max(200),
  startDate: z.string().trim().max(32),
  deadline: z.string().trim().max(32),
  status: z.enum(['Active', 'On Hold', 'Completed']),
  department: projectDepartmentSchema.optional(),
  departmentId: z.string().trim().max(80).optional(),
});

export const updateProjectSchema = createProjectSchema.partial();

export const addProjectMemberSchema = z.object({
  projectId: projectIdSchema,
  userId: z.string().trim().min(1, 'User ID is required.').max(80),
  projectRole: z.string().trim().min(1).max(40).default('MEMBER'),
});

export const removeProjectMemberSchema = z.object({
  projectId: projectIdSchema,
  userId: z.string().trim().min(1, 'User ID is required.').max(80),
});
