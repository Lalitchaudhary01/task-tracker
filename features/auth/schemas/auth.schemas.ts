import { z } from 'zod';

export const authEmailSchema = z
  .string()
  .trim()
  .email('Valid work email is required.')
  .max(200)
  .transform((v) => v.toLowerCase());

export const authPasswordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters.')
  .max(500);

export const authNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required.')
  .max(120);

export const authRoleSchema = z.enum([
  'Admin',
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
]);

export const departmentSelfSignupRoleSchema = z.enum([
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
]);

export const loginInputSchema = z.object({
  email: authEmailSchema,
  password: z.string().min(1, 'Work email and password are required.').max(500),
  role: authRoleSchema.optional(),
});

export const registerAdminInputSchema = z.object({
  name: authNameSchema,
  email: authEmailSchema,
  password: authPasswordSchema,
  roleTitle: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
});

export const registerDepartmentUserSchema = z.object({
  name: authNameSchema,
  email: authEmailSchema,
  password: authPasswordSchema,
  loginRole: departmentSelfSignupRoleSchema,
  roleTitle: z.string().trim().max(120).optional(),
});
