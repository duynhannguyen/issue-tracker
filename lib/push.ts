import dns from "node:dns";
import https from "node:https";
import net from "node:net";
import type { Prisma } from "@prisma/client";
import { after } from "next/server";
import prisma from "@/prisma/client";
import { FAKE_EMAIL_DOMAIN, isDemoUser } from "./demo";
import { notificationText } from "./labels";
import { mapNotificationRows } from "./notifications";
import {
  DEFAULT_VAPID_SUBJECT,
  isSafePushEndpoint,
  PUSH_REQUEST_TIMEOUT_MS,
  PUSH_TITLE,
  PUSH_TTL_SECONDS,
} from "./pushConstants";
import { sendPushRequest } from "./pushRequest";

export type PushEvent = { commentId: number } | { changeId: number };

export type PushJob = {
  issueId: number;
  recipientIds: string[];
  events: PushEvent[];
};

const notificationPushInclude = {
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
} as const;

// Every IANA special-purpose range that is not public unicast. `BlockList` also
// checks IPv4-mapped IPv6 addresses (`::ffff:7f00:1`) against the IPv4 ranges.
const blockedIps = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // multicast, reserved, and broadcast
] as const) {
  blockedIps.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 96], // unspecified, loopback, and IPv4-compatible
  ["::ffff:0:0:0", 96], // IPv4-translated
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48], // NAT64, local use
  ["100::", 64],
  ["2001::", 23], // Teredo and other protocol assignments
  ["2001:db8::", 32],
  ["2002::", 16], // 6to4
  ["3fff::", 20],
  ["5f00::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  blockedIps.addSubnet(address, prefix, "ipv6");
}

/** Rejects every IP that is not public unicast, and text that is not an IP. */
export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 0) return true;
  return blockedIps.check(ip, version === 6 ? "ipv6" : "ipv4");
}

// Blocks DNS-rebinding SSRF where a public domain resolves to a private IP.
const safePushAgent = new https.Agent({
  lookup(hostname, options, callback) {
    dns.lookup(hostname, options, (err, address, family) => {
      if (err) {
        callback(err, address as string, family);
        return;
      }
      const addrs = Array.isArray(address)
        ? address.map((entry) => entry.address)
        : [address];
      if (addrs.some((ip) => isPrivateOrReservedIp(ip))) {
        callback(
          new Error(`Blocked private push endpoint address for ${hostname}`),
          address as string,
          family
        );
        return;
      }
      callback(null, address as never, family);
    });
  },
});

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
export function sendPush(job: PushJob): void {
  if (!isPushEnabled() || job.recipientIds.length === 0 || job.events.length === 0) {
    return;
  }
  after(() => deliverPush(job));
}

/**
 * Schedules batched Web Push delivery for multiple issues inside a single
 * `after()` callback so bulk mutations do not exhaust the DB connection pool.
 */
export function sendBulkPush(jobs: PushJob[]): void {
  if (!isPushEnabled()) return;
  const activeJobs = jobs.filter(
    (job) => job.recipientIds.length > 0 && job.events.length > 0
  );
  if (activeJobs.length === 0) return;
  after(() => deliverBulkPush(activeJobs));
}

type NotificationPushRow = Prisma.NotificationGetPayload<{
  include: typeof notificationPushInclude;
}>;

type AllowedEventRecipients = {
  issueId: number;
  recipients: Set<string>;
};

function recordAllowedEvent(
  map: Map<number, AllowedEventRecipients>,
  eventId: number,
  issueId: number,
  recipientIds: string[],
  allRecipientIds: Set<string>
): void {
  let entry = map.get(eventId);
  if (!entry) {
    entry = { issueId, recipients: new Set<string>() };
    map.set(eventId, entry);
  }
  for (const recipientId of recipientIds) {
    entry.recipients.add(recipientId);
    allRecipientIds.add(recipientId);
  }
}

