import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { inviteMemberSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireMembership } from "@/lib/access";
import { sendInvitationEmail } from "@/lib/invitationEmail";
import {
  INVITE_TTL_MS,
  inviteUrl,
  listPendingInvitations,
  MAX_INVITES_PER_DAY,
  MAX_PENDING_INVITES,
  normalizeEmail,
  RESEND_COOLDOWN_MS,
} from "@/lib/invitations";
import { isDemoUser } from "@/lib/demo";
import { canManageMembers } from "@/lib/permissions";
import prisma from "@/prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;

type Context = { params: Promise<{ groupId: string }> };

async function requireOwner(params: Context["params"]) {
  const access = await requireMembership((await params).groupId);
  if (!canManageMembers(access.actor)) {
    throw new AccessError(403, "Only the owner can invite people");
  }
  return access;
}

export const GET = apiRoute<Context>(async (_req, { params }) => {
  const { group } = await requireOwner(params);
  return NextResponse.json({
    invitations: await listPendingInvitations(group.id),
  });
});

/** Invites someone, or sends the same invite again with a new end date. */
export const POST = apiRoute<Context>(async (req, { params }) => {
  const { user, group } = await requireOwner(params);
  if (isDemoUser(user)) {
    throw new AccessError(403, "Invites are turned off in the demo.");
  }
  const { email } = inviteMemberSchema.parse(await req.json());
  if (isDemoUser({ email })) {
    throw new AccessError(403, "This address cannot be invited.");
  }
  const now = new Date();

  const sent = {
    invitedById: user.id,
    expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
    lastSentAt: now,
  };
  const invitation = await prisma.$transaction(async (tx) => {
    // Invites from one person run one at a time, so that requests sent
    // together can't all pass the limits below.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR UPDATE`;
    await checkLimits(tx, { groupId: group.id, inviterId: user.id, email, now });
    await tx.invitationSend.create({
      data: { inviterId: user.id, sentAt: now },
    });
    return tx.invitation.upsert({
      where: { groupId_email: { groupId: group.id, email } },
      create: { groupId: group.id, email, ...sent },
      update: { ...sent, status: "PENDING", respondedAt: null },
    });
  });

  const url = inviteUrl(invitation.id);
  let emailSent = true;
  try {
    await sendInvitationEmail({
      to: email,
      groupName: group.name,
      inviterName: user.name ?? user.email ?? "Someone",
      url,
    });
  } catch (error) {
    // The invite still works. The owner can share the link another way.
    console.error(error);
    emailSent = false;
  }

  return NextResponse.json({ invitation, url, emailSent }, { status: 201 });
});

async function checkLimits(
  tx: Prisma.TransactionClient,
  {
    groupId,
    inviterId,
    email,
    now,
  }: { groupId: number; inviterId: string; email: string; now: Date }
) {
  const members = await tx.user.findMany({
    where: { memberships: { some: { groupId } } },
    select: { email: true },
  });
  if (members.some((m) => m.email && normalizeEmail(m.email) === email)) {
    throw new AccessError(409, "This person is already a member");
  }

  const existing = await tx.invitation.findUnique({
    where: { groupId_email: { groupId, email } },
  });
  if (
    existing &&
    now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS
  ) {
    throw new AccessError(
      429,
      "Wait a minute before you invite this person again"
    );
  }

  const pending = await tx.invitation.count({
    where: {
      groupId,
      status: "PENDING",
      expiresAt: { gt: now },
      email: { not: email },
    },
  });
  if (pending >= MAX_PENDING_INVITES) {
    throw new AccessError(
      409,
      `A group can have ${MAX_PENDING_INVITES} open invites. Cancel one first.`
    );
  }

  const today = await tx.invitationSend.count({
    where: {
      inviterId,
      sentAt: { gt: new Date(now.getTime() - DAY_MS) },
    },
  });
  if (today >= MAX_INVITES_PER_DAY) {
    throw new AccessError(
      429,
      `You can send ${MAX_INVITES_PER_DAY} invites a day. Try again tomorrow.`
    );
  }
}
