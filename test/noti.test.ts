import type { Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DELETE as DELETE_COMMENT,
  PATCH as EDIT_COMMENT,
} from "@/app/api/comments/[id]/route";
import { POST as POST_COMMENT } from "@/app/api/issue/[id]/comments/route";
import { PATCH as PATCH_ISSUE } from "@/app/api/issue/[id]/route";
import { POST as POST_ISSUE } from "@/app/api/issue/route";
import { GET, PATCH } from "@/app/api/noti/route";
import { createComment } from "@/lib/comments";
import { removeMember } from "@/lib/groups";
import { updateIssue } from "@/lib/issues";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let owner: User, author: User, assignee: User, commenter: User, member: User;
let group: Group, issue: Issue;

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  author = await createUser("author");
  assignee = await createUser("assignee");
  commenter = await createUser("commenter");
  member = await createUser("member");
  group = await createGroup(owner, [author, assignee, commenter, member]);
  issue = await createIssue({ group, author, assignee });
  // Written straight to the database, so it notifies nobody.
  await prisma.comment.create({
    data: { issueId: issue.id, authorId: commenter.id, body: "Same here" },
  });
});

async function comment(user: User, on: Issue = issue): Promise<number> {
  signInAs(user);
  const { json } = await call(POST_COMMENT, {
    params: { id: String(on.id) },
    body: { body: "I can reproduce this" },
  });
  return json.comment.id;
}

async function patch(user: User, body: object): Promise<void> {
  signInAs(user);
  const params = { id: String(issue.id) };
  expect((await call(PATCH_ISSUE, { params, body })).status).toBe(200);
}

/** Who got a notification since the last call, by name. */
async function told(): Promise<(string | null)[]> {
  const rows = await prisma.notification.findMany({
    include: { recipient: true },
  });
  await prisma.notification.deleteMany();
  return rows.map((row) => row.recipient.name).sort();
}

async function list(user: User) {
  signInAs(user);
  return (await call(GET)).json;
}

async function markRead(user: User, body: unknown) {
  signInAs(user);
  return call(PATCH, { body });
}

describe("who is told", () => {
  it("tells the author, the assignee and earlier commenters about a comment", async () => {
    const commentId = await comment(owner);
    expect(await prisma.notification.findMany()).toMatchObject(
      Array(3).fill({ issueId: issue.id, commentId, readAt: null })
    );
    expect(await told()).toEqual(["assignee", "author", "commenter"]);

    // The owner is an earlier commenter by now.
    await comment(author);
    expect(await told()).toEqual(["assignee", "commenter", "owner"]);
  });

  it("tells the same people about a status change", async () => {
    await patch(owner, { status: "CLOSED" });
    const change = await prisma.issueChange.findFirstOrThrow();
    expect(await prisma.notification.findMany()).toMatchObject(
      Array(3).fill({ issueId: issue.id, changeId: change.id })
    );
    expect(await told()).toEqual(["assignee", "author", "commenter"]);

    await patch(assignee, { status: "OPEN" });
    expect(await told()).toEqual(["author", "commenter"]);
  });

  it("tells the new and the previous assignee", async () => {
    await patch(owner, { assignedToUserId: member.id });
    expect(await told()).toEqual([
      "assignee",
      "author",
      "commenter",
      "member",
    ]);

    await patch(owner, { assignedToUserId: null });
    expect(await told()).toEqual(["author", "commenter", "member"]);
  });

  it("tells one person once", async () => {
    await patch(owner, { assignedToUserId: author.id });
    await prisma.comment.create({
      data: { issueId: issue.id, authorId: author.id, body: "Mine too" },
    });
    await told();

    await comment(owner);
    expect(await told()).toEqual(["author", "commenter"]);
  });

  it("stays quiet about title, description, priority, comment edits and new issues", async () => {
    await patch(owner, {
      title: "New title",
      description: "New steps",
      priority: "LOW",
    });

    const { id } = await prisma.comment.findFirstOrThrow();
    signInAs(commenter);
    const edit = { params: { id: String(id) }, body: { body: "Edited" } };
    expect((await call(EDIT_COMMENT, edit)).status).toBe(200);

    signInAs(member);
    const created = await call(POST_ISSUE, {
      body: {
        title: "Crash on save",
        description: "It crashes",
        priority: "HIGH",
        groupId: group.id,
      },
    });
    expect(created.status).toBe(201);

    expect(await prisma.notification.count()).toBe(0);
  });

  it("doesn't tell people who left the group", async () => {
    await removeMember(group.id, commenter.id, owner.id);
    await removeMember(group.id, author.id, owner.id);
    await comment(owner);
    expect(await told()).toEqual(["assignee"]);
  });

  it("removing a member doesn't notify anyone", async () => {
    await removeMember(group.id, assignee.id, owner.id);
    expect(await prisma.notification.count()).toBe(0);
  });

  it("returns each recipient once, for the live signal", async () => {
    const everyone = [assignee.id, author.id, commenter.id].sort();
    const written = await createComment({
      issueId: issue.id,
      authorId: owner.id,
      body: "Hello",
    });
    expect(written.recipients.sort()).toEqual(everyone);

    const saved = await updateIssue({
      issueId: issue.id,
      actor: { userId: owner.id, role: "OWNER" },
      changes: { status: "CLOSED", assignedToUserId: member.id },
    });
    expect(saved.recipients.sort()).toEqual([...everyone, member.id].sort());
  });
});

