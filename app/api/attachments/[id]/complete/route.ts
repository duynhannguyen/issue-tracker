import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireAttachment } from "@/lib/access";
import {
  claimVerifiedUpload,
  discardVerifiedUploads,
  enqueueStorageDeletes,
  scheduleStorageDelete,
  verifyUploadedObject,
} from "@/lib/attachments";
import { MAX_ATTACHMENTS_PER_ISSUE } from "@/lib/attachmentsConstants";
import { isDemoUser } from "@/lib/demo";
import { lockIssue } from "@/lib/issues";
import { canEditIssue } from "@/lib/permissions";
import { signal } from "@/lib/realtime";
import { isStorageEnabled } from "@/lib/storage";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (_req, { params }) => {
  const { issue, user, actor, attachment } = await requireAttachment(
    (await params).id
  );
  if (isDemoUser(user)) {
    throw new AccessError(403, "File uploads are turned off in the demo.");
  }
  if (attachment.uploaderId !== user.id) {
    throw new AccessError(403, "You can't finalize this upload");
  }
  if (attachment.scope !== "ISSUE") {
    throw new AccessError(
      400,
      "Comment attachments must be submitted with a comment"
    );
  }
  if (!canEditIssue(actor, issue)) {
    throw new AccessError(403, "You can't attach files to this issue");
  }
  if (attachment.status === "READY") {
    return NextResponse.json({
      attachment: {
        id: attachment.id,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        size: attachment.size,
      },
    });
  }
  if (!isStorageEnabled()) {
    throw new AccessError(404, "File storage is not configured.");
  }

  const upload = await verifyUploadedObject({
    id: attachment.id,
    storageKey: attachment.storageKey,
  });

  const finish = prisma.$transaction(async (tx) => {
    const lockedIssue = await lockIssue(tx, issue.id);
    if (!canEditIssue(actor, lockedIssue)) {
      throw new AccessError(403, "You can't attach files to this issue");
    }

    const readyCount = await tx.attachment.count({
      where: {
        issueId: lockedIssue.id,
        scope: "ISSUE",
        status: "READY",
      },
    });
    if (readyCount >= MAX_ATTACHMENTS_PER_ISSUE) {
      // Return a limit state instead of throwing so the transaction commits
      // both the row deletion and the storage-delete queue entry.
      const { count } = await tx.attachment.deleteMany({
        where: { id: attachment.id, status: "PENDING" },
      });
      const queued =
        count > 0
          ? await enqueueStorageDeletes(tx, [
              { storageKey: attachment.storageKey, status: "PENDING" },
            ])
          : { readyKeys: [], pendingKeys: [] };
      return { kind: "limit" as const, claimed: false, queued };
    }

    const { count } = await tx.attachment.updateMany({
      where: {
        id: attachment.id,
        scope: "ISSUE",
        commentId: null,
        status: "PENDING",
      },
      data: {
        status: "READY",
        size: upload.size,
        storageKey: upload.finalKey,
      },
    });
    if (count === 0) {
      const current = await tx.attachment.findUnique({
        where: { id: attachment.id },
        select: {
          id: true,
          filename: true,
          mimeType: true,
          size: true,
          status: true,
        },
      });
      if (!current) throw new AccessError(404, "Not found");
      return {
        kind: "ok" as const,
        claimed: false,
        queued: { readyKeys: [], pendingKeys: [] },
        attachment: {
          id: current.id,
          filename: current.filename,
          mimeType: current.mimeType,
          size: current.size,
        },
      };
    }

    return {
      kind: "ok" as const,
      claimed: true,
      queued: await claimVerifiedUpload(tx, [upload]),
      attachment: {
        id: attachment.id,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        size: upload.size,
      },
    };
  });

  const result = await finish.catch(async (error) => {
    await discardVerifiedUploads([upload]);
    throw error;
  });
  if (!result.claimed) await discardVerifiedUploads([upload]);
  scheduleStorageDelete(result.queued);
  if (result.kind === "limit") {
    throw new AccessError(
      400,
      `An issue can have at most ${MAX_ATTACHMENTS_PER_ISSUE} files`
    );
  }

  signal({ groupId: issue.groupId, issueId: issue.id });
  return NextResponse.json({ attachment: result.attachment });
});
