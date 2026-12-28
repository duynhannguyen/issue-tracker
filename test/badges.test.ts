import { describe, expect, it } from "vitest";
import {
  computeBadgeMetrics,
  evaluateBadges,
  pickTopBadges,
  summarizeBadges,
  vnHour,
  type BadgeRawInput,
} from "@/lib/badges";
import {
  BADGE_CATEGORIES,
  BADGE_DEFINITIONS,
  BADGE_PALETTES,
  getAvatarFrameTier,
  TOTAL_BADGE_COUNT,
} from "@/lib/badgesConstants";

const emptyRaw = (userId = "u1"): BadgeRawInput => ({
  userId,
  createdIssues: [],
  changeEvents: [],
  reopenedIssueIds: [],
  comments: [],
  reactionsCount: 0,
  mentionsSentCount: 0,
  mentionsReceivedCount: 0,
  groupsCreatedCount: 0,
  groupMembershipsCount: 0,
  acceptedInvitesCount: 0,
  readyAttachmentsCount: 0,
  hasUsedApiToken: false,
});

describe("BADGE_DEFINITIONS", () => {
  it("defines exactly 50 unique badges with valid categories and palettes", () => {
    expect(TOTAL_BADGE_COUNT).toBe(50);
    expect(BADGE_DEFINITIONS).toHaveLength(50);

    const ids = new Set(BADGE_DEFINITIONS.map((b) => b.id));
    expect(ids.size).toBe(50);

    const categoryIds = new Set(BADGE_CATEGORIES.map((c) => c.id));
    for (const badge of BADGE_DEFINITIONS) {
      expect(categoryIds.has(badge.category)).toBe(true);
      expect(BADGE_PALETTES[badge.palette]).toBeDefined();
      expect(badge.target).toBeGreaterThanOrEqual(1);
      expect(badge.ribbon.length).toBeLessThanOrEqual(12);
    }
  });

  it("gives every badge a unique center motif", () => {
    const motifs = new Set(BADGE_DEFINITIONS.map((b) => b.motif));
    expect(motifs.size).toBe(50);
  });
});

describe("computeBadgeMetrics", () => {
  it("counts distinct closed issues and ignores duplicate close events", () => {
    const raw = emptyRaw("u1");
    const createdAt = new Date("2026-12-20T03:00:00Z"); // 10:00 VN
    raw.changeEvents = [
      {
        issueId: 10,
        field: "STATUS",
        oldValue: "OPEN",
        newValue: "CLOSED",
        createdAt: new Date("2026-12-20T03:30:00Z"), // 30m later
        issue: {
          authorId: "u1",
          priority: "HIGH",
          createdAt,
          dueDate: new Date("2026-12-20T00:00:00Z"),
        },
      },
      {
        issueId: 10,
        field: "STATUS",
        oldValue: "OPEN",
        newValue: "CLOSED",
        createdAt: new Date("2026-12-20T04:00:00Z"),
        issue: {
          authorId: "u1",
          priority: "HIGH",
          createdAt,
          dueDate: new Date("2026-12-20T00:00:00Z"),
        },
      },
    ];
    raw.reopenedIssueIds = [10];

    const m = computeBadgeMetrics(raw);
    expect(m.closedIssues).toBe(1);
    expect(m.selfResolved).toBe(1);
    expect(m.closedHigh).toBe(1);
    expect(m.closedLow).toBe(0);
    expect(m.quickCloses).toBe(1);
    expect(m.sameDayCloses).toBe(1);
    expect(m.closedOnTime).toBe(1);
    expect(m.reopenRescues).toBe(1);
    expect(m.maxClosedInDay).toBe(1);
  });

  it("tracks max closed issues in a single Vietnam day and late closes", () => {
    const raw = emptyRaw("u1");
    const makeClose = (issueId: number, closedIso: string, dueIso: string) => ({
      issueId,
      field: "STATUS" as const,
      oldValue: "IN_PROGRESS",
      newValue: "CLOSED",
      createdAt: new Date(closedIso),
      issue: {
        authorId: "u2",
        priority: "LOW" as const,
        createdAt: new Date("2026-12-01T00:00:00Z"),
        dueDate: new Date(dueIso),
      },
    });
    // All 3 fall on 2026-12-21 in Vietnam (UTC+7): 00:30, 12:00, 23:30 VN.
    raw.changeEvents = [
      makeClose(1, "2026-12-20T17:30:00Z", "2026-12-21T00:00:00Z"),
      makeClose(2, "2026-12-21T05:00:00Z", "2026-12-20T00:00:00Z"), // late
      makeClose(3, "2026-12-21T16:30:00Z", "2026-12-22T00:00:00Z"),
    ];

    const m = computeBadgeMetrics(raw);
    expect(m.closedIssues).toBe(3);
    expect(m.closedLow).toBe(3);
    expect(m.maxClosedInDay).toBe(3);
    expect(m.closedOnTime).toBe(2);
    expect(m.selfResolved).toBe(0);
  });

  it("computes Vietnam-time Night Owl, Early Bird, and consecutive streaks", () => {
    // 2026-12-20T16:30:00Z = 2026-12-20 23:30 VN (night)
    // 2026-12-21T22:15:00Z = 2026-12-22 05:15 VN (early)
    expect(vnHour(new Date("2026-12-20T16:30:00Z"))).toBe(23);
    expect(vnHour(new Date("2026-12-21T22:15:00Z"))).toBe(5);

    const raw = emptyRaw("u1");
    raw.createdIssues = [
      { createdAt: new Date("2026-12-20T16:30:00Z") }, // Dec 20 VN, night
      { createdAt: new Date("2026-12-21T05:00:00Z") }, // Dec 21 VN
      { createdAt: new Date("2026-12-21T22:15:00Z") }, // Dec 22 VN, early
    ];
    raw.comments = [
      { createdAt: new Date("2026-12-22T05:00:00Z"), parentId: null },
      { createdAt: new Date("2026-12-29T05:00:00Z"), parentId: 1 }, // next week
    ];
    raw.reactionsCount = 4;
    raw.mentionsSentCount = 2;
    raw.mentionsReceivedCount = 3;
    raw.groupsCreatedCount = 1;
    raw.groupMembershipsCount = 3;
    raw.acceptedInvitesCount = 2;
    raw.readyAttachmentsCount = 5;
    raw.hasUsedApiToken = true;

    const m = computeBadgeMetrics(raw);
    expect(m.nightActions).toBe(1);
    expect(m.earlyActions).toBe(1);
    expect(m.longestDayStreak).toBe(3);
    // Dec 20 (Sun) -> Dec 21-22 (Mon-Tue) -> Dec 29 (next Tue) = 3 consecutive weeks.
    expect(m.longestWeekStreak).toBe(3);
    expect(m.comments).toBe(2);
    expect(m.replies).toBe(1);
    expect(m.reactions).toBe(4);
    expect(m.mentionsSent).toBe(2);
    expect(m.mentionsReceived).toBe(3);
    expect(m.groupsCreated).toBe(1);
    expect(m.groupMemberships).toBe(3);
    expect(m.acceptedInvites).toBe(2);
    expect(m.readyAttachments).toBe(5);
    expect(m.cliUsed).toBe(1);
  });

  it("tracks edit fields and ignores null dueDate clears", () => {
    const raw = emptyRaw("u1");
    const issue = {
      authorId: "u1",
      priority: "MEDIUM" as const,
      createdAt: new Date("2026-12-20T00:00:00Z"),
      dueDate: null,
    };
    raw.changeEvents = [
      { issueId: 1, field: "TITLE", oldValue: "a", newValue: "b", createdAt: new Date(), issue },
      { issueId: 1, field: "DESCRIPTION", oldValue: null, newValue: null, createdAt: new Date(), issue },
      { issueId: 1, field: "DUE_DATE", oldValue: null, newValue: "2026-12-25", createdAt: new Date(), issue },
      { issueId: 1, field: "DUE_DATE", oldValue: "2026-12-25", newValue: null, createdAt: new Date(), issue },
      { issueId: 1, field: "PRIORITY", oldValue: "LOW", newValue: "HIGH", createdAt: new Date(), issue },
      { issueId: 1, field: "ASSIGNEE", oldValue: null, newValue: "u2", createdAt: new Date(), issue },
      { issueId: 1, field: "STATUS", oldValue: "OPEN", newValue: "IN_PROGRESS", createdAt: new Date(), issue },
    ];

    const m = computeBadgeMetrics(raw);
    expect(m.titleEdits).toBe(1);
    expect(m.descriptionEdits).toBe(1);
    expect(m.dueDateSets).toBe(1);
    expect(m.priorityEdits).toBe(1);
    expect(m.assigneeEdits).toBe(1);
    expect(m.inProgressMoves).toBe(1);
  });
});

