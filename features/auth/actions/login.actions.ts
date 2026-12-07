'use server';

import type { ActionResult, LoginRole } from '@/types';
import type { LoginActionData } from '../types/auth.types';
import { loginWithCredentialsService } from '../services/login.service';

export async function loginAction(input: {
  email: string;
  password: string;
  role?: LoginRole;
}): Promise<ActionResult<LoginActionData>> {
  return loginWithCredentialsService(input);
}
