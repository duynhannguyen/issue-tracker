import type { Group, Status, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { issueWhere } from "@/lib/issueQuery";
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
