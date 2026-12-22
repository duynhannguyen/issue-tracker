import type { Issue, IssueChange, IssueField, Prisma } from "@prisma/client";
import type { z } from "zod";
import type { patchIssueSchema } from "@/app/validationSchema";
import prisma from "@/prisma/client";
import { AccessError } from "./access";
import { notifyInvolved } from "./notifications";
import { canAssignIssue, canEditIssue, type Actor } from "./permissions";

export type Tx = Prisma.TransactionClient;

type Changes = z.infer<typeof patchIssueSchema>;

const HISTORY_FIELDS: Record<keyof Changes, IssueField> = {
  title: "TITLE",
  description: "DESCRIPTION",
  status: "STATUS",
  priority: "PRIORITY",
  assignedToUserId: "ASSIGNEE",
};

/**
 * Reads the issue and locks its row until the transaction ends, so that changes
 * to one issue happen one at a time. Prisma has no `FOR UPDATE`, hence the SQL.
 */
export async function lockIssue(tx: Tx, issueId: number): Promise<Issue> {
  const [issue] = await tx.$queryRaw<Issue[]>`
    SELECT * FROM "Issue" WHERE "id" = ${issueId} FOR UPDATE`;
  if (!issue) throw new AccessError(404, "Not found");
  return issue;
}

/**
 * Saves the fields that are different, with one history row for each, and
 * notifies people about a new status or assignee.
 */
export function updateIssue({
  issueId,
  actor,
  changes,
}: {
  issueId: number;
  actor: Actor;
  changes: Changes;
}): Promise<{ issue: Issue; changes: IssueChange[]; recipients: string[] }> {
  return prisma.$transaction(async (tx) => {
    const { assignedToUserId, ...content } = changes;
    // Lock order: GroupMember before Issue, the same as `removeMember`.
    const isMember =
      typeof assignedToUserId === "string" &&
      (await lockMembership(tx, issueId, assignedToUserId));
    const issue = await lockIssue(tx, issueId);

    if (Object.keys(content).length > 0 && !canEditIssue(actor, issue)) {
      throw new AccessError(403, "You can't edit this issue");
    }
    if (assignedToUserId !== undefined && !canAssignIssue(actor, issue)) {
      throw new AccessError(403, "You can't assign this issue");
    }
    if (
      assignedToUserId &&
      assignedToUserId !== issue.assignedToUserId &&
      !isMember
    ) {
      throw new AccessError(400, "Assignee must be a group member");
    }

    const fields = (Object.keys(changes) as (keyof Changes)[]).filter(
      (field) => changes[field] !== undefined && changes[field] !== issue[field]
    );
    // Writing nothing keeps `updatedAt` as it was.
    if (fields.length === 0) return { issue, changes: [], recipients: [] };

    const updated = await tx.issue.update({
      where: { id: issueId },
      data: Object.fromEntries(fields.map((field) => [field, changes[field]])),
    });
    const history = await tx.issueChange.createManyAndReturn({
      data: fields.map((field) => ({
        issueId,
        actorId: actor.userId,
        field: HISTORY_FIELDS[field],
        // A description is too long to keep twice.
        ...(field !== "description" && {
          oldValue: issue[field],
          newValue: changes[field],
        }),
      })),
    });

    const recipients: string[] = [];
    for (const { id, field } of history) {
      if (field !== "STATUS" && field !== "ASSIGNEE") continue;
      const told = await notifyInvolved(tx, {
        issue: updated,
        actorId: actor.userId,
        event: { changeId: id },
        previousAssigneeId:
          field === "ASSIGNEE" ? issue.assignedToUserId : null,
      });
      recipients.push(...told);
    }
    return {
      issue: updated,
      changes: history,
      // A person can be told about both changes.
      recipients: Array.from(new Set(recipients)),
    };
  });
}

/**
 * Whether the user is in the issue's group. `FOR SHARE` stops them from being
 * removed until the transaction ends.
 */
async function lockMembership(
  tx: Tx,
  issueId: number,
  userId: string
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "GroupMember"
    WHERE "userId" = ${userId}
      AND "groupId" = (SELECT "groupId" FROM "Issue" WHERE "id" = ${issueId})
    FOR SHARE`;
  return rows.length > 0;
}
