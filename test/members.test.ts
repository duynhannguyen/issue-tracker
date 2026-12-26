import type { Group, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE } from "@/app/api/groups/[groupId]/members/[userId]/route";
import { GET } from "@/app/api/groups/[groupId]/members/route";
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

let ana: User, ben: User, cat: User, dan: User, group: Group;

beforeEach(async () => {
  await resetDb();
  [ana, ben, cat, dan] = [
    await createUser("ana"),
    await createUser("ben"),
    await createUser("cat"),
    await createUser("dan"),
  ];
  group = await createGroup(cat, [ben, ana]);
});

const remove = (user: User) =>
  call(DELETE, { params: { groupId: String(group.id), userId: user.id } });

const isMember = async (user: User) =>
  !!(await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId: user.id } },
  }));

describe("GET members", () => {
  const list = () => call(GET, { params: { groupId: String(group.id) } });

  it("shows members to a member, owner first, then by name", async () => {
    signInAs(ben);
    const { status, json } = await list();
    expect(status).toBe(200);
    expect(json.members).toEqual([
      { id: cat.id, name: "cat", email: "cat@test.dev", image: null, role: "OWNER" },
      { id: ana.id, name: "ana", email: "ana@test.dev", image: null, role: "MEMBER" },
      { id: ben.id, name: "ben", email: "ben@test.dev", image: null, role: "MEMBER" },
    ]);
  });

  it("hides the group from outsiders", async () => {
    signInAs(dan);
    expect((await list()).status).toBe(404);
  });
});

describe("DELETE member", () => {
  it("lets the owner remove someone and frees only this group's issues", async () => {
    const otherGroup = await createGroup(ben);
    const assigned = await createIssue({ group, author: cat, assignee: ben });
    const authored = await createIssue({ group, author: ben });
    const elsewhere = await createIssue({ group: otherGroup, author: ben, assignee: ben });

    signInAs(cat);
    expect((await remove(ben)).status).toBe(200);

    expect(await isMember(ben)).toBe(false);
    const issue = (id: number) =>
      prisma.issue.findUniqueOrThrow({ where: { id } });
    expect((await issue(assigned.id)).assignedToUserId).toBeNull();
    expect((await issue(authored.id)).authorId).toBe(ben.id);
    expect((await issue(elsewhere.id)).assignedToUserId).toBe(ben.id);
  });

  it("lets a member leave", async () => {
    signInAs(ben);
    expect((await remove(ben)).status).toBe(200);
    expect(await isMember(ben)).toBe(false);
  });

  it.each([
    ["the owner removes them", () => cat],
    ["they leave", () => ben],
  ])("records the freed issues when %s", async (_, actor) => {
    const issue = await createIssue({ group, author: cat, assignee: ben });
    signInAs(actor());
    expect((await remove(ben)).status).toBe(200);
    expect(await prisma.issueChange.findMany()).toMatchObject([
      {
        issueId: issue.id,
        actorId: actor().id,
        field: "ASSIGNEE",
        oldValue: ben.id,
        newValue: null,
      },
    ]);
  });

  it("never leaves an issue assigned to someone who left", async () => {
    signInAs(cat);
    for (let i = 0; i < 20; i++) {
      const issue = await createIssue({ group, author: cat });
      const [assign, removal] = await Promise.all([
        call(PATCH, {
          params: { id: String(issue.id) },
          body: { assignedToUserId: ben.id },
        }),
        remove(ben),
      ]);
      expect([200, 400]).toContain(assign.status);
      expect(removal.status).toBe(200);
      expect(
        await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } })
      ).toMatchObject({ assignedToUserId: null });
      // An assignment that got in first is in the history, and so is its undoing.
      expect(
        await prisma.issueChange.findMany({
          where: { issueId: issue.id },
          orderBy: { id: "asc" },
        })
      ).toMatchObject(
        assign.status === 200
          ? [
              { oldValue: null, newValue: ben.id },
              { oldValue: ben.id, newValue: null },
            ]
          : []
      );
      await prisma.groupMember.create({
        data: { groupId: group.id, userId: ben.id },
      });
    }
  });

  it("stops a member from removing someone else", async () => {
    signInAs(ben);
    expect((await remove(ana)).status).toBe(403);
    expect(await isMember(ana)).toBe(true);
  });

  it("keeps the owner in the group", async () => {
    signInAs(cat);
    expect((await remove(cat)).status).toBe(403);
    expect(await isMember(cat)).toBe(true);
  });

  it("answers 404 for someone who is not a member", async () => {
    signInAs(cat);
    expect((await remove(dan)).status).toBe(404);
  });

  it("answers 404 when userId contains a NUL byte", async () => {
    signInAs(cat);
    const { status } = await call(DELETE, {
      params: { groupId: String(group.id), userId: "abc\u0000def" },
    });
    expect(status).toBe(404);
  });

  it("hides the group from outsiders", async () => {
    signInAs(dan);
    expect((await remove(ben)).status).toBe(404);
    expect(await isMember(ben)).toBe(true);
  });
});
