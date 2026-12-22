import { NextResponse } from "next/server";
import {
  AccessError,
  apiRoute,
  requireMembership,
  requireUser,
} from "@/lib/access";
import { canManageMembers } from "@/lib/permissions";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

/** Cancels an open invite. */
export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  await requireUser();
  const { id } = await params;
  const invitation = await prisma.invitation.findUnique({ where: { id } });
  if (!invitation) throw new AccessError(404, "Not found");

  const { actor } = await requireMembership(invitation.groupId);
  if (!canManageMembers(actor)) {
    throw new AccessError(403, "Only the owner can cancel invites");
  }

  const { count } = await prisma.invitation.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "CANCELED" },
  });
  if (count === 0) throw new AccessError(409, "This invite is already closed");
  return NextResponse.json({});
});
