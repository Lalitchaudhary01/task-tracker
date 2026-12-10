import { z } from 'zod';

export const AUTH_MIN_PASSWORD_LENGTH = 6;
export const AUTH_MAX_PASSWORD_LENGTH = 500;

export const authEmailSchema = z
  .string()
  .trim()
  .email('Valid work email is required.')
  .max(200)
  .transform((v) => v.toLowerCase());

export const authRoleSchema = z.enum([
  'Admin',
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
  'HR',
  'Other',
]);

export const loginInputSchema = z.object({
  email: authEmailSchema,
  password: z
    .string()
    .min(1, 'Work email and password are required.')
    .max(AUTH_MAX_PASSWORD_LENGTH),
  role: authRoleSchema.optional(),
});

export type LoginInput = z.infer<typeof loginInputSchema>;
