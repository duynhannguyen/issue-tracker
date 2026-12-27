import type { Comment, Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/comments/[id]/reactions/route";
import { listActivity } from "@/lib/activity";
import { MAX_REACTIONS_PER_COMMENT } from "@/lib/reactions";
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

let owner: User, ben: User, outsider: User;
let group: Group, issue: Issue, comment: Comment;

const EMOJIS = [
  "👍", "❤️", "🎉", "👀", "🚀",
  "😄", "🔥", "👏", "💯", "✨",
  "🙌", "🤔", "😢", "😮", "😡",
  "🎯", "🐛", "⚡", "🌟", "💡",
  "🥳",
];

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  ben = await createUser("ben");
  outsider = await createUser("outsider");
  group = await createGroup(owner, [ben]);
  issue = await createIssue({ group, author: owner });
  comment = await prisma.comment.create({
    data: { issueId: issue.id, authorId: owner.id, body: "Looks good" },
  });
  signInAs(ben);
});

const react = (emoji: string, commentId: number | string = comment.id) =>
  call(POST, { params: { id: String(commentId) }, body: { emoji } });

describe("POST /api/comments/[id]/reactions", () => {
  it("member toggles a reaction on and off and creates no notification", async () => {
    const added = await react("👍");
    expect(added).toEqual({ status: 200, json: { reacted: true } });
    expect(await prisma.notification.count()).toBe(0);
    expect(await runAfter()).toEqual([
      {
        messages: [
          {
            room: `group:${group.id}`,
            event: "changed",
            data: { groupId: group.id, issueId: issue.id },
          },
        ],
        reconnectUsers: [],
      },
    ]);

    const removed = await react("👍");
    expect(removed).toEqual({ status: 200, json: { reacted: false } });
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.commentReaction.count()).toBe(0);
    expect(await runAfter()).toEqual([
      {
        messages: [
          {
            room: `group:${group.id}`,
            event: "changed",
            data: { groupId: group.id, issueId: issue.id },
          },
        ],
        reconnectUsers: [],
      },
    ]);
  });

  it("outsider gets 404", async () => {
    signInAs(outsider);
    const res = await react("👍");
    expect(res).toEqual({ status: 404, json: { error: "Not found" } });
    expect(await prisma.commentReaction.count()).toBe(0);
  });

  it("invalid emoji returns 400", async () => {
    expect((await react("hello")).status).toBe(400);
    expect((await react("👍👍")).status).toBe(400);
    expect(await prisma.commentReaction.count()).toBe(0);
  });

  it("enforces MAX_REACTIONS_PER_COMMENT", async () => {
    expect(EMOJIS.length).toBe(MAX_REACTIONS_PER_COMMENT + 1);
    for (let i = 0; i < MAX_REACTIONS_PER_COMMENT; i++) {
      expect(await react(EMOJIS[i])).toEqual({
        status: 200,
        json: { reacted: true },
      });
    }

    const overflow = await react(EMOJIS[MAX_REACTIONS_PER_COMMENT]);
    expect(overflow).toEqual({
      status: 400,
      json: { error: "Too many reactions on this comment" },
    });

    // Toggling an existing emoji off still works when at the limit.
    expect(await react(EMOJIS[0])).toEqual({
      status: 200,
      json: { reacted: false },
    });
  });

  it("parallel toggle of the same emoji does not 500", async () => {
    const results = await Promise.all([react("🚀"), react("🚀")]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    for (const result of results) {
      expect(typeof result.json.reacted).toBe("boolean");
    }
  });

  it("listActivity includes grouped reactions without emails", async () => {
    const extras = await Promise.all(
      ["cat", "dan", "eve", "fay"].map((name) => createUser(name))
    );
    await prisma.groupMember.createMany({
      data: extras.map((u) => ({ groupId: group.id, userId: u.id })),
    });
    const reactors = [owner, ben, ...extras];
    const base = Date.UTC(2026, 0, 1, 0, 0);

    await prisma.commentReaction.createMany({
      data: [
        ...reactors.map((u, idx) => ({
          commentId: comment.id,
          userId: u.id,
          emoji: "👍",
          createdAt: new Date(base + idx * 1000),
        })),
        {
          commentId: comment.id,
          userId: owner.id,
          emoji: "🎉",
          createdAt: new Date(base + 10_000),
        },
      ],
    });

    const activity = await listActivity({
      issueId: issue.id,
      actor: { userId: ben.id, role: "MEMBER" },
      limit: 50,
    });

    expect(activity.items).toHaveLength(1);
    const item = activity.items[0];
    expect(item.type).toBe("comment");
    if (item.type !== "comment") throw new Error("expected comment");

    expect(item.reactions).toEqual([
      {
        emoji: "👍",
        count: 6,
        reactedByMe: true,
        names: ["owner", "ben", "cat", "dan", "eve"],
      },
      {
        emoji: "🎉",
        count: 1,
        reactedByMe: false,
        names: ["owner"],
      },
    ]);
    expect(JSON.stringify(activity)).not.toContain("@test.dev");
  });
});
