import { NextRequest, NextResponse } from 'next/server';
import { AuthError } from '@/lib/rbac';
import { addTaskAttachmentAction } from '@/features/tasks/actions/tasks.actions';
import { formatAttachmentSize } from '@/features/tasks/lib/attachments';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: taskId } = await context.params;
    const contentType = request.headers.get('content-type') ?? '';

    let payload: {
      taskId: string;
      name: string;
      size: string;
      type: string;
      mimeType?: string;
      dataBase64?: string;
    };

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const entry = formData.get('file');
      if (!(entry instanceof File) || entry.size <= 0) {
        return NextResponse.json(
          { error: 'Please select a non-empty file to upload.' },
          { status: 400 }
        );
      }
      const arrayBuf = await entry.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const ext = entry.name.split('.').pop()?.toUpperCase() || 'FILE';
      payload = {
        taskId,
        name: entry.name,
        size: formatAttachmentSize(entry.size),
        type: ext,
        mimeType: entry.type || undefined,
        dataBase64: buffer.toString('base64'),
      };
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        name?: string;
        size?: string;
        type?: string;
        mimeType?: string;
        dataBase64?: string;
      };
      payload = {
        taskId,
        name: body.name ?? '',
        size: body.size ?? '1 KB',
        type: body.type ?? 'FILE',
        mimeType: body.mimeType,
        dataBase64: body.dataBase64,
      };
    }

    const result = await addTaskAttachmentAction(payload);
    if (!result.ok) {
      const status = result.error.toLowerCase().includes('forbidden')
        ? 403
        : result.error.toLowerCase().includes('not found')
          ? 404
          : 400;
      return NextResponse.json({ error: result.error }, { status });
    }

    return NextResponse.json({ ok: true, data: result.data }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Unable to upload task attachment.' },
      { status: 500 }
    );
  }
}
