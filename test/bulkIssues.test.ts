import type { Group, Issue, User } from "@prisma/client";
import { after } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as bulkIssues } from "@/app/api/groups/[groupId]/issues/bulk/route";
import { MAX_BULK_ISSUES } from "@/lib/bulkConstants";
import { MAX_ID } from "@/lib/id";
import { MAX_LABELS_PER_ISSUE } from "@/lib/issueLabelsConstants";
import { PUSH_TITLE } from "@/lib/pushConstants";
import { sendPushRequest } from "@/lib/pushRequest";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  type PublishBody,
  resetDb,
  signInAs,
} from "./helpers";

vi.mock("@/lib/pushRequest", () => ({ sendPushRequest: vi.fn() }));

const storageMocks = vi.hoisted(() => ({
  isStorageEnabled: vi.fn(() => true),
  createUploadUrl: vi.fn(async () => "https://r2.example.test/upload"),
  createDownloadUrl: vi.fn(async () => "https://r2.example.test/download"),
  headObject: vi.fn<() => Promise<{ contentLength: number } | null>>(
    async () => ({ contentLength: 1024 })
  ),
  deleteObjects: vi.fn<
    (keys: string[]) => Promise<{ deleted: string[]; failed: string[] }>
  >(async (keys) => ({ deleted: keys, failed: [] })),
  copyObject: vi.fn<(from: string, to: string) => Promise<boolean>>(
    async () => true
  ),
}));

vi.mock("@/lib/storage", () => storageMocks);

const sendPushMock = vi.mocked(sendPushRequest);

