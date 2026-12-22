import type { Group, Issue, IssueField, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/issue/[id]/activity/route";
import { PATCH } from "@/app/api/issue/[id]/route";
import { parseLimit } from "@/lib/activity";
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

let ana: User, ben: User, group: Group, issue: Issue;

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  group = await createGroup(ana, [ben]);
  issue = await createIssue({ group, author: ana });
  signInAs(ana);
});

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));

const addComment = (minute: number, author: User = ben) =>
  prisma.comment.create({
    data: {
      issueId: issue.id,
      authorId: author.id,
      body: `Comment ${minute}`,
      createdAt: at(minute),
    },
  });

const addChange = (
  minute: number,
  change: { field?: IssueField; oldValue?: string; newValue?: string } = {}
) =>
  prisma.issueChange.create({
    data: {
      issueId: issue.id,
      actorId: ana.id,
      field: "STATUS",
      createdAt: at(minute),
      ...change,
    },
  });

const activity = (query = "") =>
  call(GET, { params: { id: String(issue.id) }, query });

describe("GET /api/issue/[id]/activity", () => {
  it("mixes comments and changes, oldest first", async () => {
    const last = await addComment(3, ana);
    // The same moment: the change comes before the comment.
    const tied = await addComment(2);
    const change = await addChange(2, {
      oldValue: "OPEN",
      newValue: "CLOSED",
    });
    const first = await addChange(1, { field: "DESCRIPTION" });

    const { status, json } = await activity();
    expect(status).toBe(200);
    expect(json.hasOlder).toBe(false);
    expect(json.items).toMatchObject([
      { type: "change", id: first.id, field: "DESCRIPTION", oldValue: null },
      {
        type: "change",
        id: change.id,
        actor: { id: ana.id, name: "ana", image: null },
        field: "STATUS",
        oldValue: "OPEN",
        newValue: "CLOSED",
        createdAt: at(2).toISOString(),
      },
      {
        type: "comment",
        id: tied.id,
        author: { id: ben.id, name: "ben", image: null },
        body: "Comment 2",
        edited: false,
        // The owner can delete Ben's comment but not edit it.
        canEdit: false,
        canDelete: true,
        createdAt: at(2).toISOString(),
      },
      { type: "comment", id: last.id, canEdit: true, canDelete: true },
    ]);
  });

  it("marks edited comments", async () => {
    const comment = await addComment(1);
    await prisma.comment.update({
      where: { id: comment.id },
      data: { editedAt: at(2) },
    });
    expect((await activity()).json.items).toMatchObject([{ edited: true }]);
  });

  it("returns the newest items and says whether older ones exist", async () => {
    await addComment(1);
    await addChange(2);
    await addComment(3);
    await addChange(4);
    await addComment(5);
    const times = (items: { createdAt: string }[]) =>
      items.map((item) => new Date(item.createdAt).getUTCMinutes());

    const three = (await activity("?limit=3")).json;
    expect(times(three.items)).toEqual([3, 4, 5]);
    expect(three.hasOlder).toBe(true);

    const five = (await activity("?limit=5")).json;
    expect(times(five.items)).toEqual([1, 2, 3, 4, 5]);
    expect(five.hasOlder).toBe(false);
  });

  it("shows assignee names, also for someone who left", async () => {
    await call(PATCH, {
      params: { id: String(issue.id) },
      body: { assignedToUserId: ben.id },
    });
    await removeMember(group.id, ben.id, ana.id);

    expect((await activity()).json.items).toMatchObject([
      { field: "ASSIGNEE", oldValue: null, newValue: "ben" },
      { field: "ASSIGNEE", oldValue: "ben", newValue: null },
    ]);
  });

  it("calls people without a name Someone", async () => {
    await prisma.user.update({ where: { id: ben.id }, data: { name: null } });
    await addComment(1);
    await addChange(2, { field: "ASSIGNEE", newValue: ben.id });

    expect((await activity()).json.items).toMatchObject([
      { author: { name: "Someone" } },
      { newValue: "Someone" },
    ]);
  });

  it("never returns an email", async () => {
    await addComment(1);
    await addChange(2, { field: "ASSIGNEE", newValue: ben.id });
    const { json } = await activity();
    expect(json.items).toHaveLength(2);
    expect(JSON.stringify(json)).not.toContain("@test.dev");
  });
});

describe("parseLimit", () => {
  it("defaults to 50 and stops at 500", () => {
    const values = [null, "abc", "0", "-5", "7", "9999", "99999999999"];
    expect(values.map(parseLimit)).toEqual([50, 50, 50, 50, 7, 500, 500]);
  });
});
