import type { Group, GroupRole } from "@prisma/client";
import prisma from "@/prisma/client";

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

/** Removes the member and frees the issues assigned to them in this group. */
export async function removeMember(
  groupId: number,
  userId: string
): Promise<void> {
  await prisma.$transaction([
    prisma.issue.updateMany({
      where: { groupId, assignedToUserId: userId },
      data: { assignedToUserId: null },
    }),
    prisma.groupMember.deleteMany({ where: { groupId, userId } }),
  ]);
}
