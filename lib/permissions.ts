import type { GroupRole } from "@prisma/client";

/** The signed-in user, seen from inside one group. */
export type Actor = { userId: string; role: GroupRole };

export type IssueOwnership = {
  authorId: string;
  assignedToUserId: string | null;
};

const isOwner = (actor: Actor) => actor.role === "OWNER";
const isAuthor = (actor: Actor, issue: IssueOwnership) =>
  issue.authorId === actor.userId;
const isAssignee = (actor: Actor, issue: IssueOwnership) =>
  issue.assignedToUserId === actor.userId;

/** Title, description, priority and status. */
export function canEditIssue(actor: Actor, issue: IssueOwnership): boolean {
  return isOwner(actor) || isAuthor(actor, issue) || isAssignee(actor, issue);
}

export function canAssignIssue(actor: Actor, issue: IssueOwnership): boolean {
  return isOwner(actor) || isAuthor(actor, issue);
}

export function canDeleteIssue(actor: Actor, issue: IssueOwnership): boolean {
  return isOwner(actor) || isAuthor(actor, issue);
}

export function canEditComment(
  actor: Actor,
  comment: { authorId: string }
): boolean {
  return comment.authorId === actor.userId;
}

export function canDeleteComment(
  actor: Actor,
  comment: { authorId: string }
): boolean {
  return isOwner(actor) || comment.authorId === actor.userId;
}

/** Any group member can react to a comment. */
export function canReactToComment(_actor: Actor): boolean {
  return true;
}

/** Any group member can create, rename, recolor and delete group labels. */
export function canManageLabels(_actor: Actor): boolean {
  return true;
}

export function canDeleteAttachment(
  actor: Actor,
  attachment: { uploaderId: string; scope: "ISSUE" | "COMMENT" },
  issue: IssueOwnership
): boolean {
  if (isOwner(actor) || attachment.uploaderId === actor.userId) return true;
  return attachment.scope === "ISSUE" && canEditIssue(actor, issue);
}

/** Invite people, cancel invites and remove members. */
export function canManageMembers(actor: Actor): boolean {
  return isOwner(actor);
}

/** A group always keeps its owner. */
export function canLeaveGroup(actor: Actor): boolean {
  return !isOwner(actor);
}
