import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import { apiRoute, requireIssue } from "@/lib/access";
import { createComment } from "@/lib/comments";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { issue, user } = await requireIssue((await params).id);
  const { body } = commentSchema.parse(await req.json());
  const { comment } = await createComment({
    issueId: issue.id,
    authorId: user.id,
    body,
  });
  return NextResponse.json({ comment }, { status: 201 });
});
