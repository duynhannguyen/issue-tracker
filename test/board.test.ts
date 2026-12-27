import type { Group, Priority, Status, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import {
  assignIssue,
  BOARD_LIMIT,
  type BoardColumn,
  type BoardIssue,
  changePriority,
  compareBoardIssues,
  getBoard,
  moveIssue,
} from "@/lib/board";
import { STATUSES } from "@/lib/labels";
import { parseIsoDate } from "@/lib/dueDate";
import prisma from "@/prisma/client";
import { createGroup, createUser, resetDb } from "./helpers";

const card = (
  id: number,
  status: Status,
  priority: Priority = "MEDIUM"
): BoardIssue => ({
  id,
  title: `Issue ${id}`,
  status,
  priority,
  canMove: true,
  canAssign: true,
  assignedToUserId: null,
  assignee: null,
  dueDate: null,
  labels: [],
});

const columns = (): BoardColumn[] => [
  { status: "OPEN", issues: [card(5, "OPEN", "HIGH"), card(2, "OPEN")], total: 2 },
  { status: "IN_PROGRESS", issues: [card(4, "IN_PROGRESS")], total: 7 },
  { status: "CLOSED", issues: [], total: 0 },
];

describe("compareBoardIssues", () => {
  it("puts High first, then the newest", () => {
    const sorted = [
      card(1, "OPEN", "LOW"),
      card(2, "OPEN", "HIGH"),
      card(3, "OPEN", "MEDIUM"),
      card(4, "OPEN", "HIGH"),
    ].sort(compareBoardIssues);
    expect(sorted.map((c) => c.id)).toEqual([4, 2, 3, 1]);
  });
});

describe("moveIssue", () => {
  it("moves the card, sets its status and keeps the column order", () => {
    const moved = moveIssue(columns(), 5, "IN_PROGRESS");
    expect(moved[0].issues.map((c) => c.id)).toEqual([2]);
    expect(moved[1].issues.map((c) => [c.id, c.status])).toEqual([
      [5, "IN_PROGRESS"],
      [4, "IN_PROGRESS"],
    ]);
  });

  it("changes the totals of both columns", () => {
    const moved = moveIssue(columns(), 5, "IN_PROGRESS");
    expect(moved.map((c) => c.total)).toEqual([1, 8, 0]);
  });

  it("returns the same columns for the same status or an unknown card", () => {
    const before = columns();
    expect(moveIssue(before, 5, "OPEN")).toBe(before);
    expect(moveIssue(before, 99, "CLOSED")).toBe(before);
  });

  it("does not change its input", () => {
    const before = columns();
    moveIssue(before, 5, "CLOSED");
    expect(before).toEqual(columns());
  });
});

describe("assignIssue", () => {
  const assignee = { name: "Ben", email: "ben@test.dev", image: null };

  it("updates the assignee on the matching card without changing other columns", () => {
    const before = columns();
    const updated = assignIssue(before, 5, "u-ben", assignee);
    expect(updated[0].issues[0]).toMatchObject({
      id: 5,
      assignedToUserId: "u-ben",
      assignee,
    });
    expect(updated[0].issues[1].assignedToUserId).toBeNull();
    expect(updated[1]).toBe(before[1]);
    expect(before[0].issues[0].assignedToUserId).toBeNull();
  });

  it("unassigns a card and preserves column totals", () => {
    const assigned = assignIssue(columns(), 5, "u-ben", assignee);
    const cleared = assignIssue(assigned, 5, null, null);
    expect(cleared[0].issues[0]).toMatchObject({
      assignedToUserId: null,
      assignee: null,
    });
    expect(cleared.map((c) => c.total)).toEqual([2, 7, 0]);
  });

  it("returns the same columns when unchanged or unknown", () => {
    const before = columns();
    expect(assignIssue(before, 5, null, null)).toBe(before);
    expect(assignIssue(before, 99, "u-ben", assignee)).toBe(before);
  });
});

describe("changePriority", () => {
  it("updates the priority and re-sorts the column without changing others", () => {
    const before = columns();
    const updated = changePriority(before, 2, "HIGH");
    expect(updated[0].issues.map((c) => [c.id, c.priority])).toEqual([
      [5, "HIGH"],
      [2, "HIGH"],
    ]);
    const lowered = changePriority(before, 5, "LOW");
    expect(lowered[0].issues.map((c) => [c.id, c.priority])).toEqual([
      [2, "MEDIUM"],
      [5, "LOW"],
    ]);
    expect(lowered[1]).toBe(before[1]);
    expect(before[0].issues[0].priority).toBe("HIGH");
  });

  it("returns the same columns when unchanged or unknown", () => {
    const before = columns();
    expect(changePriority(before, 5, "HIGH")).toBe(before);
    expect(changePriority(before, 99, "LOW")).toBe(before);
  });
});

describe("getBoard", () => {
  let owner: User, member: User, other: User;
  let group: Group, elsewhere: Group;

  const add = (
    data: {
      title?: string;
      status?: Status;
      priority?: Priority;
      author?: User;
      assignee?: User;
      description?: string;
      dueDate?: string;
      labelIds?: number[];
    } = {},
    inGroup = group
  ) =>
    prisma.issue.create({
      data: {
        title: data.title ?? "Task",
        description: data.description ?? "Steps to reproduce",
        status: data.status,
        priority: data.priority,
        groupId: inGroup.id,
        authorId: (data.author ?? owner).id,
        assignedToUserId: data.assignee?.id,
        dueDate: data.dueDate ? parseIsoDate(data.dueDate) : null,
        ...(data.labelIds && {
          labels: { create: data.labelIds.map((labelId) => ({ labelId })) },
        }),
      },
    });
  const actorOf = (user: User, role: "OWNER" | "MEMBER") => ({
    userId: user.id,
    role,
  });

  beforeEach(async () => {
    await resetDb();
    owner = await createUser("ana");
    member = await createUser("ben");
    other = await createUser("cat");
    group = await createGroup(owner, [member, other]);
    elsewhere = await createGroup(owner);
  });

  it("returns one column for each status, in order", async () => {
    await add({ status: "CLOSED" });
    await add({ status: "OPEN" });
    const board = await getBoard(group.id, actorOf(owner, "OWNER"));
    expect(board.map((c) => c.status)).toEqual([...STATUSES]);
    expect(board.map((c) => c.issues.length)).toEqual([1, 0, 1]);
    expect(board[2].issues[0].status).toBe("CLOSED");
  });

  it("orders a column by priority, then newest first", async () => {
    await add({ title: "low", priority: "LOW" });
    await add({ title: "high old", priority: "HIGH" });
    await add({ title: "medium", priority: "MEDIUM" });
    await add({ title: "high new", priority: "HIGH" });
    const [open] = await getBoard(group.id, actorOf(owner, "OWNER"));
    expect(open.issues.map((c) => c.title)).toEqual([
      "high new",
      "high old",
      "medium",
      "low",
    ]);
  });

  it("shows the true total of a column that is over the limit", async () => {
    await prisma.issue.createMany({
      data: Array.from({ length: BOARD_LIMIT + 1 }, (_, i) => ({
        title: `Open ${i}`,
        description: "Steps",
        groupId: group.id,
        authorId: owner.id,
      })),
    });
    const [open] = await getBoard(group.id, actorOf(owner, "OWNER"));
    expect(open.issues).toHaveLength(BOARD_LIMIT);
    expect(open.total).toBe(BOARD_LIMIT + 1);
  });

  it("lets the owner move every card, and a member only their own", async () => {
    await add({ title: "mine", author: member });
    await add({ title: "assigned to me", assignee: member });
    await add({ title: "not mine", author: other });
    const canMove = async (user: User, role: "OWNER" | "MEMBER") => {
      const [open] = await getBoard(group.id, actorOf(user, role));
      return Object.fromEntries(open.issues.map((c) => [c.title, c.canMove]));
    };
    expect(await canMove(owner, "OWNER")).toEqual({
      mine: true,
      "assigned to me": true,
      "not mine": true,
    });
    expect(await canMove(member, "MEMBER")).toEqual({
      mine: true,
      "assigned to me": true,
      "not mine": false,
    });
  });

  it("narrows cards and totals with a search", async () => {
    await add({ title: "Login broken" });
    await add({ title: "Crash", description: "on LOGIN" });
    await add({ title: "Other", status: "CLOSED" });
    const board = await getBoard(group.id, actorOf(owner, "OWNER"), "login");
    expect(board.map((c) => c.total)).toEqual([2, 0, 0]);
    expect(board[0].issues).toHaveLength(2);
  });

  it("gives the assignee, and never shows another group", async () => {
    await add({ assignee: member });
    await add({ title: "hidden" }, elsewhere);
    const [open] = await getBoard(group.id, actorOf(owner, "OWNER"));
    expect(open.issues).toHaveLength(1);
    expect(open.issues[0].assignedToUserId).toBe(member.id);
    expect(open.issues[0].assignee).toMatchObject({ name: "ben" });
  });

  it("lets owner assign every card, and member only cards they authored", async () => {
    await add({ title: "mine", author: member });
    await add({ title: "assigned to me", assignee: member });
    await add({ title: "not mine", author: other });
    const canAssign = async (user: User, role: "OWNER" | "MEMBER") => {
      const [open] = await getBoard(group.id, actorOf(user, role));
      return Object.fromEntries(open.issues.map((c) => [c.title, c.canAssign]));
    };
    expect(await canAssign(owner, "OWNER")).toEqual({
      mine: true,
      "assigned to me": true,
      "not mine": true,
    });
    expect(await canAssign(member, "MEMBER")).toEqual({
      mine: true,
      "assigned to me": false,
      "not mine": false,
    });
  });

  it("includes ISO dueDate and labels sorted by name ascending", async () => {
    const zebra = await prisma.label.create({
      data: { groupId: group.id, name: "zebra", color: "purple" },
    });
    const alpha = await prisma.label.create({
      data: { groupId: group.id, name: "alpha", color: "green" },
    });
    await add({
      title: "labeled",
      dueDate: "2026-12-30",
      labelIds: [zebra.id, alpha.id],
    });
    await add({ title: "plain" });

    const [open] = await getBoard(group.id, actorOf(owner, "OWNER"));
    const labeled = open.issues.find((c) => c.title === "labeled")!;
    const plain = open.issues.find((c) => c.title === "plain")!;
    expect(labeled.dueDate).toBe("2026-12-30");
    expect(labeled.labels).toEqual([
      { id: alpha.id, name: "alpha", color: "green" },
      { id: zebra.id, name: "zebra", color: "purple" },
    ]);
    expect(plain.dueDate).toBeNull();
    expect(plain.labels).toEqual([]);
  });

  it("filters columns and totals by priority, label, assignee=me, and due=overdue", async () => {
    const now = new Date("2026-12-27T12:00:00Z");
    const bug = await prisma.label.create({
      data: { groupId: group.id, name: "bug", color: "red" },
    });
    const docs = await prisma.label.create({
      data: { groupId: group.id, name: "docs", color: "blue" },
    });

    await add({
      title: "match all",
      status: "OPEN",
      priority: "HIGH",
      assignee: member,
      dueDate: "2026-12-26",
      labelIds: [bug.id],
    });
    await add({
      title: "closed overdue",
      status: "CLOSED",
      priority: "HIGH",
      assignee: member,
      dueDate: "2026-12-20",
      labelIds: [bug.id],
    });
    await add({
      title: "wrong priority",
      status: "IN_PROGRESS",
      priority: "LOW",
      assignee: member,
      dueDate: "2026-12-25",
      labelIds: [bug.id],
    });
    await add({
      title: "wrong assignee",
      status: "OPEN",
      priority: "HIGH",
      assignee: other,
      dueDate: "2026-12-24",
      labelIds: [docs.id],
    });

    const byPriority = await getBoard(
      group.id,
      actorOf(member, "MEMBER"),
      { priority: "HIGH" },
      now
    );
    expect(byPriority.map((c) => c.total)).toEqual([2, 0, 1]);

    const byLabel = await getBoard(
      group.id,
      actorOf(member, "MEMBER"),
      { label: bug.id },
      now
    );
    expect(byLabel.map((c) => c.total)).toEqual([1, 1, 1]);

    const byMe = await getBoard(
      group.id,
      actorOf(member, "MEMBER"),
      { assignee: "me" },
      now
    );
    expect(byMe.map((c) => c.total)).toEqual([1, 1, 1]);

    const byOverdue = await getBoard(
      group.id,
      actorOf(member, "MEMBER"),
      { due: "overdue" },
      now
    );
    expect(byOverdue.map((c) => c.total)).toEqual([2, 1, 0]);

    const combined = await getBoard(
      group.id,
      actorOf(member, "MEMBER"),
      { priority: "HIGH", label: bug.id, assignee: "me", due: "overdue" },
      now
    );
    expect(combined.map((c) => c.total)).toEqual([1, 0, 0]);
    expect(combined[0].issues.map((c) => c.title)).toEqual(["match all"]);
  });
});
