import type { Status } from "@prisma/client";
import { after } from "next/server";
import { sendNotification } from "web-push";
import prisma from "@/prisma/client";
import { nameOf } from "./activity";
import { FAKE_EMAIL_DOMAIN, isDemoUser } from "./demo";
import { notificationText } from "./labels";
import type { NotificationDto } from "./notifications";
import {
  DEFAULT_VAPID_SUBJECT,
  PUSH_ALLOWED_KINDS,
  PUSH_TITLE,
} from "./pushConstants";

export type PushEvent = { commentId: number } | { changeId: number };

const ALLOWED_KINDS = new Set<string>(PUSH_ALLOWED_KINDS);

function getVapidDetails() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
  return { subject, publicKey, privateKey };
}

export function isPushEnabled(): boolean {
  return getVapidDetails() !== null;
}

/**
 * Schedules Web Push delivery after the response is sent. Only pushes for
 * assigned task, status change, and comment notifications.
 */
export function sendPush({
  issueId,
  recipientIds,
  events,
}: {
  issueId: number;
  recipientIds: string[];
  events: PushEvent[];
}): void {
  if (!isPushEnabled() || recipientIds.length === 0 || events.length === 0) {
    return;
  }
  after(() => deliverPush({ issueId, recipientIds, events }));
}

export async function deliverPush({
  issueId,
  recipientIds,
  events,
}: {
  issueId: number;
  recipientIds: string[];
  events: PushEvent[];
}): Promise<void> {
  const vapidDetails = getVapidDetails();
  if (!vapidDetails || recipientIds.length === 0 || events.length === 0) {
    return;
  }

  try {
    const rows = await prisma.notification.findMany({
      where: {
        issueId,
        recipientId: { in: recipientIds },
        readAt: null,
        OR: events,
      },
      include: {
        issue: { select: { title: true } },
        recipient: {
          select: {
            email: true,
            pushSubscriptions: {
              select: { id: true, endpoint: true, p256dh: true, auth: true },
            },
          },
        },
        comment: { select: { author: { select: { name: true } } } },
        change: {
          select: {
            field: true,
            newValue: true,
            actor: { select: { name: true } },
          },
        },
      },
    });

    const assigneeIds = rows.flatMap(({ change }) =>
      change?.field === "ASSIGNEE" && change.newValue ? [change.newValue] : []
    );
    const assignees = assigneeIds.length
      ? await prisma.user.findMany({
          where: { id: { in: assigneeIds } },
          select: { id: true, name: true },
        })
      : [];

    const jobs: { subId: string; task: Promise<unknown> }[] = [];

    for (const row of rows) {
      if (
        isDemoUser(row.recipient) ||
        row.recipient.email?.toLowerCase().endsWith(FAKE_EMAIL_DOMAIN) ||
        row.recipient.pushSubscriptions.length === 0
      ) {
        continue;
      }

      const common = {
        id: row.id,
        issueId: row.issueId,
        issueTitle: row.issue.title,
        read: false,
        createdAt: row.createdAt.toISOString(),
      };
      let dto: NotificationDto | null = null;

      if (row.comment) {
        dto = {
          ...common,
          actorName: nameOf(row.comment.author),
          kind: "COMMENT",
          reason: row.reason,
        };
      } else if (row.change?.field === "STATUS") {
        dto = {
          ...common,
          actorName: nameOf(row.change.actor),
          kind: "STATUS",
          status: row.change.newValue as Status,
        };
      } else if (row.change?.field === "ASSIGNEE") {
        dto = {
          ...common,
          actorName: nameOf(row.change.actor),
          kind: "ASSIGNEE",
          assigneeName: row.change.newValue
            ? nameOf(
                assignees.find((user) => user.id === row.change!.newValue)
              )
            : null,
          assignedToYou: row.change.newValue === row.recipientId,
        };
      }

      if (!dto || !ALLOWED_KINDS.has(dto.kind)) continue;

      const payload = JSON.stringify({
        title: PUSH_TITLE,
        body: notificationText(dto),
        url: `/issues/${row.issueId}`,
      });

      for (const sub of row.recipient.pushSubscriptions) {
        jobs.push({
          subId: sub.id,
          task: sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { vapidDetails, TTL: 60 * 60 }
          ),
        });
      }
    }

    const results = await Promise.allSettled(jobs.map((job) => job.task));
    const expiredIds: string[] = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status !== "rejected") continue;
      const statusCode = (result.reason as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        expiredIds.push(jobs[i].subId);
      } else {
        console.error("Web push failed:", result.reason);
      }
    }

    if (expiredIds.length > 0) {
      await prisma.pushSubscription.deleteMany({
        where: { id: { in: expiredIds } },
      });
    }
  } catch (error) {
    console.error("Web push delivery failed:", error);
  }
}
