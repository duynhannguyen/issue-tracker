import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireComment } from "@/lib/access";
import {
  enqueueStorageDeletes,
  scheduleStorageDelete,
} from "@/lib/attachments";
import { syncCommentMentionsOnEdit } from "@/lib/comments";
import { lockIssue } from "@/lib/issues";
import { canDeleteComment, canEditComment } from "@/lib/permissions";
import { sendPush } from "@/lib/push";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const PATCH = apiRoute<Context>(async (req, { params }) => {
  const { issue, comment, actor } = await requireComment((await params).id);
  if (!canEditComment(actor, comment)) {
    throw new AccessError(403, "You can't edit this comment");
  }
  const { body } = commentSchema.parse(await req.json());
  // Saving the same text is not an edit.
  if (body === comment.body) return NextResponse.json({ comment });

  const { comment: updated, recipients } = await syncCommentMentionsOnEdit({
    issueId: issue.id,
    commentId: comment.id,
    actorId: actor.userId,
    body,
  });
  signal({ groupId: issue.groupId, issueId: issue.id, notify: recipients });
  sendPush({
    issueId: issue.id,
    recipientIds: recipients,
    events: [{ commentId: updated.id }],
  });
  return NextResponse.json({ comment: updated });
});

export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { issue, comment, actor } = await requireComment((await params).id);
  if (!canDeleteComment(actor, comment)) {
    throw new AccessError(403, "You can't delete this comment");
  }
  const queued = await prisma.$transaction(async (tx) => {
    await lockIssue(tx, issue.id);
    const attachments = await tx.attachment.findMany({
      where: {
        OR: [{ commentId: comment.id }, { comment: { parentId: comment.id } }],
      },
      select: { storageKey: true, status: true },
    });
    const { count } = await tx.comment.deleteMany({
      where: { id: comment.id },
    });
    if (count === 0) return null;
    return enqueueStorageDeletes(tx, attachments);
  });
  if (!queued) throw new AccessError(404, "Not found");
  scheduleStorageDelete(queued);
  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({});
});
