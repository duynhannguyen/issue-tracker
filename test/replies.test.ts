import type { Comment, Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE } from "@/app/api/comments/[id]/route";
import { GET as GET_ACTIVITY } from "@/app/api/issue/[id]/activity/route";
import { POST } from "@/app/api/issue/[id]/comments/route";
import { listActivity } from "@/lib/activity";
import { MAX_REPLIES_PER_THREAD } from "@/lib/activityConstants";
import { seedDemo } from "@/lib/demoSeed";
import { formatMention } from "@/lib/mentions";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let owner: User, ben: User, cat: User, dave: User, outsider: User;
let group: Group, otherGroup: Group, issue: Issue, otherIssue: Issue;

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  ben = await createUser("ben");
  cat = await createUser("cat");
  dave = await createUser("dave");
  outsider = await createUser("outsider");
  group = await createGroup(owner, [ben, cat, dave]);
  otherGroup = await createGroup(outsider);
  issue = await createIssue({ group, author: owner });
  otherIssue = await createIssue({ group, author: owner, title: "Other issue" });
  signInAs(ben);
});

const post = (
  body: { body: string; parentId?: number },
  issueId: number | string = issue.id
) => call(POST, { params: { id: String(issueId) }, body });

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));

describe("threaded replies", () => {
  it("creates a 1-level reply and notifies root author and thread participants with REPLY", async () => {
    // owner is the issue author (not in the thread) -> gets ACTIVITY.
    // ben starts the thread; cat posts the first reply; dave replies and mentions cat.
    const rootRes = await post({ body: "Root comment" });
    expect(rootRes.status).toBe(201);
    const root = rootRes.json.comment as Comment;

    signInAs(cat);
    const firstReplyRes = await post({
      body: "First reply",
      parentId: root.id,
    });
    expect(firstReplyRes.status).toBe(201);
    const firstReply = firstReplyRes.json.comment as Comment & {
      parentId: number | null;
    };
    expect(firstReply.parentId).toBe(root.id);

    const firstReplyNotis = await prisma.notification.findMany({
      where: { commentId: firstReply.id },
    });
    const firstReasons = new Map(
      firstReplyNotis.map((n) => [n.recipientId, n.reason])
    );
    expect(firstReasons.get(ben.id)).toBe("REPLY");
    expect(firstReasons.get(owner.id)).toBe("ACTIVITY");
    expect(firstReasons.has(cat.id)).toBe(false);

    // Mentioning a thread participant (cat) keeps MENTION over REPLY; root author (ben) gets REPLY.
    // Also mention outsider to confirm mentionNames never leaks outsiders from the markdown body.
    signInAs(dave);
    const secondReplyRes = await post({
      body: `Agree ${formatMention("cat", cat.id)} ${formatMention("outsider", outsider.id)}`,
      parentId: root.id,
    });
    expect(secondReplyRes.status).toBe(201);
    const secondReply = secondReplyRes.json.comment as Comment;

    const secondReplyNotis = await prisma.notification.findMany({
      where: { commentId: secondReply.id },
    });
    const secondReasons = new Map(
      secondReplyNotis.map((n) => [n.recipientId, n.reason])
    );
    expect(secondReasons.get(ben.id)).toBe("REPLY");
    expect(secondReasons.get(cat.id)).toBe("MENTION");
    expect(secondReasons.get(owner.id)).toBe("ACTIVITY");
    expect(secondReasons.has(dave.id)).toBe(false);
    expect(secondReasons.has(outsider.id)).toBe(false);

    // Rename cat to verify reply mentionNames come from CommentMention rows + live user names.
    await prisma.user.update({
      where: { id: cat.id },
      data: { name: "Catherine" },
    });
    const activity = await listActivity({
      issueId: issue.id,
      actor: { userId: ben.id, role: "MEMBER" },
      limit: 50,
    });
    expect(activity.items).toHaveLength(1);
    const rootItem = activity.items[0];
    expect(rootItem.type).toBe("comment");
    if (rootItem.type !== "comment") throw new Error("expected comment");
    expect(rootItem.replies).toHaveLength(2);
    expect(rootItem.replies[1]).toMatchObject({
      type: "comment",
      id: secondReply.id,
      mentionNames: { [cat.id]: "Catherine" },
    });
    expect(Object.hasOwn(rootItem.replies[1].mentionNames, outsider.id)).toBe(
      false
    );
  });

  it("refuses parentId from another issue or group with 404", async () => {
    const sameGroupOtherIssueComment = await prisma.comment.create({
      data: { issueId: otherIssue.id, authorId: ben.id, body: "Other issue" },
    });
    const foreignIssue = await createIssue({
      group: otherGroup,
      author: outsider,
    });
    const foreignComment = await prisma.comment.create({
      data: {
        issueId: foreignIssue.id,
        authorId: outsider.id,
        body: "Foreign group",
      },
    });

    for (const parentId of [
      sameGroupOtherIssueComment.id,
      foreignComment.id,
      999999,
    ]) {
      expect(await post({ body: "Sneaky reply", parentId })).toEqual({
        status: 404,
        json: { error: "Not found" },
      });
    }

    const root = await prisma.comment.create({
      data: { issueId: issue.id, authorId: ben.id, body: "Root" },
    });
    signInAs(outsider);
    expect(await post({ body: "Outsider reply", parentId: root.id })).toEqual({
      status: 404,
      json: { error: "Not found" },
    });
  });

  it("refuses replying to a reply with 400", async () => {
    const root = (await post({ body: "Root" })).json.comment as Comment;
    const reply = (await post({ body: "Reply", parentId: root.id })).json
      .comment as Comment;

    expect(await post({ body: "Nested reply", parentId: reply.id })).toEqual({
      status: 400,
      json: { error: "Replies can't be nested more than one level" },
    });
  });

  it("paginates top-level comments only so replies never orphan", async () => {
    const oldRoot = await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: owner.id,
        body: "Old root",
        createdAt: at(1),
      },
    });
    const newerRoot1 = await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: ben.id,
        body: "Newer root 1",
        createdAt: at(2),
      },
    });
    const newerRoot2 = await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: cat.id,
        body: "Newer root 2",
        createdAt: at(3),
      },
    });
    // Two recent replies attached to the old root.
    const reply1 = await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: ben.id,
        body: "Reply 1",
        parentId: oldRoot.id,
        createdAt: at(10),
      },
    });
    const reply2 = await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: cat.id,
        body: "Reply 2",
        parentId: oldRoot.id,
        createdAt: at(11),
      },
    });

    const page2 = await listActivity({
      issueId: issue.id,
      actor: { userId: owner.id, role: "OWNER" },
      limit: 2,
    });
    expect(page2.hasOlder).toBe(true);
    expect(page2.items.map((item) => item.id)).toEqual([
      newerRoot1.id,
      newerRoot2.id,
    ]);
    expect(
      page2.items.every((item) => item.type === "comment" && item.replies.length === 0)
    ).toBe(true);

    const page3 = await listActivity({
      issueId: issue.id,
      actor: { userId: owner.id, role: "OWNER" },
      limit: 3,
    });
    expect(page3.hasOlder).toBe(false);
    expect(page3.items.map((item) => item.id)).toEqual([
      oldRoot.id,
      newerRoot1.id,
      newerRoot2.id,
    ]);
    const oldItem = page3.items[0];
    expect(oldItem.type).toBe("comment");
    if (oldItem.type !== "comment") throw new Error("expected comment");
    expect(oldItem.replies.map((r) => r.id)).toEqual([reply1.id, reply2.id]);

    // Verify API endpoint matches.
    const apiRes = await call(GET_ACTIVITY, {
      params: { id: String(issue.id) },
      query: "?limit=2",
    });
    expect(apiRes.status).toBe(200);
    expect(apiRes.json.items.map((i: { id: number }) => i.id)).toEqual([
      newerRoot1.id,
      newerRoot2.id,
    ]);
  });

  it("deleting a root comment cascades its replies, reactions, and mentions", async () => {
    const root = (await post({ body: "Root" })).json.comment as Comment;
    const reply = (
      await post({
        body: `Ping ${formatMention("cat", cat.id)}`,
        parentId: root.id,
      })
    ).json.comment as Comment;
    await prisma.commentReaction.create({
      data: { commentId: reply.id, userId: owner.id, emoji: "👍" },
    });

    expect(await prisma.commentMention.count({ where: { commentId: reply.id } })).toBe(1);
    expect(await prisma.commentReaction.count({ where: { commentId: reply.id } })).toBe(1);

    signInAs(owner);
    const deleted = await call(DELETE, { params: { id: String(root.id) } });
    expect(deleted).toEqual({ status: 200, json: {} });

    expect(await prisma.comment.findUnique({ where: { id: reply.id } })).toBeNull();
    expect(await prisma.commentMention.count({ where: { commentId: reply.id } })).toBe(0);
    expect(await prisma.commentReaction.count({ where: { commentId: reply.id } })).toBe(0);
  });

  it("enforces MAX_REPLIES_PER_THREAD", async () => {
    const root = (await post({ body: "Root" })).json.comment as Comment;
    await prisma.comment.createMany({
      data: Array.from({ length: MAX_REPLIES_PER_THREAD }, (_, i) => ({
        issueId: issue.id,
        authorId: ben.id,
        body: `Reply ${i + 1}`,
        parentId: root.id,
      })),
    });

    expect(await post({ body: "One too many", parentId: root.id })).toEqual({
      status: 400,
      json: { error: "This thread has reached the reply limit" },
    });
  });

  it("seedDemo creates 2 sample replies", async () => {
    await seedDemo(prisma);
    expect(
      await prisma.comment.count({ where: { parentId: { not: null } } })
    ).toBe(2);
  });
});
