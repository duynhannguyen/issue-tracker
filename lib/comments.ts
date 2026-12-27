import type { Comment } from "@prisma/client";
import prisma from "@/prisma/client";
import { AccessError } from "./access";
import { MAX_REPLIES_PER_THREAD } from "./activityConstants";
import {
  claimVerifiedUpload,
  discardVerifiedUploads,
  type QueuedStorageDelete,
  scheduleStorageDelete,
  type VerifiedUpload,
  verifyUploadedObject,
} from "./attachments";
import { lockIssue, type Tx } from "./issues";
import { extractMentionUserIds } from "./mentions";
import { notifyInvolved } from "./notifications";
import { isStorageEnabled } from "./storage";

async function findMentionedMembers(
  tx: Tx,
  groupId: number,
  body: string
): Promise<string[]> {
  const candidateIds = extractMentionUserIds(body);
  if (candidateIds.length === 0) return [];
  const members = await tx.groupMember.findMany({
    where: { groupId, userId: { in: candidateIds } },
    select: { userId: true },
  });
  return members.map((member) => member.userId);
}

/** Checks that a reply is allowed, and returns the people in its thread. */
async function checkParent(
  tx: Tx,
  issueId: number,
  parentId: number | undefined
): Promise<string[]> {
  if (parentId === undefined) return [];
  const parent = await tx.comment.findUnique({ where: { id: parentId } });
  if (!parent || parent.issueId !== issueId) {
    throw new AccessError(404, "Not found");
  }
  if (parent.parentId !== null) {
    throw new AccessError(400, "Replies can't be nested more than one level");
  }
  const existingReplies = await tx.comment.findMany({
    where: { parentId },
    select: { authorId: true },
  });
  if (existingReplies.length >= MAX_REPLIES_PER_THREAD) {
    throw new AccessError(400, "This thread has reached the reply limit");
  }
  return [parent.authorId, ...existingReplies.map((reply) => reply.authorId)];
}

type NewComment = {
  issueId: number;
  authorId: string;
  body: string;
  parentId?: number;
  attachmentIds?: string[];
};

export async function createComment(
  input: NewComment
): Promise<{ comment: Comment; recipients: string[] }> {
  const uploads = new Map<string, VerifiedUpload>();
  try {
    return await saveComment(input, uploads);
  } catch (error) {
    await discardVerifiedUploads(Array.from(uploads.values()));
    throw error;
  }
}

/** Fills `uploads` with the copies it makes, so that the caller can remove them. */
async function saveComment(
  { issueId, authorId, body, parentId, attachmentIds = [] }: NewComment,
  uploads: Map<string, VerifiedUpload>
): Promise<{ comment: Comment; recipients: string[] }> {
  const uniqueAttachmentIds = Array.from(new Set(attachmentIds));

  // Verify uploaded objects in R2 before acquiring DB row locks.
  if (uniqueAttachmentIds.length > 0) {
    if (!isStorageEnabled()) {
      throw new AccessError(404, "File storage is not configured.");
    }
    const pending = await prisma.attachment.findMany({
      where: {
        id: { in: uniqueAttachmentIds },
        issueId,
        uploaderId: authorId,
        scope: "COMMENT",
        commentId: null,
        status: "PENDING",
      },
      select: { id: true, storageKey: true },
    });
    if (pending.length !== uniqueAttachmentIds.length) {
      throw new AccessError(400, "Invalid or already used attachment");
    }
    // Checked again under the lock. Here it saves copying files for nothing.
    await checkParent(prisma, issueId, parentId);
    for (const row of pending) {
      uploads.set(row.id, await verifyUploadedObject(row));
    }
  }

  const { queued, ...result } = await prisma.$transaction(async (tx) => {
    // Answers 404 when the issue was deleted a moment ago.
    const issue = await lockIssue(tx, issueId);
    const threadParticipantIds = await checkParent(tx, issueId, parentId);
    const comment = await tx.comment.create({
      data: { issueId, authorId, body, parentId: parentId ?? null },
    });
    let queued: QueuedStorageDelete = { readyKeys: [], pendingKeys: [] };
    if (uploads.size > 0) {
      for (const [id, upload] of Array.from(uploads)) {
        const { count } = await tx.attachment.updateMany({
          where: {
            id,
            issueId,
            uploaderId: authorId,
            scope: "COMMENT",
            commentId: null,
            status: "PENDING",
          },
          data: {
            commentId: comment.id,
            status: "READY",
            size: upload.size,
            storageKey: upload.finalKey,
          },
        });
        if (count !== 1) {
          throw new AccessError(400, "Invalid or already used attachment");
        }
      }
      queued = await claimVerifiedUpload(tx, Array.from(uploads.values()));
    }
    const mentionedIds = await findMentionedMembers(tx, issue.groupId, body);
    if (mentionedIds.length > 0) {
      await tx.commentMention.createMany({
        data: mentionedIds.map((userId) => ({
          commentId: comment.id,
          userId,
        })),
      });
    }
    const recipients = await notifyInvolved(tx, {
      issue,
      actorId: authorId,
      event: { commentId: comment.id },
      mentionedIds,
      threadParticipantIds,
    });
    return { comment, recipients, queued };
  });
  scheduleStorageDelete(queued);
  return result;
}

