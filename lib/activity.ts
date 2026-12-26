import type { IssueField } from "@prisma/client";
import prisma from "@/prisma/client";
import {
  DEFAULT_ACTIVITY_LIMIT,
  MAX_ACTIVITY_LIMIT,
} from "./activityConstants";
import { canDeleteComment, canEditComment, type Actor } from "./permissions";

export type Person = { id: string; name: string; image: string | null };

export type ActivityItem =
  | {
      type: "comment";
      id: number;
      author: Person;
      body: string;
      edited: boolean;
      canEdit: boolean;
      canDelete: boolean;
      createdAt: string;
    }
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

export function parseLimit(value: string | null): number {
  const limit = /^\d+$/.test(value ?? "") ? Number(value) : 0;
  return limit ? Math.min(limit, MAX_ACTIVITY_LIMIT) : DEFAULT_ACTIVITY_LIMIT;
}

/** The newest `limit` comments and changes of an issue, oldest first. */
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
    where: { issueId },
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    take: limit + 1,
  };
  const [comments, changes] = await Promise.all([
    prisma.comment.findMany({ ...newest, include: { author: personFields } }),
    prisma.issueChange.findMany({
      ...newest,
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

  // An assignee is stored by id. They may have left the group since.
  const assigneeIds = shown.flatMap((row) =>
    row.type === "change" && row.field === "ASSIGNEE"
      ? [row.oldValue, row.newValue].filter((id) => id !== null)
      : []
  );
  const assignees = await prisma.user.findMany({
    where: { id: { in: assigneeIds } },
    select: { id: true, name: true },
  });
  const assigneeName = (id: string | null) =>
    id && nameOf(assignees.find((user) => user.id === id));

  const items = shown.map((row): ActivityItem => {
    const createdAt = row.createdAt.toISOString();
    if (row.type === "comment") {
      return {
        type: "comment",
        id: row.id,
        author: toPerson(row.author),
        body: row.body,
        edited: row.editedAt !== null,
        canEdit: canEditComment(actor, row),
        canDelete: canDeleteComment(actor, row),
        createdAt,
      };
    }
    const isAssignee = row.field === "ASSIGNEE";
    return {
      type: "change",
      id: row.id,
      actor: toPerson(row.actor),
      field: row.field,
      oldValue: isAssignee ? assigneeName(row.oldValue) : row.oldValue,
      newValue: isAssignee ? assigneeName(row.newValue) : row.newValue,
      createdAt,
    };
  });

  return { items, hasOlder: rows.length > limit };
}
