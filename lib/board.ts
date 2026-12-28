import prisma from "@/prisma/client";
import { type BoardColumn, BOARD_LIMIT } from "./boardCards";
import { toIsoDate } from "./dueDate";
import type { LabelColor } from "./issueLabelsConstants";
import { type IssueFilter, issueWhere } from "./issueQuery";
import { STATUSES } from "./labels";
import { countIssues } from "./overview";
import { type Actor, canAssignIssue, canEditIssue } from "./permissions";

export * from "./boardCards";

/** The issues of a group as one column for each status. */
export async function getBoard(
  groupId: number,
  actor: Actor,
  filter?: string | Omit<IssueFilter, "status">,
  now?: Date
): Promise<BoardColumn[]> {
  const normalized =
    typeof filter === "string" ? { q: filter } : (filter ?? {});
  const ctx = { currentUserId: actor.userId, now };
  const [totals, ...lists] = await Promise.all([
    countIssues(groupId, normalized, ctx),
    ...STATUSES.map((status) =>
      prisma.issue.findMany({
        where: issueWhere(groupId, { ...normalized, status }, ctx),
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          authorId: true,
          assignedToUserId: true,
          dueDate: true,
          assignedToUser: { select: { name: true, email: true, image: true } },
          labels: {
            include: { label: { select: { id: true, name: true, color: true } } },
            orderBy: { label: { name: "asc" } },
          },
        },
        // Postgres sorts enums in declaration order, so HIGH comes first.
        orderBy: [{ priority: "asc" }, { id: "desc" }],
        take: BOARD_LIMIT,
      })
    ),
  ]);

  return STATUSES.map((status, i) => ({
    status,
    total: totals[status],
    issues: lists[i].map(
      ({
        assignedToUser,
        authorId,
        assignedToUserId,
        dueDate,
        labels,
        ...issue
      }) => ({
        ...issue,
        canMove: canEditIssue(actor, { authorId, assignedToUserId }),
        canAssign: canAssignIssue(actor, { authorId, assignedToUserId }),
        assignedToUserId,
        assignee: assignedToUser,
        dueDate: toIsoDate(dueDate),
        labels: labels.map(({ label }) => ({
          id: label.id,
          name: label.name,
          color: label.color as LabelColor,
        })),
      })
    ),
  }));
}
