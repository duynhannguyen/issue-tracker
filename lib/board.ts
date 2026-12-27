import prisma from "@/prisma/client";
import { type BoardColumn, BOARD_LIMIT } from "./boardCards";
import { issueWhere } from "./issueQuery";
import { STATUSES } from "./labels";
import { countIssues } from "./overview";
import { type Actor, canAssignIssue, canEditIssue } from "./permissions";

export * from "./boardCards";

/** The issues of a group as one column for each status. */
export async function getBoard(
  groupId: number,
  actor: Actor,
  q?: string
): Promise<BoardColumn[]> {
  const [totals, ...lists] = await Promise.all([
    countIssues(groupId, q),
    ...STATUSES.map((status) =>
      prisma.issue.findMany({
        where: issueWhere(groupId, { status, q }),
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          authorId: true,
          assignedToUserId: true,
          assignedToUser: { select: { name: true, email: true, image: true } },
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
    issues: lists[i].map(({ assignedToUser, authorId, assignedToUserId, ...issue }) => ({
      ...issue,
      canMove: canEditIssue(actor, { authorId, assignedToUserId }),
      canAssign: canAssignIssue(actor, { authorId, assignedToUserId }),
      assignedToUserId,
      assignee: assignedToUser,
    })),
  }));
}
