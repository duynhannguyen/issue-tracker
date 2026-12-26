import type { Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { PATCH as EDIT_COMMENT } from "@/app/api/comments/[id]/route";
import { POST as POST_COMMENT } from "@/app/api/issue/[id]/comments/route";
import { GET as GET_ACTIVITY } from "@/app/api/issue/[id]/activity/route";
import { GET as GET_NOTI } from "@/app/api/noti/route";
import { listActivity } from "@/lib/activity";
import { DEMO_EMAIL } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import { notificationText } from "@/lib/labels";
import { formatMention } from "@/lib/mentions";
import { notifyInvolved, type NotificationDto } from "@/lib/notifications";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  runAfter,
  signInAs,
} from "./helpers";

let owner: User, ben: User, cat: User, outsider: User;
let group: Group, issue: Issue;

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  ben = await createUser("ben");
  cat = await createUser("cat");
  outsider = await createUser("outsider");
  group = await createGroup(owner, [ben, cat]);
  issue = await createIssue({ group, author: owner });
  signInAs(ben);
});

const postComment = (body: string) =>
  call(POST_COMMENT, { params: { id: String(issue.id) }, body: { body } });

const editComment = (id: number, body: string) =>
  call(EDIT_COMMENT, { params: { id: String(id) }, body: { body } });

