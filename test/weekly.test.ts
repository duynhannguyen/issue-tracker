import type { Group, Status, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { getWeekly, weekStartOf } from "@/lib/weekly";
import prisma from "@/prisma/client";
import { createGroup, createUser, resetDb } from "./helpers";

let ana: User, ben: User;
let group: Group, foreign: Group;

// Wednesday. Its week starts on Monday 2026-03-09.
const NOW = new Date("2026-03-11T05:00:00Z");
const at = (iso: string) => new Date(`${iso}T05:00:00Z`);

type Options = {
  status?: Status;
  assignee?: User | null;
  inGroup?: Group;
  created?: Date;
  closed?: Date[];
  assigned?: Date;
};

const addIssue = (title: string, o: Options = {}) => {
  const assignee = o.assignee === undefined ? ana : o.assignee;
  return prisma.issue.create({
    data: {
      title,
      description: "Steps to reproduce",
      groupId: (o.inGroup ?? group).id,
      authorId: ben.id,
      assignedToUserId: assignee?.id ?? null,
      status: o.status ?? "OPEN",
      createdAt: o.created ?? at("2026-01-05"),
      updatedAt: o.created ?? at("2026-01-05"),
      changes: {
        create: [
          ...(o.closed ?? []).map((createdAt) => ({
            actorId: ben.id,
            field: "STATUS" as const,
            oldValue: "OPEN",
            newValue: "CLOSED",
            createdAt,
          })),
          ...(o.assigned
            ? [
                {
                  actorId: ben.id,
                  field: "ASSIGNEE" as const,
                  newValue: assignee?.id,
                  createdAt: o.assigned,
                },
              ]
            : []),
        ],
      },
    },
  });
};

const done = (title: string, ...closed: Date[]) =>
  addIssue(title, { status: "CLOSED", closed });

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  group = await createGroup(ben, [ana]);
  foreign = await createGroup(ben);
});

it("starts a week on Monday, Vietnam time", () => {
  // Sunday 17:00 UTC is already Monday 00:00 in Vietnam.
  expect(weekStartOf(new Date("2026-03-08T16:59:59Z"))).toBe("2026-03-02");
  expect(weekStartOf(new Date("2026-03-08T17:00:00Z"))).toBe("2026-03-09");
});

describe("getWeekly", () => {
  it("counts by the last status, so a reopened issue is not done", async () => {
    await done("This week", at("2026-03-10"));
    await done("Closed twice", at("2026-03-02"), at("2026-03-09"));
    await addIssue("Reopened", { closed: [at("2026-03-10")] });
    await done("Last week", at("2026-03-04"));

    const week = await getWeekly(ana.id, undefined, NOW);
    expect(week.done.map((i) => i.title)).toEqual([
      "This week",
      "Closed twice",
    ]);
    expect(week.previousDone).toBe(1);
  });

  it("leaves out other people's issues and groups the user is not in", async () => {
    await addIssue("Bens", {
      assignee: ben,
      status: "CLOSED",
      closed: [at("2026-03-10")],
    });
    await addIssue("Foreign", {
      inGroup: foreign,
      status: "CLOSED",
      closed: [at("2026-03-10")],
    });
    expect((await getWeekly(ana.id, undefined, NOW)).done).toEqual([]);
  });

  it("uses the last update for a closed issue with no history", async () => {
    await addIssue("Old", { status: "CLOSED", created: at("2026-03-10") });
    expect((await getWeekly(ana.id, undefined, NOW)).done).toHaveLength(1);
  });

  it("counts new, in progress and not started", async () => {
    await addIssue("Created this week", { created: at("2026-03-09") });
    await addIssue("Given this week", {
      status: "IN_PROGRESS",
      assigned: at("2026-03-10"),
    });
    await addIssue("Old one");

    const week = await getWeekly(ana.id, undefined, NOW);
    expect(week.newlyAssigned).toBe(2);
    expect(week.current).toEqual({ inProgress: 1, notStarted: 2 });
  });

  it("shows a past week without the current numbers", async () => {
    await done("Last week", at("2026-03-04"));
    const week = await getWeekly(ana.id, "2026-03-02", NOW);
    expect(week.start).toBe("2026-03-02");
    expect(week.done).toHaveLength(1);
    expect(week.current).toBeNull();
    expect(week.next).toBe("2026-03-09");
  });

  it("falls back to the current week for a bad or future week", async () => {
    for (const raw of ["nope", "2026-03-10", "2026-03-16", "0001-01-01"]) {
      const week = await getWeekly(ana.id, raw, NOW);
      expect(week.start, raw).toBe("2026-03-09");
      expect(week.next).toBeNull();
    }
  });

  it("draws 8 weeks and keeps a streak before this week's first task", async () => {
    await done("a", at("2026-03-04"));
    await done("b", at("2026-02-25"));
    await done("c", at("2026-02-11"));

    const week = await getWeekly(ana.id, undefined, NOW);
    expect(week.chart.map((w) => w.done)).toEqual([0, 0, 0, 1, 0, 1, 1, 0]);
    expect(week.chart.at(-1)!.start).toBe("2026-03-09");
    expect(week.streak).toBe(2);

    await done("d", at("2026-03-10"));
    expect((await getWeekly(ana.id, undefined, NOW)).streak).toBe(3);
    // A past week with nothing done has no streak.
    expect((await getWeekly(ana.id, "2026-02-16", NOW)).streak).toBe(0);
  });
});
