import type { Comment, Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/comments/[id]/route";
import { GET } from "@/app/api/issue/[id]/activity/route";
import { POST } from "@/app/api/issue/[id]/comments/route";
import { DELETE as DELETE_ISSUE } from "@/app/api/issue/[id]/route";
import { createComment } from "@/lib/comments";
import { removeMember } from "@/lib/groups";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let owner: User, ben: User, member: User, outsider: User;
let group: Group, issue: Issue, comment: Comment;

beforeEach(async () => {
  await resetDb();
  owner = await createUser("owner");
  ben = await createUser("ben");
  member = await createUser("member");
  outsider = await createUser("outsider");
  group = await createGroup(owner, [ben, member]);
  issue = await createIssue({ group, author: owner });
  comment = await addComment();
  signInAs(ben);
});

function addComment(on: Issue = issue): Promise<Comment> {
  return prisma.comment.create({
    data: { issueId: on.id, authorId: ben.id, body: "I can reproduce this" },
  });
}

const post = (body: string, issueId: number | string = issue.id) =>
  call(POST, { params: { id: String(issueId) }, body: { body } });

const edit = (body: string, id: number | string = comment.id) =>
  call(PATCH, { params: { id: String(id) }, body: { body } });

const remove = (id: number | string = comment.id) =>
  call(DELETE, { params: { id: String(id) } });

const activity = () => call(GET, { params: { id: String(issue.id) } });

const reload = () => prisma.comment.findUnique({ where: { id: comment.id } });

const everyRequest = () =>
  Promise.all([post("Hello"), edit("Changed"), remove(), activity()]);

describe("POST /api/issue/[id]/comments", () => {
  it("lets any member comment, also on a closed issue", async () => {
    await prisma.issue.update({
      where: { id: issue.id },
      data: { status: "CLOSED" },
    });
    signInAs(member);
    const { status, json } = await post("  Still broken  ");
    expect(status).toBe(201);
    expect(json.comment).toMatchObject({
      issueId: issue.id,
      authorId: member.id,
      body: "Still broken",
      editedAt: null,
    });
  });

  it("rejects blank, too long and NUL text", async () => {
    for (const send of [post, edit]) {
      expect(await send("  ")).toEqual({
        status: 400,
        json: { error: "Comment is required" },
      });
      expect((await send("a".repeat(10001))).status).toBe(400);
      expect(await send("a\u0000")).toEqual({
        status: 400,
        json: { error: "Text contains an invalid character" },
      });
    }
    expect(await prisma.comment.findMany()).toEqual([comment]);
    expect((await post("a".repeat(10000))).status).toBe(201);
  });
});

describe("PATCH /api/comments/[id]", () => {
  it("lets only the author edit", async () => {
    for (const other of [owner, member]) {
      signInAs(other);
      expect(await edit("Changed")).toEqual({
        status: 403,
        json: { error: "You can't edit this comment" },
      });
    }
    expect(await reload()).toEqual(comment);

    signInAs(ben);
    // Saving the same text is not an edit.
    expect((await edit(comment.body)).status).toBe(200);
    expect((await reload())?.editedAt).toBeNull();

    const { status, json } = await edit("Only on Safari");
    expect(status).toBe(200);
    expect(json.comment).toMatchObject({ body: "Only on Safari" });
    expect(json.comment.editedAt).not.toBeNull();
    const saved = await reload();
    expect(saved?.body).toBe("Only on Safari");
    expect(saved?.editedAt?.toISOString()).toBe(json.comment.editedAt);
  });
});

describe("DELETE /api/comments/[id]", () => {
  it("lets the author and the owner delete", async () => {
    signInAs(member);
    expect(await remove()).toEqual({
      status: 403,
      json: { error: "You can't delete this comment" },
    });
    expect(await reload()).not.toBeNull();

    signInAs(ben);
    expect(await remove()).toEqual({ status: 200, json: {} });
    expect(await reload()).toBeNull();

    comment = await addComment();
    signInAs(owner);
    expect((await remove()).status).toBe(200);
    expect(await reload()).toBeNull();
  });
});

describe("who can reach comments", () => {
  it("hides comments from outsiders and former members", async () => {
    signInAs(outsider);
    expect((await everyRequest()).map((r) => r.status)).toEqual([
      404, 404, 404, 404,
    ]);

    await removeMember(group.id, ben.id, owner.id);
    signInAs(ben);
    expect((await everyRequest()).map((r) => r.status)).toEqual([
      404, 404, 404, 404,
    ]);

    signInAs(null);
    expect((await everyRequest()).map((r) => r.status)).toEqual([
      401, 401, 401, 401,
    ]);

    expect(await prisma.comment.findMany()).toEqual([comment]);
  });

  it.each(["abc", "0", "999999"])("answers 404 for the id %s", async (id) => {
    expect((await post("Hello", id)).status).toBe(404);
    expect((await edit("Changed", id)).status).toBe(404);
    expect((await remove(id)).status).toBe(404);
  });

  it("answers 404 for a comment on a deleted issue", async () => {
    await prisma.issue.delete({ where: { id: issue.id } });
    expect((await everyRequest()).map((r) => r.status)).toEqual([
      404, 404, 404, 404,
    ]);
    // The issue can also go between the access check and the write.
    await expect(
      createComment({ issueId: issue.id, authorId: ben.id, body: "Late" })
    ).rejects.toMatchObject({ status: 404 });
  });

  it("answers 404 when something was just deleted", async () => {
    signInAs(owner);
    // One race doesn't always overlap, so run several.
    for (let i = 0; i < 20; i++) {
      const { id } = await addComment();
      const deletes = await Promise.all([remove(id), remove(id)]);
      expect(deletes.map((r) => r.status).sort()).toEqual([200, 404]);

      const other = await addComment();
      signInAs(ben);
      const [saved, gone] = await Promise.all([
        edit("Changed", other.id),
        remove(other.id),
      ]);
      expect([200, 404]).toContain(saved.status);
      expect(gone.status).toBe(200);
      signInAs(owner);

      const doomed = await createIssue({ group, author: owner });
      const [written, removal] = await Promise.all([
        post("Hello", doomed.id),
        call(DELETE_ISSUE, { params: { id: String(doomed.id) } }),
      ]);
      expect([201, 404]).toContain(written.status);
      expect(removal.status).toBe(200);
    }
  });
});
