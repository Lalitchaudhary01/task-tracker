import { z } from 'zod';

export const teamUserIdSchema = z
  .string()
  .trim()
  .min(1, 'User ID is required.')
  .max(80);

export const createTeamMemberSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120),
  email: z.string().trim().email('Valid email is required.').max(200),
  password: z.string().min(6).max(500).optional(),
  roleTitle: z.string().trim().min(1, 'Role title is required.').max(120),
  systemRole: z.string().trim().max(80).optional(),
  roleId: z.string().trim().max(80).optional(),
  department: z
    .enum(['Admin', 'IT', 'Marketing', 'Operation', 'Backend', 'Finance'])
    .optional(),
  departmentId: z.string().trim().max(80).optional(),
  loginRole: z
    .enum(['Admin', 'IT', 'Marketing', 'Operation', 'Backend', 'Finance'])
    .optional(),
  availability: z
    .enum(['Available', 'In Focus', 'In Meeting', 'On Leave'])
    .optional(),
  location: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  teamId: z.string().trim().max(80).nullable().optional(),
  managerId: z.string().trim().max(80).nullable().optional(),
  teamLeadId: z.string().trim().max(80).nullable().optional(),
});

export const updateTeamMemberSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email('Valid email is required.').max(200).optional(),
  password: z
    .string()
    .max(500)
    .refine((v) => v.length === 0 || v.length >= 6, {
      message: 'Password must be at least 6 characters.',
    })
    .optional(),
  roleTitle: z.string().trim().min(1).max(120).optional(),
  systemRole: z.string().trim().max(80).optional(),
  roleId: z.string().trim().max(80).optional(),
  department: z
    .enum(['Admin', 'IT', 'Marketing', 'Operation', 'Backend', 'Finance'])
    .optional(),
  departmentId: z.string().trim().max(80).optional(),
  loginRole: z
    .enum(['Admin', 'IT', 'Marketing', 'Operation', 'Backend', 'Finance'])
    .optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  availability: z
    .enum(['Available', 'In Focus', 'In Meeting', 'On Leave'])
    .optional(),
  location: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  initials: z.string().trim().max(8).optional(),
  teamId: z.string().trim().max(80).nullable().optional(),
  managerId: z.string().trim().max(80).nullable().optional(),
  teamLeadId: z.string().trim().max(80).nullable().optional(),
});
