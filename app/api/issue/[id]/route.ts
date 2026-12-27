import { NextResponse } from "next/server";
import { patchIssueSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireIssue } from "@/lib/access";
import { updateIssue } from "@/lib/issues";
import { canDeleteIssue } from "@/lib/permissions";
import { sendPush } from "@/lib/push";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const PATCH = apiRoute<Context>(async (req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  const changes = patchIssueSchema.parse(await req.json());
  const updated = await updateIssue({ issueId: issue.id, actor, changes });
  if (updated.changes.length > 0) {
    signal({
      groupId: issue.groupId,
      issueId: issue.id,
      notify: updated.recipients,
    });
    const pushEvents = updated.changes
      .filter((change) => change.field === "STATUS" || change.field === "ASSIGNEE")
      .map((change) => ({ changeId: change.id }));
    sendPush({
      issueId: issue.id,
      recipientIds: updated.recipients,
      events: pushEvents,
    });
  }
  return NextResponse.json({ issue: updated.issue });
});

export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  if (!canDeleteIssue(actor, issue)) {
    throw new AccessError(403, "You can't delete this issue");
  }
  // `deleteMany` doesn't fail when someone else deleted it a moment ago.
  const { count } = await prisma.issue.deleteMany({ where: { id: issue.id } });
  if (count === 0) throw new AccessError(404, "Not found");
  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({});
});
