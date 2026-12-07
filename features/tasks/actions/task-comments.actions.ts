'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult, Task } from '@/types';
import {
  addTaskCommentReplySchema,
  addTaskCommentSchema,
} from '../schemas';
import {
  addTaskCommentReplyService,
  addTaskCommentService,
} from '../services/task-comments.service';

export async function addTaskCommentAction(input: {
  taskId: string;
  content: string;
  kind?: 'comment' | 'admin_note';
  targetUserId?: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return {
        ok: false,
        error: 'Forbidden: Viewer accounts are read-only and cannot add comments.',
      };
    }

    const parsedComment = addTaskCommentSchema.safeParse(input);
    if (!parsedComment.success) {
      return {
        ok: false,
        error:
          parsedComment.error.issues[0]?.message ??
          'Comment content cannot be empty.',
      };
    }

    return await addTaskCommentService(user, parsedComment.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to post task comment.'),
    };
  }
}

export async function addTaskCommentReplyAction(input: {
  taskId: string;
  commentId: string;
  content: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return {
        ok: false,
        error: 'Forbidden: Viewer accounts are read-only and cannot reply.',
      };
    }

    const parsedReply = addTaskCommentReplySchema.safeParse(input);
    if (!parsedReply.success) {
      return {
        ok: false,
        error: parsedReply.error.issues[0]?.message ?? 'Reply cannot be empty.',
      };
    }

    return await addTaskCommentReplyService(user, parsedReply.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to post reply.'),
    };
  }
}
