import { Prisma, type Issue, type IssueChange } from "@prisma/client";
import type { z } from "zod";
import type { bulkIssueSchema } from "@/app/validationSchema";
import prisma from "@/prisma/client";
import { AccessError } from "./access";
import { enqueueStorageDeletes, type QueuedStorageDelete } from "./attachments";
import { MAX_BULK_ISSUES } from "./bulkConstants";
import { parseIsoDate, toIsoDate } from "./dueDate";
import { MAX_LABELS_PER_ISSUE } from "./issueLabelsConstants";
import type { Tx } from "./issues";
import { notifyInvolved } from "./notifications";
import {
  canAssignIssue,
  canDeleteIssue,
  canEditIssue,
  type Actor,
} from "./permissions";
import type { PushEvent } from "./push";

export type BulkIssueAction = z.infer<typeof bulkIssueSchema>["action"];

export type BulkPushJob = {
  issueId: number;
  recipientIds: string[];
  events: PushEvent[];
};

export type BulkUpdateResult = {
  count: number;
  recipients: string[];
  pushJobs: BulkPushJob[];
  queuedDeletes: QueuedStorageDelete;
};

function emptyResult(count = 0): BulkUpdateResult {
  return {
    count,
    recipients: [],
    pushJobs: [],
    queuedDeletes: { readyKeys: [], pendingKeys: [] },
  };
}

function assertBulkPermissions(
  actor: Actor,
  issues: Issue[],
  action: BulkIssueAction
): void {
  for (const issue of issues) {
    if (action.type === "assign") {
      if (!canAssignIssue(actor, issue)) {
        throw new AccessError(403, "You can't assign this issue");
      }
    } else if (action.type === "delete") {
      if (!canDeleteIssue(actor, issue)) {
        throw new AccessError(403, "You can't delete this issue");
      }
    } else if (!canEditIssue(actor, issue)) {
      throw new AccessError(403, "You can't edit this issue");
    }
  }
}

async function notifyBulkChanges(
  tx: Tx,
  {
    actorId,
    history,
    updatedById,
    previousAssigneeById,
  }: {
    actorId: string;
    history: IssueChange[];
    updatedById: Map<number, Issue>;
    previousAssigneeById?: Map<number, string | null>;
  }
): Promise<{ recipients: string[]; pushJobs: BulkPushJob[] }> {
  const recipients = new Set<string>();
  const pushJobs: BulkPushJob[] = [];

  for (const change of history) {
    const issue = updatedById.get(change.issueId)!;
    const told = await notifyInvolved(tx, {
      issue,
      actorId,
      event: { changeId: change.id },
      previousAssigneeId: previousAssigneeById?.get(change.issueId) ?? null,
    });
    if (told.length === 0) continue;
    for (const id of told) recipients.add(id);
    pushJobs.push({
      issueId: change.issueId,
      recipientIds: told,
      events: [{ changeId: change.id }],
    });
  }

  return { recipients: Array.from(recipients), pushJobs };
}

/**
 * Applies a single action to up to `MAX_BULK_ISSUES` issues inside one
 * transaction so validation, RBAC, and mutations succeed or roll back together.
 */