describe("evaluateBadges", () => {
  it("reports earned counts, category totals, and excludes secrets from nextUp", () => {
    const raw = emptyRaw("u1");
    raw.createdIssues = [{ createdAt: new Date("2026-12-20T03:00:00Z") }];
    raw.hasUsedApiToken = true;

    const report = evaluateBadges(computeBadgeMetrics(raw));
    expect(report.totalCount).toBe(50);
    expect(report.unlockedCount).toBe(2); // first-spark, terminal-pilot
    expect(report.percent).toBe(4);
    expect(report.categories.reduce((acc, c) => acc + c.total, 0)).toBe(50);
    expect(report.nextUp).toHaveLength(3);
    expect(report.nextUp.every((b) => !b.unlocked && !b.secret)).toBe(true);
  });

  it("maps unlocked counts to avatar frame tiers accurately", () => {
    expect(getAvatarFrameTier(0).id).toBe("starter");
    expect(getAvatarFrameTier(4).id).toBe("starter");
    expect(getAvatarFrameTier(5).id).toBe("bronze");
    expect(getAvatarFrameTier(14).id).toBe("bronze");
    expect(getAvatarFrameTier(15).id).toBe("silver");
    expect(getAvatarFrameTier(29).id).toBe("silver");
    expect(getAvatarFrameTier(30).id).toBe("amber");
    expect(getAvatarFrameTier(44).id).toBe("amber");
    expect(getAvatarFrameTier(45).id).toBe("legend");
    expect(getAvatarFrameTier(50).id).toBe("legend");
  });

  it("picks top showcase badges by sparkles then target", () => {
    const raw = emptyRaw("u1");
    raw.createdIssues = Array.from({ length: 50 }, () => ({
      createdAt: new Date("2026-12-20T03:00:00Z"),
    }));
    raw.hasUsedApiToken = true;

    const report = evaluateBadges(computeBadgeMetrics(raw));
    const top = pickTopBadges(report);
    expect(top).toHaveLength(3);
    expect(top[0].id).toBe("master-planner"); // 3 sparkles, target 50

    const summary = summarizeBadges("u1", report);
    expect(summary.tier.id).toBe("bronze"); // 5 unlocked (4 creation + terminal-pilot)
    expect(summary.unlockedCount).toBe(5);
    expect(summary.topBadges).toHaveLength(3);
  });
});
