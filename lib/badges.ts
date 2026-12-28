import type { IssueField, Priority } from "@prisma/client";
import prisma from "@/prisma/client";
import {
  BADGE_CATEGORIES,
  BADGE_DEFINITIONS,
  DAY_MS,
  EARLY_HOUR_END,
  EARLY_HOUR_START,
  getAvatarFrameTier,
  MAX_SHOWCASE_BADGES,
  NIGHT_HOUR_END,
  NIGHT_HOUR_START,
  QUICK_CLOSE_MS,
  SAME_DAY_CLOSE_MS,
  VN_OFFSET_MS,
  type AvatarFrameTier,
  type BadgeCategoryId,
  type BadgeDefinition,
  type BadgeMetricKey,
} from "./badgesConstants";
import { weekNumber } from "./week";

export type BadgeMetrics = Record<BadgeMetricKey, number>;

export type BadgeStatus = BadgeDefinition & {
  current: number;
  unlocked: boolean;
  progress: number;
};

export type BadgeCategorySummary = {
  id: BadgeCategoryId;
  unlocked: number;
  total: number;
};

export type UserBadgesReport = {
  badges: BadgeStatus[];
  unlockedCount: number;
  totalCount: number;
  percent: number;
  nextUp: BadgeStatus[];
  categories: BadgeCategorySummary[];
};

export type BadgeShowcaseItem = Pick<
  BadgeDefinition,
  "id" | "title" | "ribbon" | "shape" | "palette" | "motif" | "sparkles" | "secret"
>;

export type BadgeProfileSummary = {
  userId: string;
  unlockedCount: number;
  totalCount: number;
  percent: number;
  tier: AvatarFrameTier;
  topBadges: BadgeShowcaseItem[];
};

export type BadgeCloseEvent = {
  issueId: number;
  createdAt: Date;
  issue: {
    authorId: string;
    priority: Priority;
    createdAt: Date;
    dueDate: Date | null;
  };
};

export type BadgeRawInput = {
  userId: string;
  createdIssues: { createdAt: Date }[];
  changeEvents: {
    issueId: number;
    field: IssueField;
    oldValue: string | null;
    newValue: string | null;
    createdAt: Date;
    issue: {
      authorId: string;
      priority: Priority;
      createdAt: Date;
      dueDate: Date | null;
    };
  }[];
  reopenedIssueIds: number[];
  comments: { createdAt: Date; parentId: number | null }[];
  reactionsCount: number;
  mentionsSentCount: number;
  mentionsReceivedCount: number;
  groupsCreatedCount: number;
  groupMembershipsCount: number;
  acceptedInvitesCount: number;
  readyAttachmentsCount: number;
  hasUsedApiToken: boolean;
};

/** Vietnam calendar day index (integer days since epoch in UTC+7). */
export function vnDayNumber(date: Date): number {
  return Math.floor((date.getTime() + VN_OFFSET_MS) / DAY_MS);
}

/** Vietnam hour of day (0..23). */
export function vnHour(date: Date): number {
  const vnMs = date.getTime() + VN_OFFSET_MS;
  return new Date(vnMs).getUTCHours();
}

/** YYYY-MM-DD in Vietnam time. */
function vnDateIso(date: Date): string {
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

function longestConsecutiveRun(values: Iterable<number>): number {
  const sorted = Array.from(new Set(values)).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const v of sorted) {
    run = prev !== null && v === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = v;
  }
  return best;
}

