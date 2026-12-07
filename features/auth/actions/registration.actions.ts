'use server';

import type { ActionResult, LoginRole } from '@/types';
import type { RegisterActionData } from '../types/auth.types';
import {
  registerDepartmentUserService,
  registerFirstAdminService,
} from '../services/registration.service';

export async function registerFirstAdminAction(input: {
  name: string;
  email: string;
  password: string;
  roleTitle?: string;
  location?: string;
}): Promise<ActionResult<RegisterActionData>> {
  return registerFirstAdminService(input);
}

export async function registerDepartmentUserAction(input: {
  name: string;
  email: string;
  password: string;
  loginRole: LoginRole;
  roleTitle?: string;
}): Promise<ActionResult<RegisterActionData>> {
  return registerDepartmentUserService(input);
}
