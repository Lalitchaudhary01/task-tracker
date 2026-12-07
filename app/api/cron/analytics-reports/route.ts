import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
/* PAUSED FOR VERCEL HOBBY DEPLOYMENT — re-enable import when restoring scheduled report cron:
import { runDueScheduledReportsCron } from '@/features/business-analytics/services';
*/

function verifyCronSecret(request: Request): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'CRON_SECRET is not configured on the server.',
    };
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  return { ok: true, status: 200 };
}

async function handleCron(request: Request) {
  const auth = verifyCronSecret(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  /* PAUSED FOR VERCEL HOBBY DEPLOYMENT — uncomment below when re-enabling scheduled report cron:
  try {
    const result = await runDueScheduledReportsCron({
      batchLimit: 20,
    });
    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      ...result,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Scheduled report cron batch failed.' },
      { status: 500 }
    );
  }
  */

  return NextResponse.json({
    ok: true,
    paused: true,
    status: 'PAUSED',
    executedAt: new Date().toISOString(),
    message:
      'Scheduled analytics report cron execution is temporarily paused for Vercel Hobby deployment.',
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
