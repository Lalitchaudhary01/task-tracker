import type { LoginRole, TeamMember, WorkspaceBundle } from '@/types';

export interface AuthSessionStatus {
  authenticated: boolean;
  user: TeamMember | null;
  hasAnyUsers: boolean;
  dbReady: boolean;
  dbError?: string;
}

export interface LoginActionInput {
  email: string;
  password: string;
  role?: LoginRole;
}

export interface LoginActionData {
  user: TeamMember;
  workspace?: WorkspaceBundle;
}

export interface RegisterAdminActionInput {
  name: string;
  email: string;
  password: string;
  roleTitle?: string;
  location?: string;
}

export interface RegisterDepartmentActionInput {
  name: string;
  email: string;
  password: string;
  loginRole: LoginRole;
  roleTitle?: string;
}

export interface RegisterActionData {
  user: TeamMember;
}
