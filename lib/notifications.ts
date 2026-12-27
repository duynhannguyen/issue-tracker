import type {
  Issue,
  NotificationReason,
  Prisma,
  Status,
} from "@prisma/client";
import prisma from "@/prisma/client";
import { nameOf } from "./activity";
import type { Tx } from "./issues";

const LIST_SIZE = 20;

export type NotificationDto = {
  id: number;
  issueId: number;
  issueTitle: string;
  actorName: string;
  read: boolean;
  createdAt: string;
} & (
  | { kind: "COMMENT"; reason: NotificationReason }
  | { kind: "STATUS"; status: Status }
  | { kind: "ASSIGNEE"; assigneeName: string | null; assignedToYou: boolean }
);

export type NotificationList = {
  notifications: NotificationDto[];
  unreadCount: number;
};

const REASON_PRIORITY: Record<NotificationReason, number> = {
  ACTIVITY: 0,
  REPLY: 1,
  MENTION: 2,
};

/**
 * Tells the author, the assignees and the commenters about a comment or a
 * change, except the person who made it. Returns who was told.
 */
export async function notifyInvolved(
  tx: Tx,
  {
    issue,
    actorId,
    event,
    previousAssigneeId,
    mentionedIds = [],
    threadParticipantIds = [],
  }: {
    issue: Issue;
    actorId: string;
    event: { commentId: number } | { changeId: number };
    previousAssigneeId?: string | null;
    mentionedIds?: string[];
    threadParticipantIds?: string[];
  }
): Promise<string[]> {
  const comments = await tx.comment.findMany({
    where: { issueId: issue.id },
    select: { authorId: true },
  });
  const reasons = new Map<string, NotificationReason>();
  const addReason = (
    ids: (string | null | undefined)[],
    reason: NotificationReason
  ) => {
    for (const id of ids) {
      if (!id || id === actorId) continue;
      const current = reasons.get(id);
      if (!current || REASON_PRIORITY[reason] > REASON_PRIORITY[current]) {
        reasons.set(id, reason);
      }
    }
  };
  addReason(
    [
      issue.authorId,
      issue.assignedToUserId,
      previousAssigneeId,
      ...comments.map((comment) => comment.authorId),
    ],
    "ACTIVITY"
  );
  addReason(threadParticipantIds, "REPLY");
  addReason(mentionedIds, "MENTION");
  if (reasons.size === 0) return [];

  // Only people who are still in the group, each of them once. The rows are not
  // locked: the issue already is, and memberships are locked before issues.
  const members = await tx.groupMember.findMany({
    where: { groupId: issue.groupId, userId: { in: Array.from(reasons.keys()) } },
    select: { userId: true },
  });
  const recipients = members.map((member) => member.userId);
  if (recipients.length === 0) return [];
  await tx.notification.createMany({
    data: recipients.map((recipientId) => ({
      recipientId,
      issueId: issue.id,
      reason: reasons.get(recipientId)!,
      ...event,
    })),
  });
  return recipients;
}

/** The user's notifications, only from groups they are still in. */
function visibleTo(userId: string): Prisma.NotificationWhereInput {
  return {
    recipientId: userId,
    issue: { belongToGroup: { members: { some: { userId } } } },
  };
}

/** The newest notifications, and how many are unread in total. */
export async function listNotifications(
  userId: string
): Promise<NotificationList> {
  const actor = { select: { name: true } };
  const [rows, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: visibleTo(userId),
      include: {
        issue: { select: { title: true } },
        comment: { select: { author: actor } },
        change: { select: { field: true, newValue: true, actor } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: LIST_SIZE,
    }),
    prisma.notification.count({
      where: { ...visibleTo(userId), readAt: null },
    }),
  ]);

  // An assignee is stored by id.
  const assigneeIds = rows.flatMap(({ change }) =>
    change?.field === "ASSIGNEE" && change.newValue ? [change.newValue] : []
  );
  const assignees = await prisma.user.findMany({
    where: { id: { in: assigneeIds } },
    select: { id: true, name: true },
  });

  const notifications = rows.map((row): NotificationDto => {
    const common = {
      id: row.id,
      issueId: row.issueId,
      issueTitle: row.issue.title,
      read: row.readAt !== null,
      createdAt: row.createdAt.toISOString(),
    };
    if (row.comment) {
      const actorName = nameOf(row.comment.author);
      return { ...common, actorName, kind: "COMMENT", reason: row.reason };
    }
    // The database makes sure there is a change when there is no comment.
    const { field, newValue, actor } = row.change!;
    const actorName = nameOf(actor);
    if (field === "STATUS") {
      const status = newValue as Status;
      return { ...common, actorName, kind: "STATUS", status };
    }
    return {
      ...common,
      actorName,
      kind: "ASSIGNEE",
      assigneeName:
        newValue && nameOf(assignees.find((user) => user.id === newValue)),
      assignedToYou: newValue === userId,
    };
  });

  return { notifications, unreadCount };
}

/** Marks the user's notifications as read: of one issue, or all of them. */
export async function markRead(
  userId: string,
  issueId?: number
): Promise<void> {
  await prisma.notification.updateMany({
    // Prisma leaves out the `issueId` filter when it is undefined.
    where: { ...visibleTo(userId), issueId, readAt: null },
    data: { readAt: new Date() },
  });
}
