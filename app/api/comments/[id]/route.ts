import { NextResponse } from "next/server";
import { commentSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireComment } from "@/lib/access";
import { canDeleteComment, canEditComment } from "@/lib/permissions";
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

  const data = { body, editedAt: new Date() };
  // `updateMany` doesn't fail when someone else deleted it a moment ago.
  const { count } = await prisma.comment.updateMany({
    where: { id: comment.id },
    data,
  });
  if (count === 0) throw new AccessError(404, "Not found");
  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({ comment: { ...comment, ...data } });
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
