import type { Group, Label, Priority, Status, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { parseIsoDate } from "@/lib/dueDate";
import {
  type IssueFilter,
  issueOrderBy,
  issueWhere,
} from "@/lib/issueQuery";
import { countIssues } from "@/lib/overview";
import prisma from "@/prisma/client";
import { createGroup, createUser, resetDb } from "./helpers";

let ben: User;
let group: Group, other: Group;

const addIssue = (
  groupId: number,
  title: string,
  {
    description = "Steps to reproduce",
    status = "OPEN",
  }: { description?: string; status?: Status } = {}
) =>
  prisma.issue.create({
    data: { title, description, groupId, authorId: ben.id, status },
  });

const titlesFor = async (q: string, status?: Status) => {
  const issues = await prisma.issue.findMany({
    where: issueWhere(group.id, { q, status }),
    orderBy: { id: "asc" },
  });
  return issues.map((issue) => issue.title);
};

beforeEach(async () => {
  await resetDb();
  ben = await createUser("ben");
  group = await createGroup(ben);
  other = await createGroup(ben);
  await addIssue(group.id, "Login broken");
  await addIssue(group.id, "100% done");
  await addIssue(group.id, "a_b");
  await addIssue(group.id, "ab", { status: "CLOSED" });
  await addIssue(group.id, "Crash", { description: "Crash on LOGIN" });
  await addIssue(other.id, "Login elsewhere");
});

describe("issueWhere", () => {
  it("finds a match in the title or the description, ignoring case", async () => {
    expect(await titlesFor("login")).toEqual(["Login broken", "Crash"]);
  });

  it("never returns issues of another group", async () => {
    expect(await titlesFor("elsewhere")).toEqual([]);
  });

  it("reads % and _ as plain letters", async () => {
    expect(await titlesFor("%")).toEqual(["100% done"]);
    expect(await titlesFor("_")).toEqual(["a_b"]);
  });

  it("reads a backslash as a plain letter", async () => {
    expect(await titlesFor("a\\")).toEqual([]);
  });

  it("also filters by status", async () => {
    expect(await titlesFor("a", "CLOSED")).toEqual(["ab"]);
  });

  it("without a search it returns the whole group", async () => {
    const all = await prisma.issue.count({ where: issueWhere(group.id, {}) });
    expect(all).toBe(5);
  });
});

describe("countIssues with a search", () => {
  it("counts only the matches, for each status", async () => {
    expect(await countIssues(group.id, "login")).toEqual({
      OPEN: 2,
      IN_PROGRESS: 0,
      CLOSED: 0,
    });
    expect(await countIssues(group.id)).toEqual({
      OPEN: 4,
      IN_PROGRESS: 0,
      CLOSED: 1,
    });
  });
});

describe("advanced filters and due-date sorting", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  let ana: User;
  let advGroup: Group;
  let bugLabel: Label;
  let uxLabel: Label;

  const seed = (
    title: string,
    opts: {
      description?: string;
      status?: Status;
      priority?: Priority;
      assignee?: User;
      dueDate?: string;
      labels?: Label[];
    } = {}
  ) =>
    prisma.issue.create({
      data: {
        title,
        description: opts.description ?? "Steps to reproduce",
        groupId: advGroup.id,
        authorId: ben.id,
        status: opts.status ?? "OPEN",
        priority: opts.priority ?? "MEDIUM",
        assignedToUserId: opts.assignee?.id ?? null,
        dueDate: opts.dueDate ? parseIsoDate(opts.dueDate) : null,
        ...(opts.labels && {
          labels: { create: opts.labels.map((label) => ({ labelId: label.id })) },
        }),
      },
    });

  const matchingTitles = async (
    filter: IssueFilter,
    ctx: { currentUserId?: string; now?: Date } = { currentUserId: ana.id, now }
  ) => {
    const rows = await prisma.issue.findMany({
      where: issueWhere(advGroup.id, filter, ctx),
      orderBy: { id: "asc" },
    });
    return rows.map((row) => row.title);
  };

  beforeEach(async () => {
    ana = await createUser("ana");
    advGroup = await createGroup(ben, [ana]);
    bugLabel = await prisma.label.create({
      data: { groupId: advGroup.id, name: "bug", color: "red" },
    });
    uxLabel = await prisma.label.create({
      data: { groupId: advGroup.id, name: "ux", color: "blue" },
    });

    await seed("overdue open high", {
      status: "OPEN",
      priority: "HIGH",
      assignee: ana,
      dueDate: "2026-12-26",
      labels: [bugLabel],
    });
    await seed("overdue progress high", {
      status: "IN_PROGRESS",
      priority: "HIGH",
      assignee: ben,
      dueDate: "2026-12-20",
      labels: [bugLabel, uxLabel],
    });
    await seed("overdue closed high", {
      status: "CLOSED",
      priority: "HIGH",
      assignee: ana,
      dueDate: "2026-12-25",
      labels: [bugLabel],
    });
    await seed("due today", {
      status: "OPEN",
      priority: "MEDIUM",
      assignee: ana,
      dueDate: "2026-12-27",
      labels: [uxLabel],
    });
    await seed("due plus 3", {
      status: "IN_PROGRESS",
      priority: "LOW",
      dueDate: "2026-12-30",
    });
    await seed("due plus 3 closed", {
      status: "CLOSED",
      priority: "MEDIUM",
      dueDate: "2026-12-30",
    });
    await seed("due plus 4", {
      status: "OPEN",
      priority: "LOW",
      dueDate: "2026-12-31",
    });
    await seed("undated open", {
      status: "OPEN",
      priority: "MEDIUM",
    });
    await seed("undated closed", {
      status: "CLOSED",
      priority: "LOW",
      assignee: ben,
    });
  });

  it("filters by priority", async () => {
    expect(await matchingTitles({ priority: "HIGH" })).toEqual([
      "overdue open high",
      "overdue progress high",
      "overdue closed high",
    ]);
  });

  it("filters by assignee: me, unassigned, and specific user id", async () => {
    expect(await matchingTitles({ assignee: "me" })).toEqual([
      "overdue open high",
      "overdue closed high",
      "due today",
    ]);
    expect(await matchingTitles({ assignee: "me" }, { now })).toEqual([]);
    expect(await matchingTitles({ assignee: "unassigned" })).toEqual([
      "due plus 3",
      "due plus 3 closed",
      "due plus 4",
      "undated open",
    ]);
    expect(await matchingTitles({ assignee: ben.id })).toEqual([
      "overdue progress high",
      "undated closed",
    ]);
  });

  it("filters by label id", async () => {
    expect(await matchingTitles({ label: bugLabel.id })).toEqual([
      "overdue open high",
      "overdue progress high",
      "overdue closed high",
    ]);
    expect(await matchingTitles({ label: uxLabel.id })).toEqual([
      "overdue progress high",
      "due today",
    ]);
  });

  it("filters due overdue, soon (today through +3d inclusive), and none", async () => {
    expect(await matchingTitles({ due: "overdue" })).toEqual([
      "overdue open high",
      "overdue progress high",
    ]);
    expect(await matchingTitles({ due: "soon" })).toEqual([
      "due today",
      "due plus 3",
    ]);
    expect(await matchingTitles({ due: "none" })).toEqual([
      "undated open",
      "undated closed",
    ]);
  });

  it("combines status and due with AND so CLOSED + overdue/soon return zero matches", async () => {
    expect(
      await matchingTitles({ status: "CLOSED", due: "overdue" })
    ).toEqual([]);
    expect(await matchingTitles({ status: "CLOSED", due: "soon" })).toEqual([]);
    expect(
      await matchingTitles({
        status: "IN_PROGRESS",
        priority: "HIGH",
        label: bugLabel.id,
        due: "overdue",
        q: "progress",
      })
    ).toEqual(["overdue progress high"]);
  });

  it("issueOrderBy keeps undated issues last for both asc and desc", async () => {
    const asc = await prisma.issue.findMany({
      where: issueWhere(advGroup.id, {}),
      orderBy: issueOrderBy("dueDate", "asc"),
      select: { title: true },
    });
    expect(asc.map((i) => i.title)).toEqual([
      "overdue progress high",
      "overdue closed high",
      "overdue open high",
      "due today",
      "due plus 3 closed",
      "due plus 3",
      "due plus 4",
      "undated closed",
      "undated open",
    ]);

    const desc = await prisma.issue.findMany({
      where: issueWhere(advGroup.id, {}),
      orderBy: issueOrderBy("dueDate", "desc"),
      select: { title: true },
    });
    expect(desc.map((i) => i.title)).toEqual([
      "due plus 4",
      "due plus 3 closed",
      "due plus 3",
      "due today",
      "overdue open high",
      "overdue closed high",
      "overdue progress high",
      "undated closed",
      "undated open",
    ]);
  });

  it("countIssues accepts structured filters and context", async () => {
    expect(
      await countIssues(
        advGroup.id,
        { priority: "HIGH", due: "overdue" },
        { currentUserId: ana.id, now }
      )
    ).toEqual({ OPEN: 1, IN_PROGRESS: 1, CLOSED: 0 });

    expect(
      await countIssues(
        advGroup.id,
        { assignee: "me", due: "soon" },
        { currentUserId: ana.id, now }
      )
    ).toEqual({ OPEN: 1, IN_PROGRESS: 0, CLOSED: 0 });

    expect(await countIssues(advGroup.id, { label: bugLabel.id })).toEqual({
      OPEN: 1,
      IN_PROGRESS: 1,
      CLOSED: 1,
    });
  });
});
