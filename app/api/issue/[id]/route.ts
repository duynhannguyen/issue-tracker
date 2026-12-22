import { NextResponse } from "next/server";
import { patchIssueSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireIssue } from "@/lib/access";
import { canAssignIssue, canDeleteIssue, canEditIssue } from "@/lib/permissions";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const PATCH = apiRoute<Context>(async (req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  const { assignedToUserId, ...content } = patchIssueSchema.parse(
    await req.json()
  );

  if (Object.keys(content).length > 0 && !canEditIssue(actor, issue)) {
    throw new AccessError(403, "You can't edit this issue");
  }
  if (assignedToUserId !== undefined) {
    if (!canAssignIssue(actor, issue)) {
      throw new AccessError(403, "You can't assign this issue");
    }
    if (assignedToUserId && !(await isMember(issue.groupId, assignedToUserId))) {
      throw new AccessError(400, "Assignee must be a group member");
    }
  }

  const updated = await prisma.issue.update({
    where: { id: issue.id },
    data: { ...content, assignedToUserId },
  });
  return NextResponse.json({ issue: updated });
});

export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  if (!canDeleteIssue(actor, issue)) {
    throw new AccessError(403, "You can't delete this issue");
  }
  await prisma.issue.delete({ where: { id: issue.id } });
  return NextResponse.json({});
});

async function isMember(groupId: number, userId: string): Promise<boolean> {
  const count = await prisma.groupMember.count({ where: { groupId, userId } });
  return count > 0;
}
