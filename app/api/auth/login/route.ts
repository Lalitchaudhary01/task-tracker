import { NextResponse, type NextRequest } from 'next/server';
import { runWithPerfTrace } from '@/lib/perf';
import { loginWithCredentialsService } from '@/features/auth/services/login.service';
import type { LoginActionInput } from '@/features/auth/types/auth.types';

/**
 * Dedicated login Route Handler so credential submission never triggers
 * Next.js Server Action Flight re-rendering of `/login` (`auth:getStatus` +
 * internal `redirect('/dashboard')` -> `workspace:loadBundle` on `POST /login`).
 */
export async function POST(request: NextRequest) {
  const traceId = request.headers.get('x-trace-id') ?? undefined;
  return runWithPerfTrace({ traceId, route: '/api/auth/login' }, async () => {
    let body: LoginActionInput;
    try {
      body = (await request.json()) as LoginActionInput;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid sign-in request payload.' },
        { status: 400 }
      );
    }

    const result = await loginWithCredentialsService(body);
    return NextResponse.json(result, {
      status: result.ok ? 200 : 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  });
}
