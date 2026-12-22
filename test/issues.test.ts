import type { Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/issue/[id]/route";
import { POST } from "@/app/api/issue/route";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let owner: User, author: User, assignee: User, member: User, outsider: User;
let group: Group, issue: Issue;

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  author = await createUser("author");
  assignee = await createUser("assignee");
  member = await createUser("member");
  outsider = await createUser("outsider");
  group = await createGroup(owner, [author, assignee, member]);
  issue = await createIssue({ group, author, assignee });
});

const reload = () => prisma.issue.findUnique({ where: { id: issue.id } });

describe("POST /api/issue", () => {
  const post = (change: object = {}) =>
    call(POST, {
      body: {
        title: "Crash on save",
        description: "It crashes",
        priority: "HIGH",
        groupId: group.id,
        ...change,
      },
    });

  it("creates an issue by the caller and one notification", async () => {
    signInAs(member);
    const { status, json } = await post();
    expect(status).toBe(201);
    expect(json.issue).toMatchObject({
      title: "Crash on save",
      authorId: member.id,
      groupId: group.id,
      status: "OPEN",
    });
    expect(
      await prisma.issueNoti.findMany({ where: { issueId: json.issue.id } })
    ).toMatchObject([
      { action: "CREATE", content: "Crash on save", userId: member.id },
    ]);
  });

  it("stops outsiders", async () => {
    signInAs(outsider);
    expect((await post()).status).toBe(404);
    expect(await prisma.issue.count()).toBe(1);
  });

  it.each([
    ["a blank title", { title: "  " }],
    ["a blank description", { description: " \n " }],
    ["an unknown priority", { priority: "URGENT" }],
    ["a missing group", { groupId: undefined }],
  ])("rejects %s", async (_, change) => {
    signInAs(member);
    expect((await post(change)).status).toBe(400);
    expect(await prisma.issue.count()).toBe(1);
  });
});

describe("PATCH /api/issue/[id]", () => {
  const patch = (body: object) =>
    call(PATCH, { params: { id: String(issue.id) }, body });

  it("lets the assignee change the status", async () => {
    signInAs(assignee);
    const { status, json } = await patch({ status: "CLOSED" });
    expect(status).toBe(200);
    expect(json.issue.status).toBe("CLOSED");
  });

  it("stops other members and outsiders", async () => {
    signInAs(member);
    expect((await patch({ status: "CLOSED" })).status).toBe(403);
    signInAs(outsider);
    expect((await patch({ status: "CLOSED" })).status).toBe(404);
    expect((await reload())?.status).toBe("OPEN");
  });

  it.each([
    ["an unknown status", { status: "DONE" }],
    ["a blank title", { title: " " }],
  ])("rejects %s", async (_, body) => {
    signInAs(author);
    expect((await patch(body)).status).toBe(400);
  });

  it("rejects NUL characters", async () => {
    signInAs(author);
    expect(await patch({ title: "a\u0000b" })).toEqual({
      status: 400,
      json: { error: "Text contains an invalid character" },
    });
  });

  it("lets the author assign a member, or nobody", async () => {
    signInAs(author);
    expect((await patch({ assignedToUserId: member.id })).status).toBe(200);
    expect((await reload())?.assignedToUserId).toBe(member.id);
    expect((await patch({ assignedToUserId: null })).status).toBe(200);
    expect((await reload())?.assignedToUserId).toBeNull();
  });

  it("refuses an assignee from outside the group", async () => {
    signInAs(author);
    expect(await patch({ assignedToUserId: outsider.id })).toEqual({
      status: 400,
      json: { error: "Assignee must be a group member" },
    });
  });

  it("stops the assignee from reassigning, and saves nothing else either", async () => {
    signInAs(assignee);
    expect((await patch({ assignedToUserId: null })).status).toBe(403);
    expect(
      (await patch({ title: "New title", assignedToUserId: member.id })).status
    ).toBe(403);
    expect(await reload()).toMatchObject({
      title: issue.title,
      assignedToUserId: assignee.id,
    });
  });
});

describe("DELETE /api/issue/[id]", () => {
  const remove = () => call(DELETE, { params: { id: String(issue.id) } });

  it("lets the author delete an issue that has notifications", async () => {
    await prisma.issueNoti.create({
      data: {
        action: "CREATE",
        eventKind: "ISSUE",
        content: issue.title,
        priority: issue.priority,
        status: issue.status,
        time: issue.createdAt,
        userId: author.id,
        issueId: issue.id,
      },
    });
    signInAs(author);
    expect((await remove()).status).toBe(200);
    expect(await reload()).toBeNull();
    expect(await prisma.issueNoti.count()).toBe(0);
  });

  it("answers 404 when the issue was just deleted", async () => {
    signInAs(author);
    for (let i = 0; i < 20; i++) {
      const twice = await createIssue({ group, author });
      const params = { id: String(twice.id) };
      const deletes = await Promise.all([
        call(DELETE, { params }),
        call(DELETE, { params }),
      ]);
      expect(deletes.map((r) => r.status).sort()).toEqual([200, 404]);

      const edited = await createIssue({ group, author });
      const id = String(edited.id);
      const [save, removal] = await Promise.all([
        call(PATCH, { params: { id }, body: { status: "CLOSED" } }),
        call(DELETE, { params: { id } }),
      ]);
      expect([200, 404]).toContain(save.status);
      expect(removal.status).toBe(200);
    }
  });

  it("stops the assignee and outsiders", async () => {
    signInAs(assignee);
    expect((await remove()).status).toBe(403);
    signInAs(outsider);
    expect((await remove()).status).toBe(404);
    expect(await reload()).not.toBeNull();
  });
});
