import type { Group, Issue, Prisma, Status } from "@prisma/client";
import prisma from "@/prisma/client";
import { type IssueFilter, issueWhere } from "./issueQuery";

export type StatusCounts = Record<Status, number>;

export type GroupSummary = Group & { memberCount: number; counts: StatusCounts };

export type AssignedIssue = Pick<
  Issue,
  "id" | "title" | "status" | "priority"
> & { groupName: string };

export type Overview = {
  /** Over all groups of the user. */
  counts: StatusCounts;
  groups: GroupSummary[];
  /** The user's unfinished issues, at most `MAX_ASSIGNED`. */
  assigned: AssignedIssue[];
  assignedCount: number;
};

const MAX_ASSIGNED = 10;

const noIssues = (): StatusCounts => ({ OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 });

export const totalOf = (counts: StatusCounts): number =>
  counts.OPEN + counts.IN_PROGRESS + counts.CLOSED;

/** Counts issues in a group, optionally narrowed by search text or filters. */
export async function countIssues(
  groupId: number,
  filter?: string | Omit<IssueFilter, "status">,
  ctx?: { currentUserId?: string; now?: Date }
): Promise<StatusCounts> {
  const normalized =
    typeof filter === "string" ? { q: filter } : (filter ?? {});
  const rows = await prisma.issue.groupBy({
    by: ["status"],
    where: issueWhere(groupId, normalized, ctx),
    _count: true,
  });
  const counts = noIssues();
  for (const row of rows) counts[row.status] = row._count;
  return counts;
}

/** What the first page shows. Only about groups the user is a member of. */
export async function getOverview(userId: string): Promise<Overview> {
  const mine = { members: { some: { userId } } } satisfies Prisma.GroupWhereInput;
  const assignedToMe = {
    belongToGroup: mine,
    assignedToUserId: userId,
    status: { not: "CLOSED" },
  } satisfies Prisma.IssueWhereInput;

  const [groups, rows, assigned, assignedCount] = await Promise.all([
    prisma.group.findMany({
      where: mine,
      include: { _count: { select: { members: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.issue.groupBy({
      by: ["groupId", "status"],
      where: { belongToGroup: mine },
      _count: true,
    }),
    prisma.issue.findMany({
      where: assignedToMe,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        belongToGroup: { select: { name: true } },
      },
      // Postgres sorts enums in declaration order, so HIGH comes first.
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }, { id: "desc" }],
      take: MAX_ASSIGNED,
    }),
    prisma.issue.count({ where: assignedToMe }),
  ]);

  const total = noIssues();
  const byGroup = new Map(groups.map((group) => [group.id, noIssues()]));
  for (const { groupId, status, _count } of rows) {
    const counts = byGroup.get(groupId);
    if (!counts) continue; // joined between the two queries
    counts[status] = _count;
    total[status] += _count;
  }

  return {
    counts: total,
    groups: groups.map(({ _count, ...group }) => ({
      ...group,
      memberCount: _count.members,
      counts: byGroup.get(group.id)!,
    })),
    assigned: assigned.map(({ belongToGroup, ...issue }) => ({
      ...issue,
      groupName: belongToGroup.name,
    })),
    assignedCount,
  };
}
