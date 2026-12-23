import type { Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { PATCH } from "@/app/api/issue/[id]/route";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let ana: User, ben: User, cat: User, group: Group, issue: Issue;

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  cat = await createUser("cat");
  group = await createGroup(ana, [ben, cat]);
  issue = await createIssue({ group, author: ana, title: "A" });
  signInAs(ana);
});

const patch = (body: object) =>
  call(PATCH, { params: { id: String(issue.id) }, body });

const history = () =>
  prisma.issueChange.findMany({
    where: { issueId: issue.id },
    orderBy: { id: "asc" },
  });

const reload = () =>
  prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });

describe("issue history", () => {
  it("records each field that changed", async () => {
    const body = { title: "B", status: "CLOSED", priority: issue.priority };
    expect((await patch(body)).status).toBe(200);
    const rows = await history();
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "TITLE",
          oldValue: "A",
          newValue: "B",
          actorId: ana.id,
        }),
        expect.objectContaining({
          field: "STATUS",
          oldValue: "OPEN",
          newValue: "CLOSED",
          actorId: ana.id,
        }),
      ])
    );
  });

  it("records the assignee by id", async () => {
    await patch({ assignedToUserId: ben.id });
    await patch({ assignedToUserId: null });
    expect(await history()).toMatchObject([
      { field: "ASSIGNEE", oldValue: null, newValue: ben.id },
      { field: "ASSIGNEE", oldValue: ben.id, newValue: null },
    ]);
  });

  it("doesn't store descriptions", async () => {
    await patch({ description: "New steps" });
    expect(await history()).toMatchObject([
      { field: "DESCRIPTION", oldValue: null, newValue: null },
    ]);
    expect((await reload()).description).toBe("New steps");
  });

  it("records nothing when nothing changed", async () => {
    const { status, json } = await patch({
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      assignedToUserId: null,
    });
    expect(status).toBe(200);
    expect(json.issue).toMatchObject({ id: issue.id, title: "A" });
    expect(await history()).toEqual([]);
    expect((await reload()).updatedAt).toEqual(issue.updatedAt);
  });

  it("keeps old and new values in order when two people save at once", async () => {
    // One race doesn't always overlap, so run several.
    for (let i = 0; i < 20; i++) {
      issue = await createIssue({ group, author: ana });
      const results = await Promise.all([
        patch({ status: "IN_PROGRESS" }),
        patch({ status: "CLOSED" }),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      const [first, second] = await history();
      expect(first.oldValue).toBe("OPEN");
      expect(second.oldValue).toBe(first.newValue);
      expect((await reload()).status).toBe(second.newValue);
    }
  });

  it("records nothing when access is refused", async () => {
    signInAs(cat);
    expect((await patch({ status: "CLOSED" })).status).toBe(403);
    expect(await history()).toEqual([]);
  });
});