export function computeBadgeMetrics(raw: BadgeRawInput): BadgeMetrics {
  const closedIssueIds = new Set<number>();
  const selfResolvedIds = new Set<number>();
  const closedOnTimeIds = new Set<number>();
  const quickCloseIds = new Set<number>();
  const sameDayCloseIds = new Set<number>();
  const closedHighIds = new Set<number>();
  const closedLowIds = new Set<number>();
  const reopenRescueIds = new Set<number>();
  const reopenedSet = new Set(raw.reopenedIssueIds);
  const closedByDay = new Map<number, Set<number>>();

  let descriptionEdits = 0;
  let titleEdits = 0;
  let dueDateSets = 0;
  let priorityEdits = 0;
  let inProgressMoves = 0;
  let assigneeEdits = 0;

  const activityDates: Date[] = [];
  for (const issue of raw.createdIssues) activityDates.push(issue.createdAt);
  for (const comment of raw.comments) activityDates.push(comment.createdAt);

  for (const ev of raw.changeEvents) {
    activityDates.push(ev.createdAt);

    if (ev.field === "DESCRIPTION") descriptionEdits += 1;
    else if (ev.field === "TITLE") titleEdits += 1;
    else if (ev.field === "DUE_DATE" && ev.newValue !== null) dueDateSets += 1;
    else if (ev.field === "PRIORITY") priorityEdits += 1;
    else if (ev.field === "ASSIGNEE") assigneeEdits += 1;
    else if (ev.field === "STATUS" && ev.newValue === "IN_PROGRESS") {
      inProgressMoves += 1;
    }

    if (ev.field === "STATUS" && ev.newValue === "CLOSED") {
      closedIssueIds.add(ev.issueId);
      if (ev.issue.authorId === raw.userId) selfResolvedIds.add(ev.issueId);
      if (ev.issue.priority === "HIGH") closedHighIds.add(ev.issueId);
      if (ev.issue.priority === "LOW") closedLowIds.add(ev.issueId);
      if (reopenedSet.has(ev.issueId)) reopenRescueIds.add(ev.issueId);

      const elapsed = ev.createdAt.getTime() - ev.issue.createdAt.getTime();
      if (elapsed >= 0 && elapsed <= QUICK_CLOSE_MS) {
        quickCloseIds.add(ev.issueId);
      }
      if (elapsed >= 0 && elapsed <= SAME_DAY_CLOSE_MS) {
        sameDayCloseIds.add(ev.issueId);
      }

      if (ev.issue.dueDate) {
        const dueIso = ev.issue.dueDate.toISOString().slice(0, 10);
        if (vnDateIso(ev.createdAt) <= dueIso) {
          closedOnTimeIds.add(ev.issueId);
        }
      }

      const day = vnDayNumber(ev.createdAt);
      const daySet = closedByDay.get(day) ?? new Set<number>();
      daySet.add(ev.issueId);
      closedByDay.set(day, daySet);
    }
  }

  let maxClosedInDay = 0;
  for (const daySet of Array.from(closedByDay.values())) {
    if (daySet.size > maxClosedInDay) maxClosedInDay = daySet.size;
  }

  const days = activityDates.map(vnDayNumber);
  const weeks = activityDates.map(weekNumber);

  let nightActions = 0;
  let earlyActions = 0;
  for (const d of activityDates) {
    const h = vnHour(d);
    if (h >= NIGHT_HOUR_START || h < NIGHT_HOUR_END) nightActions += 1;
    else if (h >= EARLY_HOUR_START && h < EARLY_HOUR_END) earlyActions += 1;
  }

  let replies = 0;
  for (const c of raw.comments) {
    if (c.parentId !== null) replies += 1;
  }

  return {
    closedIssues: closedIssueIds.size,
    selfResolved: selfResolvedIds.size,
    maxClosedInDay,
    createdIssues: raw.createdIssues.length,
    descriptionEdits,
    titleEdits,
    dueDateSets,
    priorityEdits,
    closedOnTime: closedOnTimeIds.size,
    quickCloses: quickCloseIds.size,
    sameDayCloses: sameDayCloseIds.size,
    inProgressMoves,
    reopenRescues: reopenRescueIds.size,
    closedHigh: closedHighIds.size,
    closedLow: closedLowIds.size,
    comments: raw.comments.length,
    replies,
    reactions: raw.reactionsCount,
    mentionsSent: raw.mentionsSentCount,
    groupsCreated: raw.groupsCreatedCount,
    groupMemberships: raw.groupMembershipsCount,
    acceptedInvites: raw.acceptedInvitesCount,
    assigneeEdits,
    mentionsReceived: raw.mentionsReceivedCount,
    longestDayStreak: longestConsecutiveRun(days),
    longestWeekStreak: longestConsecutiveRun(weeks),
    readyAttachments: raw.readyAttachmentsCount,
    cliUsed: raw.hasUsedApiToken ? 1 : 0,
    nightActions,
    earlyActions,
  };
}

export function evaluateBadges(metrics: BadgeMetrics): UserBadgesReport {
  const badges: BadgeStatus[] = BADGE_DEFINITIONS.map((def) => {
    const raw = metrics[def.metric] ?? 0;
    const current = Math.min(raw, def.target);
    const unlocked = raw >= def.target;
    const progress = unlocked ? 1 : Math.min(1, raw / def.target);
    return { ...def, current, unlocked, progress };
  });

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const totalCount = badges.length;
  const percent =
    totalCount === 0 ? 0 : Math.round((unlockedCount / totalCount) * 100);

  const nextUp = badges
    .filter((b) => !b.unlocked && !b.secret)
    .sort((a, b) => b.progress - a.progress || a.target - b.target)
    .slice(0, 3);

  const categories: BadgeCategorySummary[] = BADGE_CATEGORIES.map((cat) => {
    const items = badges.filter((b) => b.category === cat.id);
    return {
      id: cat.id,
      unlocked: items.filter((b) => b.unlocked).length,
      total: items.length,
    };
  });

  return { badges, unlockedCount, totalCount, percent, nextUp, categories };
}

