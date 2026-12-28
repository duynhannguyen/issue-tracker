import { Prisma, type Issue, type IssueChange, type IssueField } from "@prisma/client";
import type { z } from "zod";
import type { patchIssueSchema } from "@/app/validationSchema";
import prisma from "@/prisma/client";
import { AccessError } from "./access";
import { parseIsoDate, toIsoDate } from "./dueDate";
import { notifyInvolved } from "./notifications";
import { canAssignIssue, canEditIssue, type Actor } from "./permissions";

export type Tx = Prisma.TransactionClient;

type Changes = z.infer<typeof patchIssueSchema>;
type HistoryKey = Exclude<keyof Changes, "labelIds">;

const HISTORY_FIELDS: Record<HistoryKey, IssueField> = {
  title: "TITLE",
  description: "DESCRIPTION",
  status: "STATUS",
  priority: "PRIORITY",
  assignedToUserId: "ASSIGNEE",
  dueDate: "DUE_DATE",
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
}): Promise<{
  issue: Issue;
  changes: IssueChange[];
  recipients: string[];
  labelsChanged: boolean;
}> {
  return prisma.$transaction(async (tx) => {
    const { assignedToUserId, labelIds, ...content } = changes;
    // Lock order: GroupMember before Issue, the same as `removeMember`.
    const isMember =
      typeof assignedToUserId === "string" &&
      (await lockMembership(tx, issueId, assignedToUserId));
    const issue = await lockIssue(tx, issueId);

    const hasContentEdit =
      Object.values(content).some((value) => value !== undefined) ||
      labelIds !== undefined;
    if (hasContentEdit && !canEditIssue(actor, issue)) {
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

    let labelsChanged = false;
    if (labelIds !== undefined) {
      const uniqueLabelIds = Array.from(new Set(labelIds));
      if (uniqueLabelIds.length > 0) {
        const count = await tx.label.count({
          where: { groupId: issue.groupId, id: { in: uniqueLabelIds } },
        });
        if (count !== uniqueLabelIds.length) {
          throw new AccessError(400, "Invalid label");
        }
      }
      const existing = await tx.issueLabel.findMany({
        where: { issueId },
        select: { labelId: true },
      });
      const existingSet = new Set(existing.map((row) => row.labelId));
      const nextSet = new Set(uniqueLabelIds);
      const toAdd = uniqueLabelIds.filter((id) => !existingSet.has(id));
      const toRemove = existing
        .map((row) => row.labelId)
        .filter((id) => !nextSet.has(id));
      if (toRemove.length > 0) {
        await tx.issueLabel.deleteMany({
          where: { issueId, labelId: { in: toRemove } },
        });
      }
      if (toAdd.length > 0) {
        try {
          await tx.issueLabel.createMany({
            data: toAdd.map((labelId) => ({ issueId, labelId })),
          });
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2003"
          ) {
            throw new AccessError(400, "Invalid label");
          }
          throw error;
        }
      }
      labelsChanged = toAdd.length > 0 || toRemove.length > 0;
    }

    const scalarChanges: Omit<Changes, "labelIds"> = {
      ...content,
      assignedToUserId,
    };
    const currentDueIso = toIsoDate(issue.dueDate);
    const fields = (Object.keys(scalarChanges) as HistoryKey[]).filter(
      (field) => {
        const next = scalarChanges[field];
        if (next === undefined) return false;
        if (field === "dueDate") return next !== currentDueIso;
        return next !== issue[field];
      }
    );
    // Writing nothing keeps `updatedAt` as it was.
    if (fields.length === 0) {
      return { issue, changes: [], recipients: [], labelsChanged };
    }

    const updated = await tx.issue.update({
      where: { id: issueId },
      data: Object.fromEntries(
        fields.map((field) => [
          field,
          field === "dueDate"
            ? scalarChanges.dueDate
              ? parseIsoDate(scalarChanges.dueDate)
              : null
            : scalarChanges[field],
        ])
      ),
    });
    const history = await tx.issueChange.createManyAndReturn({
      data: fields.map((field) => ({
        issueId,
        actorId: actor.userId,
        field: HISTORY_FIELDS[field],
        // A description is too long to keep twice.
        ...(field !== "description" && {
          oldValue: field === "dueDate" ? currentDueIso : issue[field],
          newValue: scalarChanges[field],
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
      labelsChanged,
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
