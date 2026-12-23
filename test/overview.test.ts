import type { Group, Priority, Status, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { countIssues, getOverview, totalOf } from "@/lib/overview";
import prisma from "@/prisma/client";
import { createGroup, createUser, resetDb } from "./helpers";

let ana: User, ben: User;
let shared: Group, foreign: Group;

const addIssue = (
  group: Group,
  status: Status,
  { assignee, priority }: { assignee?: User; priority?: Priority } = {}
) =>
  prisma.issue.create({
    data: {
      title: `${status} ${priority ?? ""}`.trim(),
      description: "Steps to reproduce",
      groupId: group.id,
      authorId: ben.id,
      assignedToUserId: assignee?.id,
      status,
      priority,
    },
  });

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  shared = await createGroup(ben, [ana]);
  foreign = await createGroup(ben);
});

it("countIssues counts one group, with 0 for a status nobody uses", async () => {
  await addIssue(shared, "OPEN");
  await addIssue(shared, "OPEN");
  await addIssue(shared, "CLOSED");
  await addIssue(foreign, "IN_PROGRESS");
  const counts = await countIssues(shared.id);
  expect(counts).toEqual({ OPEN: 2, IN_PROGRESS: 0, CLOSED: 1 });
  expect(totalOf(counts)).toBe(3);
});

describe("getOverview", () => {
  it("adds up the caller's groups and leaves out other groups", async () => {
    const empty = await createGroup(ana);
    await addIssue(shared, "OPEN");
    await addIssue(shared, "IN_PROGRESS");
    await addIssue(foreign, "OPEN");
    const overview = await getOverview(ana.id);
    expect(overview.counts).toEqual({ OPEN: 1, IN_PROGRESS: 1, CLOSED: 0 });
    expect(overview.groups).toMatchObject([
      {
        id: shared.id,
        memberCount: 2,
        counts: { OPEN: 1, IN_PROGRESS: 1, CLOSED: 0 },
      },
      {
        id: empty.id,
        memberCount: 1,
        counts: { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 },
      },
    ]);
  });

  it("lists the caller's unfinished issues, high priority first", async () => {
    await addIssue(shared, "OPEN", { assignee: ana, priority: "LOW" });
    await addIssue(shared, "IN_PROGRESS", { assignee: ana, priority: "HIGH" });
    await addIssue(shared, "CLOSED", { assignee: ana });
    await addIssue(shared, "OPEN", { assignee: ben });
    await addIssue(foreign, "OPEN", { assignee: ana });
    const { assigned, assignedCount } = await getOverview(ana.id);
    expect(assigned).toMatchObject([
      { title: "IN_PROGRESS HIGH", groupName: shared.name },
      { title: "OPEN LOW", groupName: shared.name },
    ]);
    expect(assignedCount).toBe(2);
  });

  it("lists at most 10 issues but counts all of them", async () => {
    for (let i = 0; i < 11; i++) {
      await addIssue(shared, "OPEN", { assignee: ana });
    }
    const { assigned, assignedCount } = await getOverview(ana.id);
    expect(assigned).toHaveLength(10);
    expect(assignedCount).toBe(11);
  });

  it("is empty for someone without groups", async () => {
    const cat = await createUser("cat");
    expect(await getOverview(cat.id)).toEqual({
      counts: { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 },
      groups: [],
      assigned: [],
      assignedCount: 0,
    });
  });
});