async function dispatchPushRows(
  rows: NotificationPushRow[],
  vapidDetails: NonNullable<ReturnType<typeof getVapidDetails>>
): Promise<void> {
  const eligibleRows = rows.filter(
    (row) =>
      !isDemoUser(row.recipient) &&
      !row.recipient.email?.toLowerCase().endsWith(FAKE_EMAIL_DOMAIN) &&
      row.recipient.pushSubscriptions.length > 0
  );
  if (eligibleRows.length === 0) return;

  const dtos = await mapNotificationRows(eligibleRows);
  const dtoById = new Map(dtos.map((dto) => [dto.id, dto]));

  const jobs: { subId: string; task: Promise<unknown> }[] = [];
  const expiredIds: string[] = [];

  for (const row of eligibleRows) {
    const dto = dtoById.get(row.id);
    if (!dto) continue;

    const payload = JSON.stringify({
      title: PUSH_TITLE,
      body: notificationText(dto),
      url: `/issues/${row.issueId}`,
    });

    for (const sub of row.recipient.pushSubscriptions) {
      if (!isSafePushEndpoint(sub.endpoint)) {
        expiredIds.push(sub.id);
        continue;
      }
      jobs.push({
        subId: sub.id,
        task: sendPushRequest(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          {
            vapidDetails,
            TTL: PUSH_TTL_SECONDS,
            agent: safePushAgent,
            timeoutMs: PUSH_REQUEST_TIMEOUT_MS,
          }
        ),
      });
    }
  }

  const results = await Promise.allSettled(jobs.map((job) => job.task));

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
      where: { id: { in: Array.from(new Set(expiredIds)) } },
    });
  }
}

export async function deliverPush({
  issueId,
  recipientIds,
  events,
}: PushJob): Promise<void> {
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
      include: notificationPushInclude,
    });
    await dispatchPushRows(rows, vapidDetails);
  } catch (error) {
    console.error("Web push delivery failed:", error);
  }
}

export async function deliverBulkPush(jobs: PushJob[]): Promise<void> {
  const vapidDetails = getVapidDetails();
  if (!vapidDetails || jobs.length === 0) return;

  const allowedByChangeId = new Map<number, AllowedEventRecipients>();
  const allowedByCommentId = new Map<number, AllowedEventRecipients>();
  const allRecipientIds = new Set<string>();

  for (const job of jobs) {
    if (job.recipientIds.length === 0 || job.events.length === 0) continue;
    for (const event of job.events) {
      if ("changeId" in event) {
        recordAllowedEvent(
          allowedByChangeId,
          event.changeId,
          job.issueId,
          job.recipientIds,
          allRecipientIds
        );
      } else {
        recordAllowedEvent(
          allowedByCommentId,
          event.commentId,
          job.issueId,
          job.recipientIds,
          allRecipientIds
        );
      }
    }
  }

  const changeIds = Array.from(allowedByChangeId.keys());
  const commentIds = Array.from(allowedByCommentId.keys());
  if (
    allRecipientIds.size === 0 ||
    (changeIds.length === 0 && commentIds.length === 0)
  ) {
    return;
  }

  const eventFilters: (
    | { changeId: { in: number[] } }
    | { commentId: { in: number[] } }
  )[] = [];
  if (changeIds.length > 0) eventFilters.push({ changeId: { in: changeIds } });
  if (commentIds.length > 0) {
    eventFilters.push({ commentId: { in: commentIds } });
  }

  try {
    const rows = await prisma.notification.findMany({
      where: {
        recipientId: { in: Array.from(allRecipientIds) },
        readAt: null,
        ...(eventFilters.length === 1 ? eventFilters[0] : { OR: eventFilters }),
      },
      include: notificationPushInclude,
    });

    const matchedRows = rows.filter((row) => {
      if (row.changeId !== null) {
        const entry = allowedByChangeId.get(row.changeId);
        if (
          entry &&
          entry.issueId === row.issueId &&
          entry.recipients.has(row.recipientId)
        ) {
          return true;
        }
      }
      if (row.commentId !== null) {
        const entry = allowedByCommentId.get(row.commentId);
        if (
          entry &&
          entry.issueId === row.issueId &&
          entry.recipients.has(row.recipientId)
        ) {
          return true;
        }
      }
      return false;
    });

    await dispatchPushRows(matchedRows, vapidDetails);
  } catch (error) {
    console.error("Web push delivery failed:", error);
  }
}
