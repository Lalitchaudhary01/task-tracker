import { NextRequest, NextResponse } from 'next/server';
import { measurePerf } from '@/lib/perf';
import { processWhatsAppWebhookRequest } from '@/features/finance/services/whatsapp.service';

export async function GET(request: NextRequest) {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || '';
  if (!verifyToken) {
    return NextResponse.json(
      { ok: false, message: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.' },
      { status: 503 }
    );
  }

  const mode = request.nextUrl.searchParams.get('hub.mode');
  const token = request.nextUrl.searchParams.get('hub.verify_token');
  const challenge = request.nextUrl.searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === verifyToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json(
    { ok: false, message: 'Webhook verification token mismatch.' },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  return measurePerf(
    'api:webhook:whatsapp',
    async () => {
      try {
        const rawBody = await request.text();
        const signatureHeader = request.headers.get('x-hub-signature-256');
        const result = await processWhatsAppWebhookRequest({
          rawBody,
          signatureHeader,
        });
        return NextResponse.json(
          {
            ok: result.ok,
            updatedCount: result.updatedCount,
            duplicateCount: result.duplicateCount,
            message: result.message,
          },
          { status: result.httpStatus }
        );
      } catch {
        return NextResponse.json(
          { ok: false, message: 'Unable to process WhatsApp webhook payload.' },
          { status: 500 }
        );
      }
    },
    'api',
    { route: '/api/webhooks/whatsapp' }
  );
}
