'use server';

import type { ActionResult } from '@/types';
import { logoutUserService } from '../services/auth-session.service';

export async function logoutAction(): Promise<ActionResult> {
  return logoutUserService();
}