export function bulkUpdateIssues({
  groupId,
  actor,
  issueIds,
  action,
}: {
  groupId: number;
  actor: Actor;
  issueIds: number[];
  action: BulkIssueAction;
}): Promise<BulkUpdateResult> {
  const uniqueIds = Array.from(new Set(issueIds)).sort((a, b) => a - b);
  if (uniqueIds.length === 0) {
    throw new AccessError(400, "Select at least one issue");
  }
  if (uniqueIds.length > MAX_BULK_ISSUES) {
    throw new AccessError(
      400,
      `You can update up to ${MAX_BULK_ISSUES} issues at once`
    );
  }

  return prisma.$transaction(async (tx) => {
    // Lock order: GroupMember before Issue (ascending id), matching
    // `updateIssue` and `removeMember` so concurrent updates cannot deadlock.
    if (action.type === "assign" && action.assignedToUserId !== null) {
      const memberRows = await tx.$queryRaw<unknown[]>`
        SELECT 1 FROM "GroupMember"
        WHERE "groupId" = ${groupId} AND "userId" = ${action.assignedToUserId}
        FOR SHARE`;
      if (memberRows.length === 0) {
        throw new AccessError(400, "Assignee must be a group member");
      }
    }

    const locked = await tx.$queryRaw<Issue[]>`
      SELECT * FROM "Issue"
      WHERE "groupId" = ${groupId}
        AND "id" IN (${Prisma.join(uniqueIds)})
      ORDER BY "id" ASC
      FOR UPDATE`;
    if (locked.length !== uniqueIds.length) {
      throw new AccessError(404, "Not found");
    }

    assertBulkPermissions(actor, locked, action);

    switch (action.type) {
      case "status": {
        const changed = locked.filter(
          (issue) => issue.status !== action.status
        );
        if (changed.length === 0) return emptyResult();

        await tx.issue.updateMany({
          where: { groupId, id: { in: changed.map((issue) => issue.id) } },
          data: { status: action.status },
        });
        const history = await tx.issueChange.createManyAndReturn({
          data: changed.map((issue) => ({
            issueId: issue.id,
            actorId: actor.userId,
            field: "STATUS" as const,
            oldValue: issue.status,
            newValue: action.status,
          })),
        });
        const updatedById = new Map(
          changed.map((issue) => [
            issue.id,
            { ...issue, status: action.status },
          ])
        );
        const { recipients, pushJobs } = await notifyBulkChanges(tx, {
          actorId: actor.userId,
          history,
          updatedById,
        });
        return {
          count: changed.length,
          recipients,
          pushJobs,
          queuedDeletes: { readyKeys: [], pendingKeys: [] },
        };
      }

      case "priority": {
        const changed = locked.filter(
          (issue) => issue.priority !== action.priority
        );
        if (changed.length === 0) return emptyResult();

        await tx.issue.updateMany({
          where: { groupId, id: { in: changed.map((issue) => issue.id) } },
          data: { priority: action.priority },
        });
        await tx.issueChange.createMany({
          data: changed.map((issue) => ({
            issueId: issue.id,
            actorId: actor.userId,
            field: "PRIORITY" as const,
            oldValue: issue.priority,
            newValue: action.priority,
          })),
        });
        return emptyResult(changed.length);
      }

      case "assign": {
        const changed = locked.filter(
          (issue) => issue.assignedToUserId !== action.assignedToUserId
        );
        if (changed.length === 0) return emptyResult();

        await tx.issue.updateMany({
          where: { groupId, id: { in: changed.map((issue) => issue.id) } },
          data: { assignedToUserId: action.assignedToUserId },
        });
        const history = await tx.issueChange.createManyAndReturn({
          data: changed.map((issue) => ({
            issueId: issue.id,
            actorId: actor.userId,
            field: "ASSIGNEE" as const,
            oldValue: issue.assignedToUserId,
            newValue: action.assignedToUserId,
          })),
        });
        const updatedById = new Map(
          changed.map((issue) => [
            issue.id,
            { ...issue, assignedToUserId: action.assignedToUserId },
          ])
        );
        const previousAssigneeById = new Map(
          changed.map((issue) => [issue.id, issue.assignedToUserId])
        );
        const { recipients, pushJobs } = await notifyBulkChanges(tx, {
          actorId: actor.userId,
          history,
          updatedById,
          previousAssigneeById,
        });
        return {
          count: changed.length,
          recipients,
          pushJobs,
          queuedDeletes: { readyKeys: [], pendingKeys: [] },
        };
      }

      case "dueDate": {
        const nextDate =
          action.dueDate === null ? null : parseIsoDate(action.dueDate);
        if (action.dueDate !== null && !nextDate) {
          throw new AccessError(400, "Invalid due date");
        }
        const changed = locked.filter(
          (issue) => toIsoDate(issue.dueDate) !== action.dueDate
        );
        if (changed.length === 0) return emptyResult();

        await tx.issue.updateMany({
          where: { groupId, id: { in: changed.map((issue) => issue.id) } },
          data: { dueDate: nextDate },
        });
        await tx.issueChange.createMany({
          data: changed.map((issue) => ({
            issueId: issue.id,
            actorId: actor.userId,
            field: "DUE_DATE" as const,
            oldValue: toIsoDate(issue.dueDate),
            newValue: action.dueDate,
          })),
        });
        return emptyResult(changed.length);
      }

      case "addLabel": {
        const label = await tx.label.findFirst({
          where: { id: action.labelId, groupId },
          select: { id: true },
        });
        if (!label) throw new AccessError(400, "Invalid label");

        const existing = await tx.issueLabel.findMany({
          where: { issueId: { in: uniqueIds } },
          select: { issueId: true, labelId: true },
        });
        const countByIssue = new Map<number, number>();
        const hasLabel = new Set<number>();
        for (const row of existing) {
          countByIssue.set(
            row.issueId,
            (countByIssue.get(row.issueId) ?? 0) + 1
          );
          if (row.labelId === action.labelId) {
            hasLabel.add(row.issueId);
          }
        }

        const toAdd = uniqueIds.filter((id) => !hasLabel.has(id));
        for (const id of toAdd) {
          if ((countByIssue.get(id) ?? 0) >= MAX_LABELS_PER_ISSUE) {
            throw new AccessError(
              400,
              `An issue can have up to ${MAX_LABELS_PER_ISSUE} labels`
            );
          }
        }
        if (toAdd.length === 0) return emptyResult();

        const { count } = await tx.issueLabel.createMany({
          data: toAdd.map((issueId) => ({ issueId, labelId: action.labelId })),
          skipDuplicates: true,
        });
        return emptyResult(count);
      }

      case "removeLabel": {
        const label = await tx.label.findFirst({
          where: { id: action.labelId, groupId },
          select: { id: true },
        });
        if (!label) throw new AccessError(400, "Invalid label");

        const { count } = await tx.issueLabel.deleteMany({
          where: { issueId: { in: uniqueIds }, labelId: action.labelId },
        });
        return emptyResult(count);
      }

      case "delete": {
        const attachments = await tx.attachment.findMany({
          where: { issueId: { in: uniqueIds } },
          select: { storageKey: true, status: true },
        });
        const { count } = await tx.issue.deleteMany({
          where: { groupId, id: { in: uniqueIds } },
        });
        const queuedDeletes =
          count > 0
            ? await enqueueStorageDeletes(tx, attachments)
            : { readyKeys: [], pendingKeys: [] };
        return {
          count,
          recipients: [],
          pushJobs: [],
          queuedDeletes,
        };
      }
    }
  });
}
