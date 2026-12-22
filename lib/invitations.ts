import type { Invitation } from "@prisma/client";
import prisma from "@/prisma/client";
import { AccessError, type CurrentUser } from "./access";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_PENDING_INVITES = 20;
export const MAX_INVITES_PER_DAY = 50;

export type InvitationView =
  | "SIGNED_OUT"
  | "WRONG_ACCOUNT"
  | "PENDING"
  | "ACCEPTED"
  | "UNAVAILABLE";

export type PendingInviteDto = {
  id: string;
  email: string;
  expiresAt: Date;
  expired: boolean;
  url: string;
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Shows enough to recognize your own address, not enough to learn someone else's. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name[0]}***@${domain}`;
}

export function inviteUrl(id: string): string {
  return `${process.env.NEXT_PUBLIC_URL}/invite/${id}`;
}

/** What the invite page shows. `userEmail` is null for signed-out visitors. */
export function getInvitationView({
  invitation,
  userEmail,
  isMember,
  now,
}: {
  invitation: Pick<Invitation, "status" | "expiresAt" | "email">;
  userEmail: string | null;
  isMember: boolean;
  now: Date;
}): InvitationView {
  const { status, expiresAt, email } = invitation;
  if (status === "DECLINED" || status === "CANCELED") return "UNAVAILABLE";
  if (status === "PENDING" && expiresAt <= now) return "UNAVAILABLE";
  if (!userEmail) return "SIGNED_OUT";
  if (normalizeEmail(userEmail) !== email) return "WRONG_ACCOUNT";
  if (status === "ACCEPTED") return isMember ? "ACCEPTED" : "UNAVAILABLE";
  return "PENDING";
}

/** Expired invites stay in the list, so the owner can send them again. */
export async function listPendingInvitations(
  groupId: number
): Promise<PendingInviteDto[]> {
  const now = new Date();
  const invitations = await prisma.invitation.findMany({
    where: { groupId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
  });
  return invitations.map(({ id, email, expiresAt }) => ({
    id,
    email,
    expiresAt,
    expired: expiresAt <= now,
    url: inviteUrl(id),
  }));
}

/** Finds the invite and makes sure it was sent to this person. */
export async function requireInvitationFor(
  user: CurrentUser,
  id: string
): Promise<Invitation> {
  const invitation = await prisma.invitation.findUnique({ where: { id } });
  if (!invitation) throw new AccessError(404, "Not found");
  if (!user.email || normalizeEmail(user.email) !== invitation.email) {
    throw new AccessError(403, "This invite is for another account");
  }
  return invitation;
}

export const inviteGone = () =>
  new AccessError(410, "This invite is no longer available");
