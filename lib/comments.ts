import type { Comment } from "@prisma/client";
import prisma from "@/prisma/client";
import { lockIssue } from "./issues";

export function createComment({
  issueId,
  authorId,
  body,
}: {
  issueId: number;
  authorId: string;
  body: string;
}): Promise<{ comment: Comment; recipients: string[] }> {
  return prisma.$transaction(async (tx) => {
    // Answers 404 when the issue was deleted a moment ago.
    await lockIssue(tx, issueId);
    const comment = await tx.comment.create({
      data: { issueId, authorId, body },
    });
    return { comment, recipients: [] };
  });
}