/**
 * Saves a comment edit and syncs its mention rows in one transaction.
 * Returns only newly notified recipients so existing mentions are never re-pinged.
 */
export function syncCommentMentionsOnEdit({
  issueId,
  commentId,
  actorId,
  body,
}: {
  issueId: number;
  commentId: number;
  actorId: string;
  body: string;
}): Promise<{ comment: Comment; recipients: string[] }> {
  return prisma.$transaction(async (tx) => {
    const issue = await lockIssue(tx, issueId);
    // `updateMany` holds the comment row lock until commit and avoids P2025 on concurrent delete.
    const { count } = await tx.comment.updateMany({
      where: { id: commentId, issueId },
      data: { body, editedAt: new Date() },
    });
    if (count === 0) throw new AccessError(404, "Not found");
    const comment = await tx.comment.findUniqueOrThrow({
      where: { id: commentId },
    });

    const nextIds = new Set(
      await findMentionedMembers(tx, issue.groupId, body)
    );
    const existingMentions = await tx.commentMention.findMany({
      where: { commentId },
      select: { userId: true },
    });
    const prevIds = new Set(existingMentions.map((mention) => mention.userId));

    const removed = Array.from(prevIds).filter((id) => !nextIds.has(id));
    const added = Array.from(nextIds).filter((id) => !prevIds.has(id));

    if (removed.length > 0) {
      await tx.commentMention.deleteMany({
        where: { commentId, userId: { in: removed } },
      });
    }
    if (added.length > 0) {
      await tx.commentMention.createMany({
        data: added.map((userId) => ({ commentId, userId })),
      });
    }

    const notifyCandidates = added.filter((id) => id !== actorId);
    if (notifyCandidates.length === 0) return { comment, recipients: [] };

    const existingNotifications = await tx.notification.findMany({
      where: { commentId, recipientId: { in: notifyCandidates } },
      select: { id: true, recipientId: true, reason: true, readAt: true },
    });
    const existingByRecipient = new Map(
      existingNotifications.map((row) => [row.recipientId, row])
    );

    const newRecipients: string[] = [];
    const upgradeIds: number[] = [];
    for (const recipientId of notifyCandidates) {
      const existing = existingByRecipient.get(recipientId);
      if (!existing) {
        newRecipients.push(recipientId);
      } else if (existing.readAt === null && existing.reason !== "MENTION") {
        upgradeIds.push(existing.id);
      }
    }

    if (newRecipients.length > 0) {
      await tx.notification.createMany({
        data: newRecipients.map((recipientId) => ({
          recipientId,
          issueId: issue.id,
          commentId,
          reason: "MENTION" as const,
        })),
      });
    }
    if (upgradeIds.length > 0) {
      await tx.notification.updateMany({
        where: { id: { in: upgradeIds }, readAt: null },
        data: { reason: "MENTION" },
      });
    }

    return { comment, recipients: newRecipients };
  });
}
