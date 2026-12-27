import type { Group, Issue, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/issue/[id]/route";
import { POST } from "@/app/api/issue/route";
import { MAX_LABELS_PER_ISSUE } from "@/lib/issueLabelsConstants";
import { toIsoDate } from "@/lib/dueDate";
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

  it("creates an issue by the caller and notifies nobody", async () => {
    signInAs(member);
    const { status, json } = await post();
    expect(status).toBe(201);
    expect(json.issue).toMatchObject({
      title: "Crash on save",
      authorId: member.id,
      groupId: group.id,
      status: "OPEN",
    });
    expect(await prisma.notification.count()).toBe(0);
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
    ["an impossible due date", { dueDate: "2026-02-30" }],
    ["a malformed due date", { dueDate: "12/30/2026" }],
    [
      "more than MAX_LABELS_PER_ISSUE labels",
      {
        labelIds: Array.from(
          { length: MAX_LABELS_PER_ISSUE + 1 },
          (_, i) => i + 1
        ),
      },
    ],
  ])("rejects %s", async (_, change) => {
    signInAs(member);
    expect((await post(change)).status).toBe(400);
    expect(await prisma.issue.count()).toBe(1);
  });

  it("creates an issue with a dueDate and deduplicated group labels", async () => {
    const bug = await prisma.label.create({
      data: { groupId: group.id, name: "Bug", color: "red" },
    });
    const docs = await prisma.label.create({
      data: { groupId: group.id, name: "Docs", color: "blue" },
    });
    signInAs(member);

    const { status, json } = await post({
      dueDate: "2026-12-30",
      labelIds: [bug.id, docs.id, bug.id],
    });

    expect(status).toBe(201);
    const created = await prisma.issue.findUniqueOrThrow({
      where: { id: json.issue.id },
      include: { labels: { orderBy: { labelId: "asc" } } },
    });
    expect(toIsoDate(created.dueDate)).toBe("2026-12-30");
    expect(created.labels.map((row) => row.labelId)).toEqual(
      [bug.id, docs.id].sort((a, b) => a - b)
    );
    expect(await prisma.notification.count()).toBe(0);
  });

  it("rejects foreign-group labelIds without creating an issue", async () => {
    const otherGroup = await createGroup(outsider);
    const foreignLabel = await prisma.label.create({
      data: { groupId: otherGroup.id, name: "Foreign", color: "gray" },
    });
    signInAs(member);

    const res = await post({ labelIds: [foreignLabel.id] });
    expect(res).toEqual({
      status: 400,
      json: { error: "Invalid label" },
    });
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

  it.each([
    ["from outside the group", () => outsider.id],
    ["who doesn't exist", () => "nobody"],
    ["with a NUL character", () => "a\u0000b"],
  ])("refuses an assignee %s", async (_, assignedToUserId) => {
    signInAs(author);
    expect(await patch({ assignedToUserId: assignedToUserId() })).toEqual({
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

  it("lets owner, author, and assignee set, change, and clear dueDate with history and no notifications", async () => {
    const history = () =>
      prisma.issueChange.findMany({
        where: { issueId: issue.id },
        orderBy: { id: "asc" },
      });

    signInAs(owner);
    expect((await patch({ dueDate: "2026-12-30" })).status).toBe(200);
    expect(toIsoDate((await reload())?.dueDate)).toBe("2026-12-30");

    // Same dueDate is a no-op (no history row, no realtime signal).
    await runAfter();
    expect((await patch({ dueDate: "2026-12-30" })).status).toBe(200);
    expect(await runAfter()).toEqual([]);

    signInAs(author);
    expect((await patch({ dueDate: "2027-01-15" })).status).toBe(200);
    expect(toIsoDate((await reload())?.dueDate)).toBe("2027-01-15");

    signInAs(assignee);
    expect((await patch({ dueDate: null })).status).toBe(200);
    expect((await reload())?.dueDate).toBeNull();

    expect(await history()).toMatchObject([
      {
        field: "DUE_DATE",
        oldValue: null,
        newValue: "2026-12-30",
        actorId: owner.id,
      },
      {
        field: "DUE_DATE",
        oldValue: "2026-12-30",
        newValue: "2027-01-15",
        actorId: author.id,
      },
      {
        field: "DUE_DATE",
        oldValue: "2027-01-15",
        newValue: null,
        actorId: assignee.id,
      },
    ]);
    expect(await prisma.notification.count()).toBe(0);
  });

  it("rejects impossible dueDate and stops non-editing members from changing dueDate", async () => {
    signInAs(author);
    expect((await patch({ dueDate: "2026-02-30" })).status).toBe(400);

    signInAs(member);
    expect((await patch({ dueDate: "2026-12-30" })).status).toBe(403);
    expect((await reload())?.dueDate).toBeNull();
  });

  it("lets owner, author, and assignee add, replace, and clear labelIds with realtime signal only", async () => {
    const bug = await prisma.label.create({
      data: { groupId: group.id, name: "Bug", color: "red" },
    });
    const ui = await prisma.label.create({
      data: { groupId: group.id, name: "UI", color: "blue" },
    });
    const ops = await prisma.label.create({
      data: { groupId: group.id, name: "Ops", color: "green" },
    });
    const currentLabelIds = async () =>
      (
        await prisma.issueLabel.findMany({
          where: { issueId: issue.id },
          orderBy: { labelId: "asc" },
        })
      ).map((row) => row.labelId);
    const expectedSignal = [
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
    ];

    signInAs(owner);
    expect((await patch({ labelIds: [bug.id, ui.id, bug.id] })).status).toBe(
      200
    );
    expect(await currentLabelIds()).toEqual(
      [bug.id, ui.id].sort((a, b) => a - b)
    );
    expect(await runAfter()).toEqual(expectedSignal);

    // Same label set is a no-op (no realtime signal).
    expect((await patch({ labelIds: [ui.id, bug.id] })).status).toBe(200);
    expect(await runAfter()).toEqual([]);

    signInAs(author);
    expect((await patch({ labelIds: [ui.id, ops.id] })).status).toBe(200);
    expect(await currentLabelIds()).toEqual(
      [ui.id, ops.id].sort((a, b) => a - b)
    );
    expect(await runAfter()).toEqual(expectedSignal);

    signInAs(assignee);
    expect((await patch({ labelIds: [] })).status).toBe(200);
    expect(await currentLabelIds()).toEqual([]);
    expect(await runAfter()).toEqual(expectedSignal);

    expect(await prisma.issueChange.count({ where: { issueId: issue.id } })).toBe(
      0
    );
    expect(await prisma.notification.count()).toBe(0);
  });

  it("rejects foreign-group labelIds with 400 and non-editing members with 403", async () => {
    const ownLabel = await prisma.label.create({
      data: { groupId: group.id, name: "Own", color: "blue" },
    });
    const otherGroup = await createGroup(outsider);
    const foreignLabel = await prisma.label.create({
      data: { groupId: otherGroup.id, name: "Foreign", color: "gray" },
    });
    await prisma.issueLabel.create({
      data: { issueId: issue.id, labelId: ownLabel.id },
    });

    signInAs(member);
    expect((await patch({ labelIds: [foreignLabel.id] })).status).toBe(403);
    expect((await patch({ labelIds: [] })).status).toBe(403);

    signInAs(author);
    expect(await patch({ labelIds: [ownLabel.id, foreignLabel.id] })).toEqual({
      status: 400,
      json: { error: "Invalid label" },
    });
    expect(
      await prisma.issueLabel.findMany({ where: { issueId: issue.id } })
    ).toEqual([{ issueId: issue.id, labelId: ownLabel.id }]);
  });
});

describe("DELETE /api/issue/[id]", () => {
  const remove = () => call(DELETE, { params: { id: String(issue.id) } });

  it("lets the author delete an issue that has notifications", async () => {
    await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: member.id,
        body: "Same here",
        notifications: {
          create: { recipientId: author.id, issueId: issue.id },
        },
      },
    });
    signInAs(author);
    expect((await remove()).status).toBe(200);
    expect(await reload()).toBeNull();
    expect(await prisma.notification.count()).toBe(0);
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
