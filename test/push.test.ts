import type { Group, Issue, User } from "@prisma/client";
import { after } from "next/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendNotification } from "web-push";
import { DELETE, GET, POST } from "@/app/api/push/subscribe/route";
import { PATCH as patchIssue } from "@/app/api/issue/[id]/route";
import { POST as postComment } from "@/app/api/issue/[id]/comments/route";
import { DEMO_EMAIL, FAKE_EMAIL_DOMAIN } from "@/lib/demo";
import { deliverPush, isPushEnabled } from "@/lib/push";
import {
  PUSH_MAX_SUBSCRIPTIONS_PER_USER,
  PUSH_TITLE,
  urlBase64ToUint8Array,
} from "@/lib/pushConstants";
import prisma from "@/prisma/client";
import { call, createGroup, createIssue, createUser, resetDb, signInAs } from "./helpers";

vi.mock("web-push", () => ({
  sendNotification: vi.fn(),
}));

const sendNotificationMock = vi.mocked(sendNotification);

const validSub = (n = 1) => ({
  endpoint: `https://push.example.test/sub/${n}`,
  keys: { p256dh: `p256dh-key-${n}`, auth: `auth-key-${n}` },
});

const callWithMethod = async (
  handler: Function,
  method: string,
  body?: unknown,
  params: Record<string, string> = {}
) => {
  const request = new NextRequest("http://localhost/api/test", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response: Response = await handler(request, {
    params: Promise.resolve(params),
  });
  return { status: response.status, json: await response.json() };
};

const runQueuedPush = async () => {
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 204 }));
  try {
    for (const [task] of vi.mocked(after).mock.calls) {
      await (task as () => unknown)();
    }
  } finally {
    vi.mocked(after).mockClear();
    spy.mockRestore();
  }
};

