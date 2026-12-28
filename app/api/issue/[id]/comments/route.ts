import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import {
  AccessError,
  apiRoute,
  getTokenAuth,
  requireIssue,
} from "@/lib/access";
import { createComment } from "@/lib/comments";
import { isDemoUser } from "@/lib/demo";
import { sendPush } from "@/lib/push";
import { signal } from "@/lib/realtime";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { issue, user } = await requireIssue((await params).id);
  const { body, parentId, attachmentIds } = commentSchema.parse(
    await req.json()
  );
  if (getTokenAuth() && attachmentIds) {
    throw new AccessError(403, "API tokens can't attach files");
  }
  if (attachmentIds && attachmentIds.length > 0 && isDemoUser(user)) {
    throw new AccessError(403, "File uploads are turned off in the demo.");
  }
  const { comment, recipients } = await createComment({
    issueId: issue.id,
    authorId: user.id,
    body,
    parentId,
    attachmentIds,
  });
  signal({ groupId: issue.groupId, issueId: issue.id, notify: recipients });
  sendPush({
    issueId: issue.id,
    recipientIds: recipients,
    events: [{ commentId: comment.id }],
  });
  return NextResponse.json({ comment }, { status: 201 });
}, { allowToken: true });
