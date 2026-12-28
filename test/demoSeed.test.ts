import { beforeEach, describe, expect, test } from "vitest";
import { getUserBadgeSummary } from "@/lib/badges";
import {
  DEMO_EMAIL,
  DEMO_GROUP_NAME,
  DEMO_SEARCH_WORD,
} from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import {
  addDaysIso,
  DUE_SOON_DAYS,
  getDueDateState,
  toIsoDate,
  todayIsoUtc,
} from "@/lib/dueDate";
import { isLabelColor } from "@/lib/issueLabelsConstants";
import prisma from "@/prisma/client";
import { createGroup, createIssue, createUser, resetDb } from "./helpers";

beforeEach(resetDb);

async function demoGroup() {
  return prisma.group.findFirstOrThrow({ where: { name: DEMO_GROUP_NAME } });
}

describe("seedDemo", () => {
  test("seeds a full demo group", async () => {
    await seedDemo(prisma);

    const group = await demoGroup();
    const members = await prisma.groupMember.findMany({
      where: { groupId: group.id },
      include: { user: true },
    });
    expect(members).toHaveLength(3);
    expect(
      members.find((m) => m.user.email === DEMO_EMAIL)?.role
    ).toBe("OWNER");

    const issues = await prisma.issue.findMany({
      where: { groupId: group.id },
    });
    expect(issues).toHaveLength(36);
    for (const status of ["OPEN", "IN_PROGRESS", "CLOSED"] as const) {
      expect(issues.filter((i) => i.status === status)).toHaveLength(12);
    }
    const hits = issues.filter((i) =>
      i.title.toLowerCase().includes(DEMO_SEARCH_WORD)
    );
    expect(hits.length).toBeGreaterThanOrEqual(3);

    expect(await prisma.comment.count()).toBeGreaterThan(0);
    expect(await prisma.issueChange.count()).toBeGreaterThan(0);
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    expect(
      await prisma.notification.count({ where: { recipientId: demo.id } })
    ).toBe(3);
  });

  test("can run twice in a row", async () => {
    await seedDemo(prisma);
    const result = await seedDemo(prisma);

    expect(await prisma.group.count({ where: { name: DEMO_GROUP_NAME } })).toBe(
      1
    );
    expect(await prisma.issue.count()).toBe(36);
    expect(result.issueCount).toBe(36);
  });

  test("keeps the demo user id", async () => {
    await seedDemo(prisma);
    const before = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    await seedDemo(prisma);
    const after = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    expect(after.id).toBe(before.id);
  });

  test("does not touch real data", async () => {
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    const issue = await createIssue({ group, author: ana });

    await seedDemo(prisma);
    await seedDemo(prisma);

    expect(await prisma.user.findUnique({ where: { id: ana.id } })).not.toBeNull();
    expect(await prisma.group.findUnique({ where: { id: group.id } })).not.toBeNull();
    expect(await prisma.issue.findUnique({ where: { id: issue.id } })).not.toBeNull();
  });

  test("notifies only about the demo group, even next to other comments", async () => {
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    const issue = await createIssue({ group, author: ana });
    await prisma.comment.create({
      data: { issueId: issue.id, authorId: ana.id, body: "real comment" },
    });

    await seedDemo(prisma);
    await seedDemo(prisma);

    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    const notifications = await prisma.notification.findMany({
      where: { recipientId: demo.id },
      include: { issue: true },
    });
    expect(notifications).toHaveLength(3);
    expect(notifications.every((n) => n.issue.groupId !== group.id)).toBe(true);
  });

  test("removes links the demo user has to real groups and logins", async () => {
    await seedDemo(prisma);
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    const ana = await createUser("ana");
    const group = await createGroup(ana, [demo]);
    await prisma.invitation.create({
      data: {
        groupId: group.id,
        email: DEMO_EMAIL,
        invitedById: ana.id,
        expiresAt: new Date(Date.now() + 1000 * 60),
        lastSentAt: new Date(),
      },
    });
    await prisma.account.create({
      data: {
        userId: demo.id,
        type: "oauth",
        provider: "google",
        providerAccountId: "abc",
      },
    });

    await seedDemo(prisma);

    expect(
      await prisma.groupMember.count({
        where: { groupId: group.id, userId: demo.id },
      })
    ).toBe(0);
    expect(await prisma.invitation.count({ where: { email: DEMO_EMAIL } })).toBe(0);
    expect(await prisma.account.count({ where: { userId: demo.id } })).toBe(0);
    // Ana and her group are still there.
    expect(await prisma.group.findUnique({ where: { id: group.id } })).not.toBeNull();
  });

  test("a visitor adding issues during a reset cannot make it fail", async () => {
    await seedDemo(prisma);
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    let stop = false;
    const writers = Array.from({ length: 4 }, async () => {
      while (!stop) {
        const group = await prisma.group.findFirst({
          where: { name: DEMO_GROUP_NAME },
        });
        if (!group) continue;
        // Fails when the reset has just removed the group. That is fine.
        await prisma.issue
          .create({
            data: {
              title: "Spam",
              description: "x",
              groupId: group.id,
              authorId: demo.id,
            },
          })
          .catch(() => {});
      }
    });

    try {
      for (let i = 0; i < 5; i++) await seedDemo(prisma);
    } finally {
      stop = true;
      await Promise.all(writers);
    }
  });

  test("removes what a visitor added", async () => {
    await seedDemo(prisma);
    const group = await demoGroup();
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    const added = await prisma.issue.create({
      data: {
        title: "Vandal issue",
        description: "x",
        groupId: group.id,
        authorId: demo.id,
      },
    });
    await prisma.comment.create({
      data: { issueId: added.id, authorId: demo.id, body: "spam" },
    });

    await seedDemo(prisma);

    expect(await prisma.issue.count()).toBe(36);
    expect(await prisma.issue.findUnique({ where: { id: added.id } })).toBeNull();
    expect(await prisma.comment.count({ where: { body: "spam" } })).toBe(0);
  });

  test("seeds demo labels, issue labels, and mixed due dates idempotently", async () => {
    const fixedNow = new Date("2026-12-27T12:00:00.000Z");
    const todayIso = todayIsoUtc(fixedNow);
    const soonEndIso = addDaysIso(todayIso, DUE_SOON_DAYS);

    await seedDemo(prisma, fixedNow);

    const group = await demoGroup();
    const labels = await prisma.label.findMany({
      where: { groupId: group.id },
      orderBy: { name: "asc" },
    });
    expect(labels.map((l) => l.name)).toEqual([
      "Bug",
      "Docs",
      "Feature",
      "Performance",
      "Security",
      "UX",
    ]);
    expect(labels.every((l) => isLabelColor(l.color))).toBe(true);

    const issueLabelCount = await prisma.issueLabel.count({
      where: { issue: { groupId: group.id } },
    });
    expect(issueLabelCount).toBeGreaterThan(0);

    const issues = await prisma.issue.findMany({
      where: { groupId: group.id },
    });
    const overdueOpen = issues.filter(
      (i) =>
        i.status !== "CLOSED" &&
        i.dueDate !== null &&
        toIsoDate(i.dueDate)! < todayIso
    );
    const dueSoonOpen = issues.filter((i) => {
      const iso = toIsoDate(i.dueDate);
      return (
        i.status !== "CLOSED" &&
        iso !== null &&
        getDueDateState(iso, i.status, todayIso) === "soon" &&
        iso >= todayIso &&
        iso <= soonEndIso
      );
    });
    const upcoming = issues.filter((i) => {
      const iso = toIsoDate(i.dueDate);
      return iso !== null && iso > soonEndIso;
    });
    const undated = issues.filter((i) => i.dueDate === null);

    expect(overdueOpen.length).toBeGreaterThanOrEqual(1);
    expect(dueSoonOpen.length).toBeGreaterThanOrEqual(1);
    expect(upcoming.length).toBeGreaterThanOrEqual(1);
    expect(undated.length).toBeGreaterThanOrEqual(1);

    // Extra label added in the demo group cascades cleanly on re-run without duplicates.
    await prisma.label.create({
      data: { groupId: group.id, name: "Vandal", color: "gray" },
    });

    await seedDemo(prisma, fixedNow);

    const reseededGroup = await demoGroup();
    const reseededLabels = await prisma.label.findMany({
      where: { groupId: reseededGroup.id },
    });
    expect(reseededLabels).toHaveLength(6);
    expect(reseededLabels.some((l) => l.name === "Vandal")).toBe(false);
    expect(
      await prisma.issueLabel.count({
        where: { issue: { groupId: reseededGroup.id } },
      })
    ).toBe(issueLabelCount);
  });

  test("unlocks a lively showcase of badges for the demo user", async () => {
    const fixedNow = new Date("2026-12-28T12:00:00.000Z");
    await seedDemo(prisma, fixedNow);

    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    const summary = await getUserBadgeSummary(demo.id);

    expect(summary.unlockedCount).toBeGreaterThanOrEqual(15);
    expect(["silver", "amber", "legend"]).toContain(summary.tier.id);
    expect(summary.topBadges).toHaveLength(3);
  });
});
