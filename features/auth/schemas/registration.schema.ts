import { z } from 'zod';
import {
  AUTH_MAX_PASSWORD_LENGTH,
  AUTH_MIN_PASSWORD_LENGTH,
  authEmailSchema,
} from './login.schema';

export const authPasswordSchema = z
  .string()
  .min(
    AUTH_MIN_PASSWORD_LENGTH,
    `Password must be at least ${AUTH_MIN_PASSWORD_LENGTH} characters.`
  )
  .max(AUTH_MAX_PASSWORD_LENGTH);

export const authNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required.')
  .max(120);

export const departmentSelfSignupRoleSchema = z.enum([
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
  'HR',
  'Other',
]);

export const registerAdminInputSchema = z.object({
  name: authNameSchema,
  email: authEmailSchema,
  password: authPasswordSchema,
  roleTitle: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
});

export const registerDepartmentUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters).')
    .max(120),
  email: authEmailSchema,
  password: authPasswordSchema,
  loginRole: departmentSelfSignupRoleSchema,
  roleTitle: z.string().trim().max(120).optional(),
});

export type RegisterAdminInput = z.infer<typeof registerAdminInputSchema>;
export type RegisterDepartmentUserInput = z.infer<
  typeof registerDepartmentUserSchema
>;
