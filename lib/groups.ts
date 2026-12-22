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
 * Removes the member and frees the issues assigned to them in this group.
 * Also closes an open invite, which can exist if the owner sent it again while
 * the person was joining. Otherwise the old link would let them back in.
 */
export async function removeMember(
  groupId: number,
  userId: string
): Promise<void> {
  const { email } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  await prisma.$transaction([
    prisma.invitation.updateMany({
      where: { groupId, email: normalizeEmail(email ?? ""), status: "PENDING" },
      data: { status: "CANCELED" },
    }),
    prisma.issue.updateMany({
      where: { groupId, assignedToUserId: userId },
      data: { assignedToUserId: null },
    }),
    prisma.groupMember.deleteMany({ where: { groupId, userId } }),
  ]);
}
