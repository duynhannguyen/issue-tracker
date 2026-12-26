import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import { apiRoute, requireIssue } from "@/lib/access";
import { createComment } from "@/lib/comments";
import { signal } from "@/lib/realtime";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { issue, user } = await requireIssue((await params).id);
  const { body, parentId } = commentSchema.parse(await req.json());
  const { comment, recipients } = await createComment({
    issueId: issue.id,
    authorId: user.id,
    body,
    parentId,
  });
  signal({ groupId: issue.groupId, issueId: issue.id, notify: recipients });
  return NextResponse.json({ comment }, { status: 201 });
});