/** Loads all badge progress for a user from real Postgres records. */
export async function getUserBadges(userId: string): Promise<UserBadgesReport> {
  const [
    createdIssues,
    changeEvents,
    comments,
    reactionsCount,
    mentionsSentCount,
    mentionsReceivedCount,
    groupsCreatedCount,
    groupMembershipsCount,
    acceptedInvitesCount,
    readyAttachmentsCount,
    usedToken,
  ] = await Promise.all([
    prisma.issue.findMany({
      where: { authorId: userId },
      select: { createdAt: true },
    }),
    prisma.issueChange.findMany({
      where: { actorId: userId },
      select: {
        issueId: true,
        field: true,
        oldValue: true,
        newValue: true,
        createdAt: true,
        issue: {
          select: {
            authorId: true,
            priority: true,
            createdAt: true,
            dueDate: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.comment.findMany({
      where: { authorId: userId },
      select: { createdAt: true, parentId: true },
    }),
    prisma.commentReaction.count({ where: { userId } }),
    prisma.commentMention.count({ where: { comment: { authorId: userId } } }),
    prisma.commentMention.count({ where: { userId } }),
    prisma.group.count({ where: { creatorId: userId } }),
    prisma.groupMember.count({ where: { userId } }),
    prisma.invitation.count({
      where: { invitedById: userId, status: "ACCEPTED" },
    }),
    prisma.attachment.count({
      where: { uploaderId: userId, status: "READY" },
    }),
    prisma.apiToken.findFirst({
      where: { userId, lastUsedAt: { not: null } },
      select: { id: true },
    }),
  ]);

  // Identify closed issues that were previously reopened from CLOSED.
  const closedByUserIds = Array.from(
    new Set(
      changeEvents
        .filter((e) => e.field === "STATUS" && e.newValue === "CLOSED")
        .map((e) => e.issueId),
    ),
  );
  const reopenedRows =
    closedByUserIds.length === 0
      ? []
      : await prisma.issueChange.findMany({
          where: {
            issueId: { in: closedByUserIds },
            field: "STATUS",
            oldValue: "CLOSED",
            newValue: { in: ["OPEN", "IN_PROGRESS"] },
          },
          select: { issueId: true, createdAt: true },
        });

  const earliestReopenByIssue = new Map<number, number>();
  for (const r of reopenedRows) {
    const t = r.createdAt.getTime();
    const prev = earliestReopenByIssue.get(r.issueId);
    if (prev === undefined || t < prev) earliestReopenByIssue.set(r.issueId, t);
  }
  const reopenedIssueIds = closedByUserIds.filter((id) => {
    const reopenedAt = earliestReopenByIssue.get(id);
    if (reopenedAt === undefined) return false;
    return changeEvents.some(
      (e) =>
        e.issueId === id &&
        e.field === "STATUS" &&
        e.newValue === "CLOSED" &&
        e.createdAt.getTime() > reopenedAt,
    );
  });

  const metrics = computeBadgeMetrics({
    userId,
    createdIssues,
    changeEvents,
    reopenedIssueIds,
    comments,
    reactionsCount,
    mentionsSentCount,
    mentionsReceivedCount,
    groupsCreatedCount,
    groupMembershipsCount,
    acceptedInvitesCount,
    readyAttachmentsCount,
    hasUsedApiToken: Boolean(usedToken),
  });

  return evaluateBadges(metrics);
}

/** Selects the highest-tier unlocked badges for avatar cards and mini strips. */
export function pickTopBadges(
  report: UserBadgesReport,
  limit = MAX_SHOWCASE_BADGES,
): BadgeShowcaseItem[] {
  return report.badges
    .filter((b) => b.unlocked)
    .sort((a, b) => b.sparkles - a.sparkles || b.target - a.target)
    .slice(0, limit)
    .map(({ id, title, ribbon, shape, palette, motif, sparkles, secret }) => ({
      id,
      title,
      ribbon,
      shape,
      palette,
      motif,
      sparkles,
      secret,
    }));
}

export function summarizeBadges(
  userId: string,
  report: UserBadgesReport,
): BadgeProfileSummary {
  return {
    userId,
    unlockedCount: report.unlockedCount,
    totalCount: report.totalCount,
    percent: report.percent,
    tier: getAvatarFrameTier(report.unlockedCount),
    topBadges: pickTopBadges(report),
  };
}

export async function getUserBadgeSummary(
  userId: string,
): Promise<BadgeProfileSummary> {
  const report = await getUserBadges(userId);
  return summarizeBadges(userId, report);
}

export async function getBadgeSummariesForUsers(
  userIds: string[],
): Promise<Record<string, BadgeProfileSummary>> {
  const unique = Array.from(new Set(userIds));
  const entries = await Promise.all(
    unique.map(async (id) => [id, await getUserBadgeSummary(id)] as const),
  );
  return Object.fromEntries(entries);
}

/** People can view their own badges or those of anyone sharing a group with them. */
export async function canViewUserBadges(
  viewerId: string,
  targetUserId: string,
): Promise<boolean> {
  if (viewerId === targetUserId) return true;
  const shared = await prisma.groupMember.findFirst({
    where: {
      userId: targetUserId,
      group: { members: { some: { userId: viewerId } } },
    },
    select: { groupId: true },
  });
  return Boolean(shared);
}
