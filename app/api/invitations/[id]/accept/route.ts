import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { isDemoUser } from "@/lib/demo";
import { inviteGone, requireInvitationFor } from "@/lib/invitations";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (_req, { params }) => {
  const user = await requireUser();
  if (isDemoUser(user)) {
    throw new AccessError(403, "Invites are turned off in the demo.");
  }
  const { id, groupId } = await requireInvitationFor(user, (await params).id);
  const key = { groupId_userId: { groupId, userId: user.id } };
  const now = new Date();

  const joined = await prisma.$transaction(async (tx) => {
    // Only one request can move the invite out of PENDING.
    const claimed = await tx.invitation.updateMany({
      where: { id, status: "PENDING", expiresAt: { gt: now } },
      data: { status: "ACCEPTED", respondedAt: now },
    });
    if (claimed.count === 1) {
      await tx.groupMember.upsert({
        where: key,
        create: { groupId, userId: user.id },
        update: {},
      });
      return true;
    }
    // A second click is fine. A removed member with an old link is not.
    const { status } = await tx.invitation.findUniqueOrThrow({ where: { id } });
    const member = await tx.groupMember.findUnique({ where: key });
    if (status !== "ACCEPTED" || !member) throw inviteGone();
    return false;
  });
  if (joined) signal({ groupId, reconnect: [user.id] });

  return NextResponse.json({ groupId });
});
