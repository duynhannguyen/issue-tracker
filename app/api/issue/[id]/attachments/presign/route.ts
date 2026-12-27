import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { presignAttachmentSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireIssue } from "@/lib/access";
import {
  ATTACHMENT_PENDING_TTL_MS,
  matchFilenameToType,
  MAX_ATTACHMENTS_PER_ISSUE,
  MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER,
  sanitizeFilename,
} from "@/lib/attachmentsConstants";
import { isDemoUser } from "@/lib/demo";
import { lockIssue } from "@/lib/issues";
import { canEditIssue } from "@/lib/permissions";
import { createUploadUrl, isStorageEnabled } from "@/lib/storage";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { issue, group, user, actor } = await requireIssue((await params).id);
  if (isDemoUser(user)) {
    throw new AccessError(403, "File uploads are turned off in the demo.");
  }
  if (!isStorageEnabled()) {
    throw new AccessError(404, "File storage is not configured.");
  }

  const { filename, mimeType, size, scope } = presignAttachmentSchema.parse(
    await req.json()
  );
  if (scope === "issue" && !canEditIssue(actor, issue)) {
    throw new AccessError(403, "You can't attach files to this issue");
  }

  const safeName = matchFilenameToType(sanitizeFilename(filename), mimeType);
  const storageKey = `groups/${group.id}/issues/${issue.id}/${randomUUID()}`;
  const dbScope = scope === "issue" ? ("ISSUE" as const) : ("COMMENT" as const);
  const freshCutoff = new Date(Date.now() - ATTACHMENT_PENDING_TTL_MS);

  const attachment = await prisma.$transaction(async (tx) => {
    const lockedIssue = await lockIssue(tx, issue.id);

    if (dbScope === "ISSUE") {
      if (!canEditIssue(actor, lockedIssue)) {
        throw new AccessError(403, "You can't attach files to this issue");
      }
      const issueCount = await tx.attachment.count({
        where: {
          issueId: lockedIssue.id,
          scope: "ISSUE",
          OR: [
            { status: "READY" },
            { status: "PENDING", createdAt: { gte: freshCutoff } },
          ],
        },
      });
      if (issueCount >= MAX_ATTACHMENTS_PER_ISSUE) {
        throw new AccessError(
          400,
          `An issue can have at most ${MAX_ATTACHMENTS_PER_ISSUE} files`
        );
      }
    } else {
      // This cap spans issues, so the issue lock isn't enough. Lock order: Issue
      // before users, the same as a comment insert, whose foreign key check locks
      // the author. `NO KEY` doesn't block those checks.
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR NO KEY UPDATE`;
      const pendingCommentCount = await tx.attachment.count({
        where: {
          uploaderId: user.id,
          scope: "COMMENT",
          status: "PENDING",
          createdAt: { gte: freshCutoff },
        },
      });
      if (pendingCommentCount >= MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER) {
        throw new AccessError(
          400,
          "Too many pending file uploads. Please submit or remove existing files first."
        );
      }
    }

    return tx.attachment.create({
      data: {
        issueId: lockedIssue.id,
        uploaderId: user.id,
        scope: dbScope,
        storageKey,
        filename: safeName,
        mimeType,
        size,
        status: "PENDING",
      },
      select: { id: true, filename: true, mimeType: true, size: true },
    });
  });

  const uploadUrl = await createUploadUrl({ key: storageKey, mimeType, size });
  return NextResponse.json({ attachment, uploadUrl }, { status: 201 });
});
