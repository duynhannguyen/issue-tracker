import { NextResponse } from "next/server";
import { patchIssueSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireIssue } from "@/lib/access";
import {
  enqueueStorageDeletes,
  scheduleStorageDelete,
} from "@/lib/attachments";
import { readIssue } from "@/lib/issueRead";
import { lockIssue, updateIssue } from "@/lib/issues";
import { canDeleteIssue } from "@/lib/permissions";
import { sendPush } from "@/lib/push";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const GET = apiRoute<Context>(
  async (_req, { params }) => {
    const { issue } = await requireIssue((await params).id);
    const found = await readIssue(issue.id);
    if (!found) throw new AccessError(404, "Not found");
    return NextResponse.json({ issue: found });
  },
  { allowToken: true }
);

export const PATCH = apiRoute<Context>(async (req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  const changes = patchIssueSchema.parse(await req.json());
  const updated = await updateIssue({ issueId: issue.id, actor, changes });
  if (updated.changes.length > 0 || updated.labelsChanged) {
    signal({
      groupId: issue.groupId,
      issueId: issue.id,
      notify: updated.recipients,
    });
    const pushEvents = updated.changes
      .filter((change) => change.field === "STATUS" || change.field === "ASSIGNEE")
      .map((change) => ({ changeId: change.id }));
    if (pushEvents.length > 0) {
      sendPush({
        issueId: issue.id,
        recipientIds: updated.recipients,
        events: pushEvents,
      });
    }
  }
  return NextResponse.json({ issue: updated.issue });
}, { allowToken: true });

export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  if (!canDeleteIssue(actor, issue)) {
    throw new AccessError(403, "You can't delete this issue");
  }
  const queued = await prisma.$transaction(async (tx) => {
    const locked = await lockIssue(tx, issue.id);
    if (!canDeleteIssue(actor, locked)) {
      throw new AccessError(403, "You can't delete this issue");
    }
    const attachments = await tx.attachment.findMany({
      where: { issueId: locked.id },
      select: { storageKey: true, status: true },
    });
    const { count } = await tx.issue.deleteMany({ where: { id: locked.id } });
    if (count === 0) return null;
    return enqueueStorageDeletes(tx, attachments);
  });
  if (!queued) throw new AccessError(404, "Not found");
  scheduleStorageDelete(queued);
  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({});
});