const flushAfter = async (): Promise<PublishBody[]> => {
  const bodies: PublishBody[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
    if (init?.body) {
      bodies.push(JSON.parse(String(init.body)));
    }
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  try {
    for (const [task] of vi.mocked(after).mock.calls) {
      await (task as () => unknown)();
    }
  } finally {
    vi.mocked(after).mockClear();
    spy.mockRestore();
  }
  return bodies;
};

describe("POST /api/groups/[groupId]/issues/bulk", () => {
  let owner: User;
  let member: User;
  let otherMember: User;
  let outsider: User;
  let group: Group;
  let otherGroup: Group;
  let issueA: Issue;
  let issueB: Issue;
  let foreignIssue: Issue;

  beforeEach(async () => {
    await resetDb();
    vi.stubEnv("SOCKET_SECRET", "test-socket-secret");
    vi.stubEnv("NEXT_PUBLIC_SOCKET_URL", "http://socket.test");
    vi.stubEnv(
      "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
      "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U"
    );
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendPushMock.mockReset();
    sendPushMock.mockResolvedValue();
    storageMocks.isStorageEnabled.mockReturnValue(true);
    storageMocks.deleteObjects.mockClear();
    storageMocks.deleteObjects.mockImplementation(async (keys) => ({
      deleted: keys,
      failed: [],
    }));

    owner = await createUser("ana");
    member = await createUser("ben");
    otherMember = await createUser("cat");
    outsider = await createUser("dan");
    group = await createGroup(owner, [member, otherMember]);
    otherGroup = await createGroup(outsider);

    issueA = await createIssue({
      group,
      author: owner,
      assignee: member,
      title: "Alpha issue",
    });
    issueB = await createIssue({
      group,
      author: owner,
      title: "Beta issue",
    });
    foreignIssue = await createIssue({
      group: otherGroup,
      author: outsider,
      title: "Foreign issue",
    });

    await prisma.pushSubscription.create({
      data: {
        userId: member.id,
        endpoint: "https://push.example.test/ben",
        p256dh: "p256dh-ben",
        auth: "auth-ben",
      },
    });
    await prisma.pushSubscription.create({
      data: {
        userId: otherMember.id,
        endpoint: "https://push.example.test/cat",
        p256dh: "p256dh-cat",
        auth: "auth-cat",
      },
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const postBulk = (targetGroupId: number | string, body: unknown) =>
    call(bulkIssues, {
      params: { groupId: String(targetGroupId) },
      body,
    });

  it("returns 401 when unauthenticated and 404 for outsiders", async () => {
    const payload = {
      issueIds: [issueA.id],
      action: { type: "status", status: "CLOSED" },
    };

    expect((await postBulk(group.id, payload)).status).toBe(401);

    signInAs(outsider);
    expect((await postBulk(group.id, payload)).status).toBe(404);
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).status
    ).toBe("OPEN");
  });

  it("validates issueIds bounds, duplicates, non-positive IDs, and cross-group/missing IDs", async () => {
    signInAs(owner);

    expect(
      (
        await postBulk(group.id, {
          issueIds: [],
          action: { type: "status", status: "CLOSED" },
        })
      ).status
    ).toBe(400);

    expect(
      (
        await postBulk(group.id, {
          issueIds: Array.from({ length: MAX_BULK_ISSUES + 1 }, (_, i) => i + 1),
          action: { type: "status", status: "CLOSED" },
        })
      ).status
    ).toBe(400);

    for (const badId of [0, -1, 1.5, MAX_ID + 1]) {
      expect(
        (
          await postBulk(group.id, {
            issueIds: [badId],
            action: { type: "status", status: "CLOSED" },
          })
        ).status
      ).toBe(400);
    }

    // Duplicate valid IDs are normalized cleanly.
    const dupRes = await postBulk(group.id, {
      issueIds: [issueB.id, issueA.id, issueA.id],
      action: { type: "priority", priority: "HIGH" },
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.json).toEqual({ count: 2 });
    expect(await prisma.issueChange.count({ where: { field: "PRIORITY" } })).toBe(
      2
    );

    // Cross-group issue ID fails atomically with 404 and leaves issueA untouched.
    const crossGroup = await postBulk(group.id, {
      issueIds: [issueA.id, foreignIssue.id],
      action: { type: "status", status: "CLOSED" },
    });
    expect(crossGroup.status).toBe(404);
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).status
    ).toBe("OPEN");
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: foreignIssue.id } }))
        .status
    ).toBe("OPEN");

    // Missing issue ID fails atomically with 404 and leaves issueA untouched.
    const missing = await postBulk(group.id, {
      issueIds: [issueA.id, 999999],
      action: { type: "status", status: "CLOSED" },
    });
    expect(missing.status).toBe(404);
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).status
    ).toBe("OPEN");
    expect(await prisma.issueChange.count({ where: { field: "STATUS" } })).toBe(0);
  });

  it("bulk-updates status with IssueChange, Notification, signal, and push only for changed issues", async () => {
    await prisma.issue.update({
      where: { id: issueB.id },
      data: { status: "CLOSED", assignedToUserId: otherMember.id },
    });
    signInAs(owner);

    const res = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "status", status: "CLOSED" },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ count: 1 });

    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).status
    ).toBe("CLOSED");

    const changes = await prisma.issueChange.findMany();
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      issueId: issueA.id,
      actorId: owner.id,
      field: "STATUS",
      oldValue: "OPEN",
      newValue: "CLOSED",
    });

    const notifications = await prisma.notification.findMany();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      recipientId: member.id,
      issueId: issueA.id,
      changeId: changes[0].id,
    });

    // One `after()` callback for realtime signal + at most one batched push callback.
    expect(vi.mocked(after)).toHaveBeenCalledTimes(2);
    const findManySpy = vi.spyOn(prisma.notification, "findMany");
    const publishBodies = await flushAfter();
    expect(findManySpy).toHaveBeenCalledTimes(1);
    findManySpy.mockRestore();
    expect(publishBodies).toHaveLength(1);
    expect(publishBodies[0].messages).toEqual([
      { room: `group:${group.id}`, event: "changed", data: { groupId: group.id } },
      { room: `user:${member.id}`, event: "notified", data: {} },
    ]);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPushMock.mock.calls[0][1] as string)).toEqual({
      title: PUSH_TITLE,
      body: 'ana changed "Alpha issue" to Closed',
      url: `/issues/${issueA.id}`,
    });

    // Re-applying the same status is a no-op with no signal, notification, or push.
    sendPushMock.mockClear();
    const noopRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "status", status: "CLOSED" },
    });
    expect(noopRes.status).toBe(200);
    expect(noopRes.json).toEqual({ count: 0 });
    expect(await flushAfter()).toEqual([]);
    expect(sendPushMock).not.toHaveBeenCalled();
  });

  it("bulk-updates assign and unassign with IssueChange, Notification, signal, and push only for changed issues", async () => {
    await prisma.issue.update({
      where: { id: issueB.id },
      data: { assignedToUserId: otherMember.id },
    });
    signInAs(owner);

    const assignRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "assign", assignedToUserId: otherMember.id },
    });
    expect(assignRes.status).toBe(200);
    expect(assignRes.json).toEqual({ count: 1 });

    const changes = await prisma.issueChange.findMany();
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      issueId: issueA.id,
      actorId: owner.id,
      field: "ASSIGNEE",
      oldValue: member.id,
      newValue: otherMember.id,
    });

    const notifications = await prisma.notification.findMany({
      orderBy: { recipientId: "asc" },
    });
    expect(notifications.map((n) => n.recipientId).sort()).toEqual(
      [member.id, otherMember.id].sort()
    );

    // One `after()` callback for realtime signal + at most one batched push callback.
    expect(vi.mocked(after)).toHaveBeenCalledTimes(2);
    const findManySpy = vi.spyOn(prisma.notification, "findMany");
    const publishBodies = await flushAfter();
    expect(findManySpy).toHaveBeenCalledTimes(1);
    findManySpy.mockRestore();
    expect(publishBodies).toHaveLength(1);
    expect(publishBodies[0].messages).toHaveLength(3);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    const pushUrls = sendPushMock.mock.calls.map(
      (c) => JSON.parse(c[1] as string).url
    );
    expect(pushUrls).toEqual([`/issues/${issueA.id}`, `/issues/${issueA.id}`]);

    // Unassign both issues.
    sendPushMock.mockClear();
    const unassignRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "assign", assignedToUserId: null },
    });
    expect(unassignRes.status).toBe(200);
    expect(unassignRes.json).toEqual({ count: 2 });
    const updatedIssues = await prisma.issue.findMany({
      where: { id: { in: [issueA.id, issueB.id] } },
    });
    expect(updatedIssues.every((i) => i.assignedToUserId === null)).toBe(true);
    await flushAfter();
    expect(sendPushMock).toHaveBeenCalledTimes(2);
  });

  it("batches notifications and deduplicates recipients across multiple changed issues", async () => {
    const thirdMember = await createUser("eli");
    const formerMember = await createUser("fay");
    await prisma.groupMember.createMany({
      data: [{ groupId: group.id, userId: thirdMember.id }],
    });
    // issueA: author=owner, prevAssignee=member, comments by otherMember (twice) & formerMember.
    // issueB: author=owner, prevAssignee=null, comments by member & otherMember.
    await prisma.comment.createMany({
      data: [
        { issueId: issueA.id, authorId: otherMember.id, body: "First" },
        { issueId: issueA.id, authorId: otherMember.id, body: "Second" },
        { issueId: issueA.id, authorId: formerMember.id, body: "Left group" },
        { issueId: issueB.id, authorId: member.id, body: "Looking" },
        { issueId: issueB.id, authorId: otherMember.id, body: "Following" },
      ],
    });
    signInAs(owner);

    const res = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "assign", assignedToUserId: thirdMember.id },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ count: 2 });

    const notifications = await prisma.notification.findMany({
      orderBy: [{ issueId: "asc" }, { recipientId: "asc" }],
    });
    const byIssue = (id: number) =>
      notifications
        .filter((n) => n.issueId === id)
        .map((n) => n.recipientId)
        .sort();
    const expectedRecipients = [member.id, otherMember.id, thirdMember.id].sort();
    expect(byIssue(issueA.id)).toEqual(expectedRecipients);
    expect(byIssue(issueB.id)).toEqual(expectedRecipients);
    expect(notifications.every((n) => n.reason === "ACTIVITY")).toBe(true);
    // Actor (owner) and departed member (formerMember) are excluded.
    expect(notifications.some((n) => n.recipientId === owner.id)).toBe(false);
    expect(notifications.some((n) => n.recipientId === formerMember.id)).toBe(
      false
    );

    // One `after()` callback for realtime signal + at most one batched push callback.
    expect(vi.mocked(after)).toHaveBeenCalledTimes(2);
    const findManySpy = vi.spyOn(prisma.notification, "findMany");
    const publishBodies = await flushAfter();
    expect(findManySpy).toHaveBeenCalledTimes(1);
    findManySpy.mockRestore();
    expect(publishBodies).toHaveLength(1);
    const notifiedRooms = publishBodies[0].messages
      .filter((m) => m.event === "notified")
      .map((m) => m.room)
      .sort();
    // Each user receives a single realtime notified event across both issues.
    expect(notifiedRooms).toEqual(
      expectedRecipients.map((id) => `user:${id}`).sort()
    );

    // Push fires for each changed issue's subscribed recipients (member & otherMember).
    expect(sendPushMock).toHaveBeenCalledTimes(4);
  });

  it("bulk-updates priority and dueDate (set & clear) with IssueChange and no notification or push", async () => {
    signInAs(owner);

    const prioRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "priority", priority: "LOW" },
    });
    expect(prioRes.status).toBe(200);
    expect(prioRes.json).toEqual({ count: 2 });

    const dueRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "dueDate", dueDate: "2026-12-30" },
    });
    expect(dueRes.status).toBe(200);
    expect(dueRes.json).toEqual({ count: 2 });

    const clearRes = await postBulk(group.id, {
      issueIds: [issueA.id],
      action: { type: "dueDate", dueDate: null },
    });
    expect(clearRes.status).toBe(200);
    expect(clearRes.json).toEqual({ count: 1 });

    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).dueDate
    ).toBeNull();
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueB.id } })).dueDate
    ).toEqual(new Date("2026-12-30T00:00:00.000Z"));

    const dueChanges = await prisma.issueChange.findMany({
      where: { field: "DUE_DATE" },
      orderBy: { id: "asc" },
    });
    expect(dueChanges).toHaveLength(3);
    expect(dueChanges[2]).toMatchObject({
      issueId: issueA.id,
      oldValue: "2026-12-30",
      newValue: null,
    });

    expect(await prisma.notification.count()).toBe(0);
    await flushAfter();
    expect(sendPushMock).not.toHaveBeenCalled();
  });

  it("bulk-adds labels idempotently, removes labels, rejects foreign labels, and enforces MAX_LABELS_PER_ISSUE atomically", async () => {
    const label = await prisma.label.create({
      data: { groupId: group.id, name: "Bug", color: "red" },
    });
    const foreignLabel = await prisma.label.create({
      data: { groupId: otherGroup.id, name: "Secret", color: "gray" },
    });
    await prisma.issueLabel.create({
      data: { issueId: issueA.id, labelId: label.id },
    });
    signInAs(owner);

    // Foreign label rejected on both addLabel and removeLabel.
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id],
          action: { type: "addLabel", labelId: foreignLabel.id },
        })
      ).status
    ).toBe(400);
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id],
          action: { type: "removeLabel", labelId: foreignLabel.id },
        })
      ).status
    ).toBe(400);

    // Adding label to [issueA (already has it), issueB] adds only to issueB.
    const addRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "addLabel", labelId: label.id },
    });
    expect(addRes.status).toBe(200);
    expect(addRes.json).toEqual({ count: 1 });
    expect(await prisma.issueLabel.count({ where: { labelId: label.id } })).toBe(
      2
    );

    // Remove label from both issues.
    const removeRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "removeLabel", labelId: label.id },
    });
    expect(removeRes.status).toBe(200);
    expect(removeRes.json).toEqual({ count: 2 });
    expect(await prisma.issueLabel.count({ where: { labelId: label.id } })).toBe(
      0
    );

    // Atomic MAX_LABELS_PER_ISSUE enforcement: issueB already has 10 labels.
    const extraLabels = await prisma.label.createManyAndReturn({
      data: Array.from({ length: MAX_LABELS_PER_ISSUE }, (_, idx) => ({
        groupId: group.id,
        name: `L${idx}`,
        color: "blue",
      })),
    });
    await prisma.issueLabel.createMany({
      data: extraLabels.map((l) => ({ issueId: issueB.id, labelId: l.id })),
    });

    // Already having the target label at the cap is idempotent and skips it.
    const idempotentAtCap = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "addLabel", labelId: extraLabels[0].id },
    });
    expect(idempotentAtCap.status).toBe(200);
    expect(idempotentAtCap.json).toEqual({ count: 1 });
    await prisma.issueLabel.deleteMany({
      where: { issueId: issueA.id, labelId: extraLabels[0].id },
    });

    // Adding a NEW label to [issueA, issueB] fails with 400 and rolls back issueA too.
    const capRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "addLabel", labelId: label.id },
    });
    expect(capRes.status).toBe(400);
    expect(
      await prisma.issueLabel.count({
        where: { issueId: issueA.id, labelId: label.id },
      })
    ).toBe(0);
    expect(
      await prisma.issueLabel.count({
        where: { issueId: issueB.id, labelId: label.id },
      })
    ).toBe(0);
  });

  it("bulk-deletes issues, enqueues attachments in PendingStorageDelete, and deletes objects via after()", async () => {
    const comment = await prisma.comment.create({
      data: { issueId: issueA.id, authorId: owner.id, body: "File attached" },
    });
    await prisma.attachment.createMany({
      data: [
        {
          issueId: issueA.id,
          uploaderId: owner.id,
          scope: "ISSUE",
          storageKey: "groups/1/issues/a/ready.png",
          filename: "ready.png",
          mimeType: "image/png",
          size: 100,
          status: "READY",
        },
        {
          issueId: issueA.id,
          commentId: comment.id,
          uploaderId: owner.id,
          scope: "COMMENT",
          storageKey: "groups/1/issues/a/pending.pdf",
          filename: "pending.pdf",
          mimeType: "application/pdf",
          size: 200,
          status: "PENDING",
        },
      ],
    });
    signInAs(owner);

    const res = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "delete" },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ count: 2 });

    expect(
      await prisma.issue.count({ where: { id: { in: [issueA.id, issueB.id] } } })
    ).toBe(0);

    const queued = await prisma.pendingStorageDelete.findMany({
      orderBy: { storageKey: "asc" },
    });
    expect(queued.map((q) => q.storageKey)).toEqual([
      "groups/1/issues/a/pending.pdf",
      "groups/1/issues/a/ready.png",
    ]);

    const publishBodies = await flushAfter();
    expect(publishBodies).toHaveLength(1);
    expect(publishBodies[0].messages).toEqual([
      { room: `group:${group.id}`, event: "changed", data: { groupId: group.id } },
    ]);

    const deletedKeys = storageMocks.deleteObjects.mock.calls.flatMap(
      (args) => args[0]
    );
    expect(deletedKeys.sort()).toEqual([
      "groups/1/issues/a/pending.pdf",
      "groups/1/issues/a/ready.png",
    ]);

    // READY row is drained after R2 confirms delete; PENDING row stays until grace TTL.
    const remaining = await prisma.pendingStorageDelete.findMany();
    expect(remaining.map((q) => q.storageKey)).toEqual([
      "groups/1/issues/a/pending.pdf",
    ]);
  });

  it("enforces member RBAC atomically across edit, assign, delete, and non-member assignee", async () => {
    const label = await prisma.label.create({
      data: { groupId: group.id, name: "UI", color: "teal" },
    });
    // issueA is authored by owner and assigned to member -> editable, NOT assignable/deletable by member.
    // issueB is authored by owner and unassigned -> NOT editable by member.
    const authoredByMember = await createIssue({
      group,
      author: member,
      title: "Member authored issue",
    });
    signInAs(member);

    // Member can edit status/priority/dueDate/addLabel on authored + assigned issues.
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id, authoredByMember.id],
          action: { type: "status", status: "IN_PROGRESS" },
        })
      ).status
    ).toBe(200);
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id, authoredByMember.id],
          action: { type: "priority", priority: "HIGH" },
        })
      ).status
    ).toBe(200);
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id, authoredByMember.id],
          action: { type: "dueDate", dueDate: "2026-12-31" },
        })
      ).status
    ).toBe(200);
    expect(
      (
        await postBulk(group.id, {
          issueIds: [issueA.id, authoredByMember.id],
          action: { type: "addLabel", labelId: label.id },
        })
      ).status
    ).toBe(200);
    vi.mocked(after).mockClear();

    // Including 1 uneditable issue (issueB) returns 403 and leaves ALL issues untouched.
    const uneditableRes = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "status", status: "CLOSED" },
    });
    expect(uneditableRes.status).toBe(403);
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueA.id } })).status
    ).toBe("IN_PROGRESS");
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueB.id } })).status
    ).toBe("OPEN");
    expect(await flushAfter()).toEqual([]);

    // Member assigned to issueA (not author) gets 403 on bulk assign & delete with zero mutations.
    const assignDenied = await postBulk(group.id, {
      issueIds: [authoredByMember.id, issueA.id],
      action: { type: "assign", assignedToUserId: otherMember.id },
    });
    expect(assignDenied.status).toBe(403);
    expect(
      (
        await prisma.issue.findUniqueOrThrow({
          where: { id: authoredByMember.id },
        })
      ).assignedToUserId
    ).toBeNull();

    const deleteDenied = await postBulk(group.id, {
      issueIds: [authoredByMember.id, issueA.id],
      action: { type: "delete" },
    });
    expect(deleteDenied.status).toBe(403);
    expect(
      await prisma.issue.count({
        where: { id: { in: [authoredByMember.id, issueA.id] } },
      })
    ).toBe(2);

    // Assigning to a non-member returns 400 with zero mutations.
    signInAs(owner);
    const nonMemberAssign = await postBulk(group.id, {
      issueIds: [issueA.id, issueB.id],
      action: { type: "assign", assignedToUserId: outsider.id },
    });
    expect(nonMemberAssign.status).toBe(400);
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issueB.id } }))
        .assignedToUserId
    ).toBeNull();

    // 404 (missing/foreign issue) and 403 (forbidden actor) take precedence over 400 non-member assignee.
    const foreignWithBadAssignee = await postBulk(group.id, {
      issueIds: [issueA.id, foreignIssue.id],
      action: { type: "assign", assignedToUserId: outsider.id },
    });
    expect(foreignWithBadAssignee.status).toBe(404);

    signInAs(member);
    const forbiddenWithBadAssignee = await postBulk(group.id, {
      issueIds: [authoredByMember.id, issueA.id],
      action: { type: "assign", assignedToUserId: outsider.id },
    });
    expect(forbiddenWithBadAssignee.status).toBe(403);
  });
});
