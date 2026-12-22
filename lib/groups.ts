import type { Group, GroupRole } from "@prisma/client";
import prisma from "@/prisma/client";
import { normalizeEmail } from "./invitations";

export type MemberDto = {
  id: string;
  name: string | null;
  image: string | null;
  email: string | null;
  role: GroupRole;
};

export function listMyGroups(userId: string): Promise<Group[]> {
  return prisma.group.findMany({
    where: { members: { some: { userId } } },
    orderBy: { name: "asc" },
  });
}

export async function listMembers(groupId: number): Promise<MemberDto[]> {
  const members = await prisma.groupMember.findMany({
    where: { groupId },
    select: {
      role: true,
      user: { select: { id: true, name: true, image: true, email: true } },
    },
    // Postgres sorts enums in declaration order, so OWNER comes first.
    orderBy: [{ role: "asc" }, { user: { name: "asc" } }],
  });
  return members.map(({ role, user }) => ({ ...user, role }));
}

/**
 * Removes the member and frees the issues assigned to them in this group. The
 * history names `actorId`, the person who removed them or left.
 * Also closes an open invite, which can exist if the owner sent it again while
 * the person was joining. Otherwise the old link would let them back in.
 */
export async function removeMember(
  groupId: number,
  userId: string,
  actorId: string
): Promise<void> {
  const { email } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  // Lock order: Invitation, then GroupMember, then Issue.
  await prisma.$transaction(async (tx) => {
    await tx.invitation.updateMany({
      where: { groupId, email: normalizeEmail(email ?? ""), status: "PENDING" },
      data: { status: "CANCELED" },
    });
    // The member goes before their issues are searched. An assignment holds
    // this row while it runs, so it has either finished, and is undone below, or
    // it waits for us and then sees that the person left.
    await tx.groupMember.deleteMany({ where: { groupId, userId } });
    const issues = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "Issue"
      WHERE "groupId" = ${groupId} AND "assignedToUserId" = ${userId}
      ORDER BY "id" FOR UPDATE`;
    const ids = issues.map((issue) => issue.id);
    await tx.issue.updateMany({
      where: { id: { in: ids } },
      data: { assignedToUserId: null },
    });
    await tx.issueChange.createMany({
      data: ids.map((issueId) => ({
        issueId,
        actorId,
        field: "ASSIGNEE" as const,
        oldValue: userId,
      })),
    });
  });
}
