import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireComment } from "@/lib/access";
import { syncCommentMentionsOnEdit } from "@/lib/comments";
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
  const { count } = await prisma.comment.deleteMany({
    where: { id: comment.id },
  });
  if (count === 0) throw new AccessError(404, "Not found");
  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({});
});
