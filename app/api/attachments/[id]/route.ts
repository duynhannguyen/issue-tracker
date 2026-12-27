import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireAttachment } from "@/lib/access";
import {
  enqueueStorageDeletes,
  scheduleStorageDelete,
} from "@/lib/attachments";
import { lockIssue } from "@/lib/issues";
import { canDeleteAttachment } from "@/lib/permissions";
import { signal } from "@/lib/realtime";
import { createDownloadUrl, isStorageEnabled } from "@/lib/storage";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const GET = apiRoute<Context>(async (_req, { params }) => {
  const { attachment } = await requireAttachment((await params).id);
  if (attachment.status !== "READY") {
    throw new AccessError(404, "Not found");
  }
  if (!isStorageEnabled()) {
    throw new AccessError(404, "File storage is not configured.");
  }
  const downloadUrl = await createDownloadUrl({
    key: attachment.storageKey,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
  });
  const response = NextResponse.redirect(downloadUrl, 302);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
});

export const DELETE = apiRoute<Context>(async (req, { params }) => {
  const { issue, attachment, actor } = await requireAttachment(
    (await params).id
  );
  if (!canDeleteAttachment(actor, attachment, issue)) {
    throw new AccessError(403, "You can't delete this file");
  }
  const pendingOnly = req.nextUrl.searchParams.get("pending") === "1";

  const queued = await prisma.$transaction(async (tx) => {
    const lockedIssue = await lockIssue(tx, issue.id);
    const current = await tx.attachment.findUnique({
      where: { id: attachment.id },
      select: {
        id: true,
        uploaderId: true,
        scope: true,
        storageKey: true,
        status: true,
      },
    });
    if (!current) return pendingOnly ? { readyKeys: [], pendingKeys: [] } : null;
    if (!canDeleteAttachment(actor, current, lockedIssue)) {
      throw new AccessError(403, "You can't delete this file");
    }
    if (pendingOnly && current.status !== "PENDING") {
      return { readyKeys: [], pendingKeys: [] };
    }
    const { count } = await tx.attachment.deleteMany({
      where: {
        id: current.id,
        ...(pendingOnly ? { status: "PENDING" } : {}),
      },
    });
    if (count === 0) {
      return pendingOnly ? { readyKeys: [], pendingKeys: [] } : null;
    }
    return enqueueStorageDeletes(tx, [current]);
  });

  if (!queued) throw new AccessError(404, "Not found");
  scheduleStorageDelete(queued);
  if (queued.readyKeys.length > 0) {
    signal({ groupId: issue.groupId, issueId: issue.id });
  }
  return NextResponse.json({});
});
