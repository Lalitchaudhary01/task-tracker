import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { AuthError, canAccessTask, requireAuth } from '@/lib/rbac';
import {
  buildContentDispositionHeader,
  inferAttachmentMimeType,
  isPreviewableAttachmentMime,
} from '@/features/tasks/lib/attachments';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; attachmentId: string }> }
) {
  return measurePerf(
    'api:taskAttachmentDownload',
    async () => {
      try {
        const user = await requireAuth();
        const { id: taskId, attachmentId } = await context.params;
        const mode =
          request.nextUrl.searchParams.get('mode') === 'preview'
            ? 'preview'
            : 'download';

        const attachment = await prisma.taskAttachment.findFirst({
          where: {
            id: attachmentId,
            taskId,
          },
          select: {
            id: true,
            taskId: true,
            name: true,
            mimeType: true,
            hasFile: true,
            fileData: true,
            task: {
              select: {
                id: true,
                code: true,
                projectId: true,
                assigneeId: true,
                assignedById: true,
                taskSource: true,
                project: {
                  select: {
                    id: true,
                    ownerId: true,
                    departmentId: true,
                    department: { select: { workspaceId: true } },
                    members: { select: { userId: true } },
                  },
                },
              },
            },
          },
        });

        if (
          !attachment ||
          !attachment.task ||
          attachment.task.project.department.workspaceId !== user.workspaceId
        ) {
          return NextResponse.json(
            { error: 'Task attachment not found.' },
            { status: 404 }
          );
        }

        const allowed = canAccessTask(
          user,
          {
            id: attachment.task.id,
            projectId: attachment.task.projectId,
            assigneeId: attachment.task.assigneeId,
            assignedById: attachment.task.assignedById,
            taskSource: attachment.task.taskSource,
          },
          {
            id: attachment.task.project.id,
            ownerId: attachment.task.project.ownerId,
            departmentId: attachment.task.project.departmentId,
            memberIds: attachment.task.project.members.map((m) => m.userId),
          }
        );

        if (!allowed) {
          return NextResponse.json(
            { error: 'Forbidden: you do not have access to this task attachment.' },
            { status: 403 }
          );
        }

        if (!attachment.hasFile || !attachment.fileData) {
          return NextResponse.json(
            {
              error:
                'File content is not stored for this older attachment. Re-upload the document to enable preview and download.',
            },
            { status: 404 }
          );
        }

        const resolvedMime = inferAttachmentMimeType(
          attachment.name,
          attachment.mimeType
        );
        const canInlinePreview =
          mode === 'preview' &&
          isPreviewableAttachmentMime(resolvedMime, attachment.name);
        const disposition = canInlinePreview ? 'inline' : 'attachment';

        await runAfterResponseSafely('api:taskAttachmentDownload:audit', () =>
          recordAuditLog({
            actor: user,
            action:
              mode === 'preview'
                ? 'TASK_ATTACHMENT_VIEWED'
                : 'TASK_ATTACHMENT_DOWNLOADED',
            targetType: 'TASK',
            targetId: attachment.task.id,
            targetLabel: `${attachment.task.code} · ${attachment.name}`,
            metadata: {
              attachmentId: attachment.id,
              mode,
            },
          })
        );

        const headers: Record<string, string> = {
          'Content-Type': resolvedMime,
          'Content-Disposition': buildContentDispositionHeader(
            disposition,
            attachment.name
          ),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store, max-age=0',
        };

        return new NextResponse(new Uint8Array(attachment.fileData), {
          status: 200,
          headers,
        });
      } catch (err) {
        if (err instanceof AuthError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        return NextResponse.json(
          { error: 'Unable to retrieve task attachment.' },
          { status: 500 }
        );
      }
    },
    'api',
    { route: '/api/tasks/[id]/attachments/[attachmentId]' }
  );
}
