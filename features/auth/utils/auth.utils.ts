import type { LoginRole } from '@/types';

const ALLOWED_REDIRECT_PATTERN =
  /^\/(dashboard|admin|finance|hr|marketing|analytics)(\/|$|\?)/;

/**
 * Validates post-login redirect targets to guarantee relative paths strictly inside
 * protected application portals and reject protocol-relative or backslash bypasses.
 */
export function sanitizePostLoginRedirect(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '/dashboard';
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('\r') ||
    trimmed.includes('\n')
  ) {
    return '/dashboard';
  }
  if (!ALLOWED_REDIRECT_PATTERN.test(trimmed)) {
    return '/dashboard';
  }
  return trimmed;
}

export interface LoginRoleSpec {
  role: LoginRole;
  label: string;
  hint: string;
  titlePlaceholder: string;
}

export const LOGIN_ROLE_CATALOG: readonly LoginRoleSpec[] = [
  {
    role: 'Admin',
    label: 'Admin',
    hint: 'Full governance, projects, tasks & team controls',
    titlePlaceholder: 'Workspace Administrator',
  },
  {
    role: 'IT',
    label: 'IT',
    hint: 'Engineering deliverables, boards & assigned tasks',
    titlePlaceholder: 'e.g., Software Engineer',
  },
  {
    role: 'Marketing',
    label: 'Marketing',
    hint: 'Campaign workflows, deadlines & deliverables',
    titlePlaceholder: 'e.g., Growth Marketer',
  },
  {
    role: 'Operation',
    label: 'Operation',
    hint: 'Daily operations, delivery coordination & workflows',
    titlePlaceholder: 'e.g., Operations Coordinator',
  },
  {
    role: 'Backend',
    label: 'Backend',
    hint: 'APIs, database services, DevOps & system tasks',
    titlePlaceholder: 'e.g., Backend Engineer',
  },
  {
    role: 'Finance',
    label: 'Finance',
    hint: 'Budgets, billing, invoicing & financial reports',
    titlePlaceholder: 'e.g., Finance Analyst',
  },
  {
    role: 'HR',
    label: 'HR',
    hint: 'People operations, onboarding, documents & team records',
    titlePlaceholder: 'e.g., HR Specialist',
  },
  {
    role: 'Other',
    label: 'Other',
    hint: 'Cross-functional team members & general workspace tasks',
    titlePlaceholder: 'e.g., Workspace Specialist',
  },
] as const;