describe("GET /api/noti", () => {
  it("describes each kind of notification", async () => {
    await comment(owner);
    await patch(owner, { status: "CLOSED" });
    await patch(owner, { assignedToUserId: member.id });

    const about = {
      issueId: issue.id,
      issueTitle: issue.title,
      actorName: "owner",
      read: false,
      id: expect.any(Number),
      createdAt: expect.any(String),
    };
    expect(await list(author)).toEqual({
      unreadCount: 3,
      notifications: [
        {
          ...about,
          kind: "ASSIGNEE",
          assigneeName: "member",
          assignedToYou: false,
        },
        { ...about, kind: "STATUS", status: "CLOSED" },
        { ...about, kind: "COMMENT", reason: "ACTIVITY" },
      ],
    });
    expect((await list(member)).notifications).toMatchObject([
      { kind: "ASSIGNEE", assignedToYou: true },
    ]);

    await patch(owner, { assignedToUserId: null });
    expect((await list(member)).notifications[0]).toMatchObject({
      kind: "ASSIGNEE",
      assigneeName: null,
      assignedToYou: false,
    });
  });

  it("calls people without a name Someone", async () => {
    await prisma.user.updateMany({
      where: { id: { in: [owner.id, member.id] } },
      data: { name: null },
    });
    await comment(owner);
    await patch(owner, { assignedToUserId: member.id });

    expect((await list(author)).notifications).toMatchObject([
      { actorName: "Someone", assigneeName: "Someone" },
      { actorName: "Someone" },
    ]);
  });

  it("counts all unread, but lists 20", async () => {
    for (let minute = 0; minute < 25; minute++) {
      await prisma.comment.create({
        data: {
          issueId: issue.id,
          authorId: owner.id,
          body: "Again",
          notifications: {
            create: {
              recipientId: author.id,
              issueId: issue.id,
              createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
            },
          },
        },
      });
    }

    const { notifications, unreadCount } = await list(author);
    expect(unreadCount).toBe(25);
    expect(
      notifications.map((n: { createdAt: string }) =>
        new Date(n.createdAt).getUTCMinutes()
      )
    ).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
  });

  it("hides notifications after the person leaves", async () => {
    await comment(owner);
    expect((await list(author)).unreadCount).toBe(1);

    await removeMember(group.id, author.id, owner.id);
    expect(await list(author)).toEqual({ notifications: [], unreadCount: 0 });
  });

  it("drops the notification with its comment", async () => {
    const id = await comment(owner);
    expect((await list(author)).unreadCount).toBe(1);

    signInAs(owner);
    const removed = await call(DELETE_COMMENT, { params: { id: String(id) } });
    expect(removed.status).toBe(200);
    expect(await list(author)).toEqual({ notifications: [], unreadCount: 0 });
  });
});

describe("PATCH /api/noti", () => {
  it("keeps read state per person", async () => {
    await comment(owner);
    expect(await markRead(assignee, { issueId: issue.id })).toEqual({
      status: 200,
      json: {},
    });

    expect(await list(assignee)).toMatchObject({
      unreadCount: 0,
      notifications: [{ read: true }],
    });
    expect(await list(commenter)).toMatchObject({
      unreadCount: 1,
      notifications: [{ read: false }],
    });
  });

  it("marks one issue, or all, as read", async () => {
    const second = await createIssue({ group, author });
    await comment(owner);
    await comment(owner, second);
    const unread = async () => (await list(author)).unreadCount;

    await markRead(author, { issueId: issue.id });
    expect(await unread()).toBe(1);
    await markRead(author, { all: true });
    expect(await unread()).toBe(0);
  });

  it("answers the same for an issue of another group, and changes nothing", async () => {
    await comment(owner);
    await removeMember(group.id, author.id, owner.id);

    for (const issueId of [issue.id, 999999]) {
      expect(await markRead(author, { issueId })).toEqual({
        status: 200,
        json: {},
      });
    }
    expect(await markRead(author, { all: true })).toMatchObject({
      status: 200,
    });
    const hidden = await prisma.notification.findFirstOrThrow({
      where: { recipientId: author.id },
    });
    expect(hidden.readAt).toBeNull();
  });

  it("rejects a bad body and signed-out callers", async () => {
    const bad = [
      {},
      { issueId: "1" },
      { issueId: 1.5 },
      { issueId: 3000000000 },
      { all: false },
      { all: true, issueId: 1 },
    ];
    for (const body of bad) {
      expect((await markRead(author, body)).status).toBe(400);
    }

    signInAs(null);
    expect((await call(GET)).status).toBe(401);
    expect((await call(PATCH, { body: { all: true } })).status).toBe(401);
  });
});
