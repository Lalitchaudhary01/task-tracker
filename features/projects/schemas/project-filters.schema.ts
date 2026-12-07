import { z } from 'zod';
import { projectStatusSchema } from './projects.schemas';

export const projectSearchSchema = z.object({
  query: z.string().trim().max(120).optional(),
  status: z.union([projectStatusSchema, z.literal('all')]).optional(),
  departmentId: z.string().trim().max(80).optional(),
  page: z.number().int().min(1).max(500).default(1),
  pageSize: z.number().int().min(1).max(100).default(24),
  sortBy: z
    .enum(['createdAt', 'deadline', 'name', 'status'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
