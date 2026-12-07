import { NextRequest, NextResponse } from 'next/server';
import { measurePerf } from '@/lib/perf';
import { processRazorpayWebhookRequest } from '@/features/finance/services/razorpay-webhook.service';

export async function POST(request: NextRequest) {
  return measurePerf(
    'api:webhook:razorpay',
    async () => {
      try {
        const rawBody = await request.text();
        const signature = request.headers.get('x-razorpay-signature');
        const headerEventId = request.headers.get('x-razorpay-event-id');

        const result = await processRazorpayWebhookRequest({
          rawBody,
          signature,
          headerEventId,
        });

        return NextResponse.json(
          {
            ok: result.ok,
            status: result.status,
            ...(result.eventId ? { eventId: result.eventId } : {}),
            ...(result.duplicate ? { duplicate: true } : {}),
            message: result.message,
          },
          { status: result.httpStatus }
        );
      } catch {
        return NextResponse.json(
          {
            ok: false,
            status: 'WEBHOOK_ERROR',
            message: 'Unable to handle webhook request.',
          },
          { status: 500 }
        );
      }
    },
    'api',
    { route: '/api/webhooks/razorpay' }
  );
}
