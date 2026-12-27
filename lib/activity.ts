import type { IssueField } from "@prisma/client";
import prisma from "@/prisma/client";
import {
  DEFAULT_ACTIVITY_LIMIT,
  MAX_ACTIVITY_LIMIT,
  MAX_REACTION_NAMES,
} from "./activityConstants";
import type { AttachmentDto } from "./attachmentsConstants";
import {
  canDeleteAttachment,
  canDeleteComment,
  canEditComment,
  type Actor,
} from "./permissions";
import type { ReactionSummary } from "./reactions";

export type Person = { id: string; name: string; image: string | null };

export type ReplyItem = {
  type: "comment";
  id: number;
  author: Person;
  body: string;
  edited: boolean;
  canEdit: boolean;
  canDelete: boolean;
  reactions: ReactionSummary[];
  mentionNames: Record<string, string>;
  attachments: AttachmentDto[];
  createdAt: string;
};

export type ActivityItem =
  | (ReplyItem & { replies: ReplyItem[] })
  | {
      type: "change";
      id: number;
      actor: Person;
      field: IssueField;
      oldValue: string | null;
      newValue: string | null;
      createdAt: string;
    };

export type Activity = { items: ActivityItem[]; hasOlder: boolean };

/** Never the email: everyone in the group reads this. */
const personFields = { select: { id: true, name: true, image: true } };

export const nameOf = (user?: { name: string | null }) =>
  user?.name || "Someone";

const toPerson = (user: {
  id: string;
  name: string | null;
  image: string | null;
}): Person => ({ ...user, name: nameOf(user) });

function groupReactions(
  reactions: {
    emoji: string;
    userId: string;
    user: { name: string | null };
  }[],
  userId: string
): ReactionSummary[] {
  const byEmoji = new Map<string, ReactionSummary>();
  const summaries: ReactionSummary[] = [];
  for (const reaction of reactions) {
    let summary = byEmoji.get(reaction.emoji);
    if (!summary) {
      summary = {
        emoji: reaction.emoji,
        count: 0,
        reactedByMe: false,
        names: [],
      };
      byEmoji.set(reaction.emoji, summary);
      summaries.push(summary);
    }
    summary.count += 1;
    if (reaction.userId === userId) summary.reactedByMe = true;
    if (summary.names.length < MAX_REACTION_NAMES) {
      summary.names.push(nameOf(reaction.user));
    }
  }
  return summaries;
}

export function parseLimit(value: string | null): number {
  const limit = /^\d+$/.test(value ?? "") ? Number(value) : 0;
  return limit ? Math.min(limit, MAX_ACTIVITY_LIMIT) : DEFAULT_ACTIVITY_LIMIT;
}

const commentInclude = {
  author: personFields,
  mentions: { select: { userId: true } },
  attachments: {
    where: { status: "READY" as const },
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
    select: {
      id: true,
      filename: true,
      mimeType: true,
      size: true,
      uploaderId: true,
      scope: true,
    },
  },
  reactions: {
    orderBy: [{ createdAt: "asc" as const }, { userId: "asc" as const }],
    select: {
      emoji: true,
      userId: true,
      user: { select: { name: true } },
    },
  },
};

/** The newest `limit` top-level comments (with replies) and changes of an issue, oldest first. */
export async function listActivity({
  issueId,
  actor,
  limit,
}: {
  issueId: number;
  actor: Actor;
  limit: number;
}): Promise<Activity> {
  // One more than asked, from each table, shows whether older items exist.
  const newest = {
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    take: limit + 1,
  };
  const [issueRow, comments, changes] = await Promise.all([
    prisma.issue.findUnique({
      where: { id: issueId },
      select: { authorId: true, assignedToUserId: true },
    }),
    prisma.comment.findMany({
      ...newest,
      where: { issueId, parentId: null },
      include: commentInclude,
    }),
    prisma.issueChange.findMany({
      ...newest,
      where: { issueId },
      include: { actor: personFields },
    }),
  ]);

  const rows = [
    ...comments.map((row) => ({ ...row, type: "comment" as const })),
    ...changes.map((row) => ({ ...row, type: "change" as const })),
  ].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.type.localeCompare(b.type) || // "change" before "comment"
      a.id - b.id
  );
  const shown = rows.slice(-limit);

  const topCommentIds = shown.flatMap((row) =>
    row.type === "comment" ? [row.id] : []
  );
  const replies = topCommentIds.length
    ? await prisma.comment.findMany({
        where: { issueId, parentId: { in: topCommentIds } },
        orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
        include: commentInclude,
      })
    : [];

  // An assignee or mentioned user is stored by id. They may have left the group since.
  const assigneeIds = shown.flatMap((row) =>
    row.type === "change" && row.field === "ASSIGNEE"
      ? [row.oldValue, row.newValue].filter((id) => id !== null)
      : []
  );
  const mentionIds = [
    ...shown.flatMap((row) =>
      row.type === "comment"
        ? row.mentions.map((mention) => mention.userId)
        : []
    ),
    ...replies.flatMap((reply) =>
      reply.mentions.map((mention) => mention.userId)
    ),
  ];
  const userIds = Array.from(new Set([...assigneeIds, ...mentionIds]));
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];
  const usersById = new Map(users.map((user) => [user.id, user]));
  const userName = (id: string | null) => id && nameOf(usersById.get(id));

  type CommentRow = (typeof comments)[number];
  const toReplyItem = (row: CommentRow): ReplyItem => ({
    type: "comment",
    id: row.id,
    author: toPerson(row.author),
    body: row.body,
    edited: row.editedAt !== null,
    canEdit: canEditComment(actor, row),
    canDelete: canDeleteComment(actor, row),
    reactions: groupReactions(row.reactions, actor.userId),
    mentionNames: Object.fromEntries(
      row.mentions.map(({ userId }) => [userId, nameOf(usersById.get(userId))])
    ),
    attachments: row.attachments.map(
      ({ id, filename, mimeType, size, uploaderId, scope }) => ({
        id,
        filename,
        mimeType,
        size,
        canDelete: issueRow
          ? canDeleteAttachment(actor, { uploaderId, scope }, issueRow)
          : false,
      })
    ),
    createdAt: row.createdAt.toISOString(),
  });

  const repliesByParent = new Map<number, ReplyItem[]>();
  for (const reply of replies) {
    if (reply.parentId === null) continue;
    const list = repliesByParent.get(reply.parentId) ?? [];
    list.push(toReplyItem(reply));
    repliesByParent.set(reply.parentId, list);
  }

  const items = shown.map((row): ActivityItem => {
    if (row.type === "comment") {
      return {
        ...toReplyItem(row),
        replies: repliesByParent.get(row.id) ?? [],
      };
    }
    const isAssignee = row.field === "ASSIGNEE";
    return {
      type: "change",
      id: row.id,
      actor: toPerson(row.actor),
      field: row.field,
      oldValue: isAssignee ? userName(row.oldValue) : row.oldValue,
      newValue: isAssignee ? userName(row.newValue) : row.newValue,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return { items, hasOlder: rows.length > limit };
}
