import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
/* PAUSED FOR VERCEL HOBBY DEPLOYMENT — re-enable imports when restoring /api/cron/finance-reminders:
import { prisma } from '@/lib/prisma';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { runReminderSchedulerBatch } from '@/features/finance/services/reminder-scheduler.service';
*/

function isAuthorizedCronRequest(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim() || '';
  if (!secret) return false;

  const authHeader = request.headers.get('authorization')?.trim() || '';
  if (!authHeader.startsWith('Bearer ')) return false;

  const provided = authHeader.slice('Bearer '.length);
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

async function handleCronExecution(request: NextRequest) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      {
        ok: false,
        status: 'CONFIGURATION_REQUIRED',
        message: 'CRON_SECRET is not configured on the server.',
      },
      { status: 503 }
    );
  }

  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json(
      { ok: false, status: 'UNAUTHORIZED', message: 'Invalid cron authorization.' },
      { status: 401 }
    );
  }

  /* PAUSED FOR VERCEL HOBBY DEPLOYMENT — uncomment below when re-enabling finance reminder cron:
  const enabledWorkspaces = await prisma.financeReminderSettings.findMany({
    where: { isEnabled: true },
    select: { workspaceId: true },
  });

  const results = [];
  for (const ws of enabledWorkspaces) {
    const profile = await getOrInitializeFinanceProfile(ws.workspaceId);
    const batch = await runReminderSchedulerBatch({
      workspaceId: ws.workspaceId,
      actor: {
        id: null,
        name: 'Finance Cron Scheduler',
        email: 'cron@arthovista.internal',
        roleName: 'SYSTEM',
      },
      profile,
    });
    results.push({ workspaceId: ws.workspaceId, ...batch });
  }

  return NextResponse.json({
    ok: true,
    workspacesProcessed: enabledWorkspaces.length,
    results,
  });
  */

  return NextResponse.json({
    ok: true,
    paused: true,
    status: 'PAUSED',
    message:
      'Finance reminder cron execution is temporarily paused for Vercel Hobby deployment.',
  });
}

// Supports GET (Vercel Cron default) and POST (external schedulers / Cloud Scheduler)
export async function GET(request: NextRequest) {
  return handleCronExecution(request);
}

export async function POST(request: NextRequest) {
  return handleCronExecution(request);
}
