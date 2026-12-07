'use server';

import type { AuthSessionStatus as AuthSessionStatusDTO } from '../types/auth.types';
import { getAuthStatusService } from '../services/auth-session.service';

export type AuthSessionStatus = AuthSessionStatusDTO;

export async function getAuthStatusAction(): Promise<AuthSessionStatus> {
  return getAuthStatusService();
}
