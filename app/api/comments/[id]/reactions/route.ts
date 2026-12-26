import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { reactionSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireComment } from "@/lib/access";
import { canReactToComment } from "@/lib/permissions";
import { MAX_REACTIONS_PER_COMMENT } from "@/lib/reactions";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { issue, comment, actor } = await requireComment((await params).id);
  if (!canReactToComment(actor)) {
    throw new AccessError(403, "You can't react to this comment");
  }
  const { emoji } = reactionSchema.parse(await req.json());

  const { count } = await prisma.commentReaction.deleteMany({
    where: { commentId: comment.id, userId: actor.userId, emoji },
  });
  if (count > 0) {
    signal({ groupId: issue.groupId, issueId: issue.id });
    return NextResponse.json({ reacted: false });
  }

  const existing = await prisma.commentReaction.findMany({
    where: { commentId: comment.id },
    distinct: ["emoji"],
    select: { emoji: true },
  });
  const hasEmoji = existing.some((row) => row.emoji === emoji);
  if (!hasEmoji && existing.length >= MAX_REACTIONS_PER_COMMENT) {
    throw new AccessError(400, "Too many reactions on this comment");
  }

  try {
    await prisma.commentReaction.create({
      data: { commentId: comment.id, userId: actor.userId, emoji },
    });
    signal({ groupId: issue.groupId, issueId: issue.id });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json({ reacted: true });
      }
      if (error.code === "P2003") {
        throw new AccessError(404, "Not found");
      }
    }
    throw error;
  }

  return NextResponse.json({ reacted: true });
});
