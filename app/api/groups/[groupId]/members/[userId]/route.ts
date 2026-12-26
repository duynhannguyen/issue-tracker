import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireMembership } from "@/lib/access";
import { removeMember } from "@/lib/groups";
import { canLeaveGroup, canManageMembers } from "@/lib/permissions";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ groupId: string; userId: string }> };

/** Removes a member, or leaves the group when `userId` is the caller. */
export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { groupId, userId } = await params;
  const { user, group, actor } = await requireMembership(groupId);

  if (userId === user.id) {
    if (!canLeaveGroup(actor)) {
      throw new AccessError(403, "The owner can't leave the group");
    }
  } else if (!canManageMembers(actor)) {
    throw new AccessError(403, "Only the owner can remove members");
  }

  if (userId.includes("\u0000")) throw new AccessError(404, "Not found");

  const target = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
  });
  if (!target) throw new AccessError(404, "Not found");

  await removeMember(group.id, userId, user.id);
  signal({ groupId: group.id, reconnect: [userId] });
  return NextResponse.json({});
});
