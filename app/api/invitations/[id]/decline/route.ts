import { NextResponse } from "next/server";
import { apiRoute, requireUser } from "@/lib/access";
import { inviteGone, requireInvitationFor } from "@/lib/invitations";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await requireInvitationFor(user, (await params).id);
  const now = new Date();

  const { count } = await prisma.invitation.updateMany({
    where: { id, status: "PENDING", expiresAt: { gt: now } },
    data: { status: "DECLINED", respondedAt: now },
  });
  if (count === 0) throw inviteGone();
  return NextResponse.json({});
});