describe("push notifications", () => {
  let owner: User, member: User, demoUser: User, fakeUser: User;
  let group: Group;
  let issue: Issue;

  beforeEach(async () => {
    await resetDb();
    vi.stubEnv("DEMO_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
    sendNotificationMock.mockReset();
    sendNotificationMock.mockResolvedValue({} as never);

    owner = await createUser("ana");
    member = await createUser("ben");
    demoUser = await prisma.user.create({
      data: { name: "Demo", email: DEMO_EMAIL },
    });
    fakeUser = await prisma.user.create({
      data: { name: "Mai", email: `mai${FAKE_EMAIL_DOMAIN}` },
    });
    group = await createGroup(owner, [member, demoUser, fakeUser]);
    issue = await createIssue({ group, author: owner, title: "Fix login bug" });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("urlBase64ToUint8Array decodes base64url bytes", () => {
    const bytes = urlBase64ToUint8Array("AQID");
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });

  it("reports push disabled when VAPID env vars are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(isPushEnabled()).toBe(false);

    signInAs(member);
    const res = await call(POST, { body: validSub(1) });
    expect(res.status).toBe(404);
  });

  it("requires auth, blocks demo users, and validates https endpoints", async () => {
    expect((await callWithMethod(GET, "GET")).status).toBe(401);
    expect((await call(POST, { body: validSub(1) })).status).toBe(401);

    signInAs(demoUser);
    const statusRes = await callWithMethod(GET, "GET");
    expect(statusRes.json).toEqual({
      enabled: true,
      subscribed: false,
      demoBlocked: true,
    });
    const blocked = await call(POST, { body: validSub(1) });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toBe(
      "Push notifications are turned off in the demo."
    );

    signInAs(member);
    const bad = await call(POST, {
      body: { ...validSub(1), endpoint: "http://insecure.example/sub" },
    });
    expect(bad.status).toBe(400);
  });

  it("subscribes, reassigns endpoint on account switch, enforces cap, and unsubscribes own only", async () => {
    signInAs(member);
    expect((await call(POST, { body: validSub(1) })).status).toBe(201);
    expect((await callWithMethod(GET, "GET")).json).toEqual({
      enabled: true,
      subscribed: true,
      demoBlocked: false,
    });

    // Another user subscribing the same browser endpoint takes ownership.
    signInAs(owner);
    expect((await call(POST, { body: validSub(1) })).status).toBe(201);
    const saved = await prisma.pushSubscription.findUnique({
      where: { endpoint: validSub(1).endpoint },
    });
    expect(saved?.userId).toBe(owner.id);

    // Member cannot delete owner's reassigned endpoint.
    signInAs(member);
    await callWithMethod(DELETE, "DELETE", { endpoint: validSub(1).endpoint });
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: validSub(1).endpoint },
      })
    ).not.toBeNull();

    // Enforce cap for owner (already owns endpoint 1).
    signInAs(owner);
    for (let i = 2; i <= PUSH_MAX_SUBSCRIPTIONS_PER_USER; i++) {
      expect((await call(POST, { body: validSub(i) })).status).toBe(201);
    }
    expect(
      (await call(POST, { body: validSub(PUSH_MAX_SUBSCRIPTIONS_PER_USER + 1) }))
        .status
    ).toBe(400);

    // Owner deletes their own endpoint.
    await callWithMethod(DELETE, "DELETE", { endpoint: validSub(1).endpoint });
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: validSub(1).endpoint },
      })
    ).toBeNull();
  });

  it("pushes for assignee, status change, and comment, but never for priority", async () => {
    await prisma.pushSubscription.create({
      data: {
        userId: member.id,
        endpoint: validSub(1).endpoint,
        p256dh: validSub(1).keys.p256dh,
        auth: validSub(1).keys.auth,
      },
    });
    signInAs(owner);

    // 1. Priority only -> no push
    await callWithMethod(
      patchIssue,
      "PATCH",
      { priority: "HIGH" },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    expect(sendNotificationMock).not.toHaveBeenCalled();

    // 2. Assign task
    await callWithMethod(
      patchIssue,
      "PATCH",
      { assignedToUserId: member.id },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendNotificationMock.mock.calls[0][1] as string)).toEqual({
      title: PUSH_TITLE,
      body: 'ana assigned you to "Fix login bug"',
      url: `/issues/${issue.id}`,
    });

    // 3. Status change
    sendNotificationMock.mockClear();
    await callWithMethod(
      patchIssue,
      "PATCH",
      { status: "IN_PROGRESS" },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendNotificationMock.mock.calls[0][1] as string)).toEqual({
      title: PUSH_TITLE,
      body: 'ana changed "Fix login bug" to In progress',
      url: `/issues/${issue.id}`,
    });

    // 4. Comment
    sendNotificationMock.mockClear();
    await call(postComment, {
      params: { id: String(issue.id) },
      body: { body: "Please check this" },
    });
    await runQueuedPush();
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendNotificationMock.mock.calls[0][1] as string)).toEqual({
      title: PUSH_TITLE,
      body: 'ana commented on "Fix login bug"',
      url: `/issues/${issue.id}`,
    });
  });

  it("skips demo user, fake emails, and read notifications, and deletes 410 expired subscriptions", async () => {
    await prisma.pushSubscription.createMany({
      data: [
        {
          userId: demoUser.id,
          endpoint: "https://push.example.test/demo",
          p256dh: "k",
          auth: "a",
        },
        {
          userId: fakeUser.id,
          endpoint: "https://push.example.test/fake",
          p256dh: "k",
          auth: "a",
        },
        {
          userId: member.id,
          endpoint: "https://push.example.test/gone",
          p256dh: "k",
          auth: "a",
        },
        {
          userId: member.id,
          endpoint: "https://push.example.test/temp-fail",
          p256dh: "k",
          auth: "a",
        },
      ],
    });
    const comment = await prisma.comment.create({
      data: { issueId: issue.id, authorId: owner.id, body: "Hi" },
    });
    await prisma.notification.createMany({
      data: [
        {
          recipientId: demoUser.id,
          issueId: issue.id,
          commentId: comment.id,
        },
        {
          recipientId: fakeUser.id,
          issueId: issue.id,
          commentId: comment.id,
        },
        {
          recipientId: member.id,
          issueId: issue.id,
          commentId: comment.id,
        },
      ],
    });

    sendNotificationMock
      .mockRejectedValueOnce({ statusCode: 410 })
      .mockRejectedValueOnce({ statusCode: 500 });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await deliverPush({
      issueId: issue.id,
      recipientIds: [demoUser.id, fakeUser.id, member.id],
      events: [{ commentId: comment.id }],
    });
    errorSpy.mockRestore();

    // Only member's 2 subscriptions were called; demo & fake were skipped.
    expect(sendNotificationMock).toHaveBeenCalledTimes(2);
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://push.example.test/gone" },
      })
    ).toBeNull();
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://push.example.test/temp-fail" },
      })
    ).not.toBeNull();

    // Already-read notifications are skipped.
    sendNotificationMock.mockClear();
    await prisma.notification.updateMany({
      where: { recipientId: member.id },
      data: { readAt: new Date() },
    });
    await deliverPush({
      issueId: issue.id,
      recipientIds: [member.id],
      events: [{ commentId: comment.id }],
    });
    expect(sendNotificationMock).not.toHaveBeenCalled();
  });
});