describe("mention notifications", () => {
  it("mentioning a group member creates CommentMention and one MENTION notification", async () => {
    const res = await postComment(
      `Hey ${formatMention("owner", owner.id)} and ${formatMention("cat", cat.id)}`
    );
    expect(res.status).toBe(201);
    const commentId = res.json.comment.id as number;

    const mentions = await prisma.commentMention.findMany({
      where: { commentId },
      orderBy: { userId: "asc" },
    });
    expect(mentions.map((m) => m.userId)).toEqual(
      [owner.id, cat.id].sort()
    );

    const notifications = await prisma.notification.findMany({
      where: { commentId },
      orderBy: { recipientId: "asc" },
    });
    expect(notifications).toHaveLength(2);
    expect(notifications.map((n) => ({ userId: n.recipientId, reason: n.reason }))).toEqual(
      [owner.id, cat.id].sort().map((userId) => ({ userId, reason: "MENTION" }))
    );

    signInAs(owner);
    expect((await call(GET_NOTI)).json.notifications).toMatchObject([
      { kind: "COMMENT", reason: "MENTION", actorName: "ben" },
    ]);
  });

  it("mentioning an outsider is silently ignored", async () => {
    const res = await postComment(
      `cc ${formatMention("outsider", outsider.id)}`
    );
    expect(res.status).toBe(201);
    const commentId = res.json.comment.id as number;

    expect(
      await prisma.commentMention.count({
        where: { commentId, userId: outsider.id },
      })
    ).toBe(0);
    expect(
      await prisma.notification.count({
        where: { commentId, recipientId: outsider.id },
      })
    ).toBe(0);
  });

  it("self-mention creates no notification", async () => {
    const res = await postComment(`Note to ${formatMention("ben", ben.id)}`);
    expect(res.status).toBe(201);
    const commentId = res.json.comment.id as number;

    expect(
      await prisma.notification.count({
        where: { commentId, recipientId: ben.id },
      })
    ).toBe(0);
  });

  it("editing a comment notifies only newly added mentions and never re-pings existing ones", async () => {
    const created = await postComment("Initial note");
    expect(created.status).toBe(201);
    const commentId = created.json.comment.id as number;
    await runAfter();

    // First edit adds cat (who had no notification for this comment).
    const first = await editComment(
      commentId,
      `Looping in ${formatMention("cat", cat.id)}`
    );
    expect(first.status).toBe(200);
    const firstPublishes = await runAfter();
    const firstNotified = firstPublishes.flatMap((p) =>
      p.messages.filter((m) => m.event === "notified").map((m) => m.room)
    );
    expect(firstNotified).toEqual([`user:${cat.id}`]);

    const dave = await createUser("dave");
    await prisma.groupMember.create({
      data: { groupId: group.id, userId: dave.id },
    });

    // Second edit keeps cat and adds dave.
    const second = await editComment(
      commentId,
      `Looping in ${formatMention("cat", cat.id)} and ${formatMention("dave", dave.id)}`
    );
    expect(second.status).toBe(200);
    const secondPublishes = await runAfter();
    const secondNotified = secondPublishes.flatMap((p) =>
      p.messages.filter((m) => m.event === "notified").map((m) => m.room)
    );
    expect(secondNotified).toEqual([`user:${dave.id}`]);

    const catNotis = await prisma.notification.findMany({
      where: { commentId, recipientId: cat.id },
    });
    expect(catNotis).toHaveLength(1);
    expect(catNotis[0].reason).toBe("MENTION");

    const daveNotis = await prisma.notification.findMany({
      where: { commentId, recipientId: dave.id },
    });
    expect(daveNotis).toHaveLength(1);
    expect(daveNotis[0].reason).toBe("MENTION");
  });

  it("editing a comment to mention someone with an unread ACTIVITY row upgrades it without duplicate or re-ping", async () => {
    const created = await postComment("Initial note");
    const commentId = created.json.comment.id as number;
    await runAfter();

    // owner is the issue author so already got an unread ACTIVITY row.
    const before = await prisma.notification.findUniqueOrThrow({
      where: { commentId_recipientId: { commentId, recipientId: owner.id } },
    });
    expect(before.reason).toBe("ACTIVITY");

    const res = await editComment(
      commentId,
      `Ping ${formatMention("owner", owner.id)}`
    );
    expect(res.status).toBe(200);
    const publishes = await runAfter();
    const notified = publishes.flatMap((p) =>
      p.messages.filter((m) => m.event === "notified").map((m) => m.room)
    );
    expect(notified).toEqual([]);

    const rows = await prisma.notification.findMany({
      where: { commentId, recipientId: owner.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBe("MENTION");
  });

  it("editing a comment to mention someone who already read their ACTIVITY row leaves it alone", async () => {
    const created = await postComment("Initial note");
    const commentId = created.json.comment.id as number;
    const readAt = new Date("2026-12-20T00:00:00.000Z");
    await prisma.notification.update({
      where: { commentId_recipientId: { commentId, recipientId: owner.id } },
      data: { readAt },
    });
    await runAfter();

    const res = await editComment(
      commentId,
      `Ping ${formatMention("owner", owner.id)}`
    );
    expect(res.status).toBe(200);
    const publishes = await runAfter();
    const notified = publishes.flatMap((p) =>
      p.messages.filter((m) => m.event === "notified").map((m) => m.room)
    );
    expect(notified).toEqual([]);

    const row = await prisma.notification.findUniqueOrThrow({
      where: { commentId_recipientId: { commentId, recipientId: owner.id } },
    });
    expect(row.reason).toBe("ACTIVITY");
    expect(row.readAt).toEqual(readAt);
  });

  it("editing a comment to remove a mention deletes its CommentMention row", async () => {
    const created = await postComment(
      `cc ${formatMention("cat", cat.id)} and ${formatMention("owner", owner.id)}`
    );
    const commentId = created.json.comment.id as number;

    const edited = await editComment(
      commentId,
      `cc ${formatMention("owner", owner.id)}`
    );
    expect(edited.status).toBe(200);

    const mentions = await prisma.commentMention.findMany({
      where: { commentId },
    });
    expect(mentions.map((m) => m.userId)).toEqual([owner.id]);
  });

  it("prioritizes MENTION > REPLY > ACTIVITY in notifyInvolved", async () => {
    const dave = await createUser("dave");
    await prisma.groupMember.create({
      data: { groupId: group.id, userId: dave.id },
    });
    const comment = await prisma.comment.create({
      data: { issueId: issue.id, authorId: ben.id, body: "Priority test" },
    });

    const recipients = await prisma.$transaction((tx) =>
      notifyInvolved(tx, {
        issue,
        actorId: ben.id,
        event: { commentId: comment.id },
        threadParticipantIds: [owner.id, cat.id],
        mentionedIds: [owner.id, dave.id, outsider.id, ben.id],
      })
    );

    expect(recipients.sort()).toEqual([owner.id, cat.id, dave.id].sort());
    const rows = await prisma.notification.findMany({
      where: { commentId: comment.id },
    });
    const byRecipient = new Map(rows.map((r) => [r.recipientId, r.reason]));
    expect(byRecipient.get(owner.id)).toBe("MENTION");
    expect(byRecipient.get(cat.id)).toBe("REPLY");
    expect(byRecipient.get(dave.id)).toBe("MENTION");
    expect(byRecipient.has(outsider.id)).toBe(false);
    expect(byRecipient.has(ben.id)).toBe(false);
  });

  it("listActivity returns updated mentionNames after a user renames", async () => {
    const created = await postComment(
      `Thanks ${formatMention("cat", cat.id)} and ${formatMention("outsider", outsider.id)}`
    );
    expect(created.status).toBe(201);

    await prisma.user.update({
      where: { id: cat.id },
      data: { name: "Catherine" },
    });

    const activity = await listActivity({
      issueId: issue.id,
      actor: { userId: ben.id, role: "MEMBER" },
      limit: 50,
    });
    const item = activity.items.find(
      (entry) => entry.type === "comment" && entry.id === created.json.comment.id
    );
    expect(item).toMatchObject({
      type: "comment",
      mentionNames: { [cat.id]: "Catherine" },
    });
    // Must not leak an outsider's name even if referenced in the markdown body.
    expect(
      item?.type === "comment" ? Object.hasOwn(item.mentionNames, outsider.id) : true
    ).toBe(false);

    const apiRes = await call(GET_ACTIVITY, { params: { id: String(issue.id) } });
    expect(apiRes.status).toBe(200);
    expect(apiRes.json.items[0].mentionNames).toEqual({ [cat.id]: "Catherine" });
  });

  it("notificationText formats MENTION, REPLY, and ACTIVITY", () => {
    const base = {
      id: 1,
      issueId: 1,
      issueTitle: "Safari bug",
      actorName: "Ben",
      read: false,
      createdAt: "2026-12-26T00:00:00.000Z",
    };

    const mention: NotificationDto = { ...base, kind: "COMMENT", reason: "MENTION" };
    const reply: NotificationDto = { ...base, kind: "COMMENT", reason: "REPLY" };
    const activity: NotificationDto = { ...base, kind: "COMMENT", reason: "ACTIVITY" };

    expect(notificationText(mention)).toBe('Ben mentioned you in "Safari bug"');
    expect(notificationText(reply)).toBe('Ben replied in "Safari bug"');
    expect(notificationText(activity)).toBe('Ben commented on "Safari bug"');
  });

  it("seedDemo creates a mention comment with CommentMention and MENTION notification", async () => {
    await seedDemo(prisma);
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });
    const mentions = await prisma.commentMention.findMany({
      where: { userId: demo.id },
      include: { comment: true },
    });
    expect(mentions).toHaveLength(1);
    expect(mentions[0].comment.body).toContain(`(mention:${demo.id})`);

    const noti = await prisma.notification.findUniqueOrThrow({
      where: {
        commentId_recipientId: {
          commentId: mentions[0].commentId,
          recipientId: demo.id,
        },
      },
    });
    expect(noti.reason).toBe("MENTION");
  });
});
