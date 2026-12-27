import type { Attachment, Comment, Group, Issue, User } from "@prisma/client";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { cache } from "react";
import { ZodError } from "zod";
import authOptions from "@/app/auth/authOptions";
import prisma from "@/prisma/client";
import { demoEnabled, isDemoUser } from "./demo";
import { parseId } from "./id";
import type { Actor } from "./permissions";

export type CurrentUser = Pick<User, "id" | "name" | "email" | "image">;

type AccessStatus = 400 | 401 | 403 | 404 | 409 | 410 | 429;

/** A request we refuse on purpose. The message is safe to show. */
export class AccessError extends Error {
  constructor(readonly status: AccessStatus, message: string) {
    super(message);
  }
}

export { parseId };

/** Reads the user from the database, so a cookie can't outlive its account. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, image: true },
  });
  // Turning the demo off also ends every demo session.
  if (isDemoUser(user) && !demoEnabled()) return null;
  return user;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AccessError(401, "Please sign in");
  return user;
}

// Outsiders get the same answer whether or not the thing exists.
const notFoundError = () => new AccessError(404, "Not found");

export async function requireMembership(
  groupId: string | number
): Promise<{ user: CurrentUser; group: Group; actor: Actor }> {
  const user = await requireUser();
  const id = parseId(String(groupId));
  if (!id) throw notFoundError();

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: id, userId: user.id } },
    include: { group: true },
  });
  if (!membership) throw notFoundError();

  return {
    user,
    group: membership.group,
    actor: { userId: user.id, role: membership.role },
  };
}

export async function requireIssue(issueId: string | number): Promise<{
  user: CurrentUser;
  group: Group;
  issue: Issue;
  actor: Actor;
}> {
  await requireUser();
  const id = parseId(String(issueId));
  const issue = id && (await prisma.issue.findUnique({ where: { id } }));
  if (!issue) throw notFoundError();

  return { ...(await requireMembership(issue.groupId)), issue };
}

export async function requireComment(id: string): Promise<{
  user: CurrentUser;
  group: Group;
  issue: Issue;
  comment: Comment;
  actor: Actor;
}> {
  await requireUser();
  const commentId = parseId(id);
  const found =
    commentId &&
    (await prisma.comment.findUnique({
      where: { id: commentId },
      include: { issue: true },
    }));
  if (!found) throw notFoundError();

  const { issue, ...comment } = found;
  return { ...(await requireMembership(issue.groupId)), issue, comment };
}

export async function requireAttachment(id: string): Promise<{
  user: CurrentUser;
  group: Group;
  issue: Issue;
  attachment: Attachment;
  actor: Actor;
}> {
  await requireUser();
  if (!id || id.includes("\u0000")) throw notFoundError();
  const found = await prisma.attachment.findUnique({
    where: { id },
    include: { issue: true },
  });
  if (!found) throw notFoundError();

  const { issue, ...attachment } = found;
  return { ...(await requireMembership(issue.groupId)), issue, attachment };
}

/** Wraps a route handler so that every failure becomes `{ error }` with a status. */
export function apiRoute<C>(
  handler: (req: NextRequest, ctx: C) => Promise<Response>
): (req: NextRequest, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (error) {
      if (error instanceof AccessError) {
        return fail(error.status, error.message);
      }
      if (error instanceof ZodError) {
        return fail(400, error.issues[0].message);
      }
      if (error instanceof SyntaxError) return fail(400, "Invalid JSON");
      console.error(error);
      return fail(500, "Something went wrong");
    }
  };
}

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status });

/** The page version of `apiRoute`: sends people home or to the 404 page. */
export async function guardPage<T>(access: Promise<T>): Promise<T> {
  try {
    return await access;
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    if (error.status === 401) redirect("/");
    notFound();
  }
}
