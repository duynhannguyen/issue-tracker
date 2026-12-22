import type { Prisma } from "@prisma/client";

/** Notifications from the user's groups, for everyone or for them. */
export function visibleTo(userId: string): Prisma.IssueNotiWhereInput {
  return {
    receiver: { in: ["ALL", userId] },
    idOfIssue: { belongToGroup: { members: { some: { userId } } } },
  };
}
