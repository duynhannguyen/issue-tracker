import { readFileSync } from "node:fs";
import vm from "node:vm";
import type { Group, Issue, User } from "@prisma/client";
import axios from "axios";
import { after, NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  syncPushSubscriptionWithSession,
  unsubscribeBrowserPush,
} from "@/app/_notifications/pushClient";
import { DELETE, GET, POST } from "@/app/api/push/subscribe/route";
import { PATCH as patchIssue } from "@/app/api/issue/[id]/route";
import { POST as postComment } from "@/app/api/issue/[id]/comments/route";
import { DEMO_EMAIL, FAKE_EMAIL_DOMAIN } from "@/lib/demo";
import {
  deliverBulkPush,
  deliverPush,
  isPrivateOrReservedIp,
  isPushEnabled,
} from "@/lib/push";
import { sendPushRequest } from "@/lib/pushRequest";
import {
  isSafePushEndpoint,
  PUSH_MAX_SUBSCRIPTIONS_PER_USER,
  PUSH_REQUEST_TIMEOUT_MS,
  PUSH_TITLE,
  PUSH_TTL_SECONDS,
  urlBase64ToUint8Array,
} from "@/lib/pushConstants";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

vi.mock("@/lib/pushRequest", () => ({ sendPushRequest: vi.fn() }));

const sendPushMock = vi.mocked(sendPushRequest);

const validSub = (n = 1) => ({
  endpoint: `https://push.example.test/sub/${n}`,
  keys: { p256dh: `p256dh-key-${n}`, auth: `auth-key-${n}` },
});

const callWithMethod = async (
  handler: Function,
  method: string,
  body?: unknown,
  params: Record<string, string> = {},
  query = ""
) => {
  const request = new NextRequest(`http://localhost/api/test${query}`, {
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
    vi.stubEnv(
      "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
      "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U"
    );
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
    sendPushMock.mockReset();
    sendPushMock.mockResolvedValue();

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

  it("validates push endpoints and private/reserved IPs against SSRF", () => {
    expect(isSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(
      true
    );
    expect(isSafePushEndpoint("https://push.example.test:443/sub/1")).toBe(
      true
    );

    for (const unsafe of [
      "",
      "https://",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://localhost/sub",
      "https://sub.localhost/sub",
      "https://printer.local/sub",
      "https://metadata.internal/sub",
      "https://intranet/sub",
      "https://127.0.0.1/sub",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.1/sub",
      "https://192.168.1.1/sub",
      "https://0x7f000001/sub",
      "https://2130706433/sub",
      "https://[::1]/sub",
      "https://user:pass@push.example.test/sub",
      "https://push.example.test:8443/sub",
    ]) {
      expect(isSafePushEndpoint(unsafe)).toBe(false);
    }

    for (const privateIp of [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:0:7f00:1",
      "::127.0.0.1",
      "64:ff9b::a00:1",
      "64:ff9b:1::a00:1",
      "2002:a00:1::1",
      "2001:db8::1",
      "100::1",
      "198.18.0.1",
      "198.19.255.255",
      "192.0.0.1",
      "192.0.2.1",
      "240.0.0.1",
      "255.255.255.255",
      "fe80::1%eth0",
      "ff02::1",
      "not-an-ip",
      "fe80::1",
      "fd00::1",
    ]) {
      expect(isPrivateOrReservedIp(privateIp)).toBe(true);
    }
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("172.32.0.1")).toBe(false);
    expect(isPrivateOrReservedIp("198.20.0.1")).toBe(false);
    expect(isPrivateOrReservedIp("::ffff:8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false);
    expect(isPrivateOrReservedIp("2001:4860:4860::8888")).toBe(false);
  });

  it("service worker blocks protocol-relative open redirects", () => {
    const swSource = readFileSync("public/sw.js", "utf8");
    const listeners: Record<string, Function> = {};
    const shown: { title: string; options: { body: string; data: { url: string } } }[] = [];
    const opened: string[] = [];

    const context = {
      URL,
      self: {
        location: { origin: "https://issue-tracker-rose.vercel.app" },
        addEventListener: (type: string, fn: Function) => {
          listeners[type] = fn;
        },
        registration: {
          showNotification: async (
            title: string,
            options: { body: string; data: { url: string } }
          ) => {
            shown.push({ title, options });
          },
        },
        clients: {
          matchAll: async () => [],
          openWindow: async (url: string) => {
            opened.push(url);
          },
        },
      },
    };
    vm.runInNewContext(swSource, context);

    let pendingPromise: Promise<unknown> | undefined;
    for (const malicious of ["//evil.com/phish", "/\\evil.com", "https://evil.com"]) {
      listeners.push({
        data: { json: () => ({ title: "T", body: "B", url: malicious }) },
        waitUntil: (p: Promise<unknown>) => {
          pendingPromise = p;
        },
      });
      expect(shown.at(-1)?.options.data.url).toBe("/dashboard/groups");

      listeners.notificationclick({
        notification: { close: () => {}, data: { url: malicious } },
        waitUntil: (p: Promise<unknown>) => {
          pendingPromise = p;
        },
      });
    }
    return Promise.resolve(pendingPromise).then(() => {
      expect(opened).toEqual([
        "https://issue-tracker-rose.vercel.app/dashboard/groups",
        "https://issue-tracker-rose.vercel.app/dashboard/groups",
        "https://issue-tracker-rose.vercel.app/dashboard/groups",
      ]);
    });
  });

  it("reports push disabled when VAPID env vars are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(isPushEnabled()).toBe(false);

    signInAs(member);
    const res = await call(POST, { body: validSub(1) });
    expect(res.status).toBe(404);
  });

  it("requires auth, blocks demo users, and rejects unsafe SSRF endpoints", async () => {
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
    for (const badEndpoint of [
      "http://insecure.example/sub",
      "https://",
      "https://127.0.0.1/sub",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/sub",
    ]) {
      const bad = await call(POST, {
        body: { ...validSub(1), endpoint: badEndpoint },
      });
      expect(bad.status).toBe(400);
    }
  });

  it("prevents endpoint hijacking, enforces cap on reassignment, and checks per-endpoint status", async () => {
    signInAs(member);
    expect((await call(POST, { body: validSub(1) })).status).toBe(201);
    expect(
      (
        await callWithMethod(
          GET,
          "GET",
          undefined,
          {},
          `?endpoint=${encodeURIComponent(validSub(1).endpoint)}`
        )
      ).json.subscribed
    ).toBe(true);

    // On account switch before re-subscribing, GET reports subscribed: false for owner.
    signInAs(owner);
    expect(
      (
        await callWithMethod(
          GET,
          "GET",
          undefined,
          {},
          `?endpoint=${encodeURIComponent(validSub(1).endpoint)}`
        )
      ).json.subscribed
    ).toBe(false);

    // Knowing the endpoint URL without matching browser keys cannot hijack it.
    const hijack = await call(POST, {
      body: {
        endpoint: validSub(1).endpoint,
        keys: { p256dh: "wrong-key", auth: "wrong-auth" },
      },
    });
    expect(hijack.status).toBe(409);
    expect(
      (
        await prisma.pushSubscription.findUnique({
          where: { endpoint: validSub(1).endpoint },
        })
      )?.userId
    ).toBe(member.id);

    // Fill owner to the cap (endpoints 2..11 = 10 subscriptions).
    for (let i = 2; i <= PUSH_MAX_SUBSCRIPTIONS_PER_USER + 1; i++) {
      expect((await call(POST, { body: validSub(i) })).status).toBe(201);
    }

    // At the cap, a reassigned endpoint replaces the oldest subscription, so
    // rows left behind by expired sessions can't lock the user out.
    expect((await call(POST, { body: validSub(1) })).status).toBe(201);
    const endpoints = async () =>
      (
        await prisma.pushSubscription.findMany({ where: { userId: owner.id } })
      ).map((row) => row.endpoint);
    let current = await endpoints();
    expect(current).toHaveLength(PUSH_MAX_SUBSCRIPTIONS_PER_USER);
    expect(current).toContain(validSub(1).endpoint);
    expect(current).not.toContain(validSub(2).endpoint);

    // A new endpoint does the same, and the reassigned one counts as new.
    expect((await call(POST, { body: validSub(12) })).status).toBe(201);
    current = await endpoints();
    expect(current).toHaveLength(PUSH_MAX_SUBSCRIPTIONS_PER_USER);
    expect(current).toContain(validSub(1).endpoint);
    expect(current).not.toContain(validSub(3).endpoint);

    // Member cannot delete owner's reassigned endpoint.
    signInAs(member);
    await callWithMethod(DELETE, "DELETE", { endpoint: validSub(1).endpoint });
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: validSub(1).endpoint },
      })
    ).not.toBeNull();
  });

  it("pushes for assignee, status change, and comment with timeout & TTL options, never for priority", async () => {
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
    expect(sendPushMock).not.toHaveBeenCalled();

    // 2. Assign task
    await callWithMethod(
      patchIssue,
      "PATCH",
      { assignedToUserId: member.id },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    expect(sendPushMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPushMock.mock.calls[0][1] as string)).toEqual(
      {
        title: PUSH_TITLE,
        body: 'ana assigned you to "Fix login bug"',
        url: `/issues/${issue.id}`,
      }
    );
    expect(sendPushMock.mock.calls[0][2]).toMatchObject({
      TTL: PUSH_TTL_SECONDS,
      timeoutMs: PUSH_REQUEST_TIMEOUT_MS,
    });

    // 3. Status change
    sendPushMock.mockClear();
    await callWithMethod(
      patchIssue,
      "PATCH",
      { status: "IN_PROGRESS" },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    expect(sendPushMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPushMock.mock.calls[0][1] as string)).toEqual(
      {
        title: PUSH_TITLE,
        body: 'ana changed "Fix login bug" to In progress',
        url: `/issues/${issue.id}`,
      }
    );

    // 4. Comment
    sendPushMock.mockClear();
    await call(postComment, {
      params: { id: String(issue.id) },
      body: { body: "Please check this" },
    });
    await runQueuedPush();
    expect(sendPushMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPushMock.mock.calls[0][1] as string)).toEqual(
      {
        title: PUSH_TITLE,
        body: 'ana commented on "Fix login bug"',
        url: `/issues/${issue.id}`,
      }
    );
  });

  it("never pushes when only dueDate or labelIds change", async () => {
    const label = await prisma.label.create({
      data: { groupId: group.id, name: "Backend", color: "purple" },
    });
    await prisma.pushSubscription.create({
      data: {
        userId: member.id,
        endpoint: validSub(1).endpoint,
        p256dh: validSub(1).keys.p256dh,
        auth: validSub(1).keys.auth,
      },
    });
    signInAs(owner);

    // Assign member first so member is an involved subscriber.
    await callWithMethod(
      patchIssue,
      "PATCH",
      { assignedToUserId: member.id },
      { id: String(issue.id) }
    );
    await runQueuedPush();
    const notiCountAfterAssign = await prisma.notification.count();
    sendPushMock.mockClear();

    const dueRes = await callWithMethod(
      patchIssue,
      "PATCH",
      { dueDate: "2026-12-30" },
      { id: String(issue.id) }
    );
    expect(dueRes.status).toBe(200);
    await runQueuedPush();
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(
      (await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } }))
        .dueDate
    ).toEqual(new Date("2026-12-30T00:00:00.000Z"));

    const labelRes = await callWithMethod(
      patchIssue,
      "PATCH",
      { labelIds: [label.id] },
      { id: String(issue.id) }
    );
    expect(labelRes.status).toBe(200);
    await runQueuedPush();
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(
      await prisma.issueLabel.findMany({ where: { issueId: issue.id } })
    ).toEqual([{ issueId: issue.id, labelId: label.id }]);

    const clearRes = await callWithMethod(
      patchIssue,
      "PATCH",
      { dueDate: null, labelIds: [] },
      { id: String(issue.id) }
    );
    expect(clearRes.status).toBe(200);
    await runQueuedPush();
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(await prisma.notification.count()).toBe(notiCountAfterAssign);
  });

  it("skips demo/fake/read rows and deletes 410 or unsafe DB endpoints", async () => {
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
          endpoint: "https://127.0.0.1/legacy-ssrf",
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

    sendPushMock
      .mockRejectedValueOnce({ statusCode: 410 })
      .mockRejectedValueOnce({ statusCode: 500 });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await deliverPush({
      issueId: issue.id,
      recipientIds: [demoUser.id, fakeUser.id, member.id],
      events: [{ commentId: comment.id }],
    });
    errorSpy.mockRestore();

    // Only the 2 safe member endpoints were called; unsafe 127.0.0.1 & 410 were deleted.
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://127.0.0.1/legacy-ssrf" },
      })
    ).toBeNull();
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
    sendPushMock.mockClear();
    await prisma.notification.updateMany({
      where: { recipientId: member.id },
      data: { readAt: new Date() },
    });
    await deliverPush({
      issueId: issue.id,
      recipientIds: [member.id],
      events: [{ commentId: comment.id }],
    });
    expect(sendPushMock).not.toHaveBeenCalled();
  });

  it("deliverBulkPush uses one notification query, respects per-change recipients, and deletes expired/unsafe subscriptions in one batch", async () => {
    const otherIssue = await createIssue({
      group,
      author: owner,
      title: "Second bug",
    });
    const [changeA, changeB] = await prisma.issueChange.createManyAndReturn({
      data: [
        {
          issueId: issue.id,
          actorId: owner.id,
          field: "STATUS",
          oldValue: "OPEN",
          newValue: "CLOSED",
        },
        {
          issueId: otherIssue.id,
          actorId: owner.id,
          field: "STATUS",
          oldValue: "OPEN",
          newValue: "IN_PROGRESS",
        },
      ],
    });
    await prisma.pushSubscription.createMany({
      data: [
        {
          userId: member.id,
          endpoint: "https://push.example.test/member-ok",
          p256dh: "k1",
          auth: "a1",
        },
        {
          userId: member.id,
          endpoint: "https://127.0.0.1/bulk-unsafe",
          p256dh: "k2",
          auth: "a2",
        },
        {
          userId: owner.id,
          endpoint: "https://push.example.test/owner-410",
          p256dh: "k3",
          auth: "a3",
        },
      ],
    });
    // owner has a notification for changeA too, but only member is listed in job A.
    await prisma.notification.createMany({
      data: [
        { recipientId: member.id, issueId: issue.id, changeId: changeA.id },
        { recipientId: owner.id, issueId: issue.id, changeId: changeA.id },
        { recipientId: owner.id, issueId: otherIssue.id, changeId: changeB.id },
      ],
    });

    sendPushMock
      .mockResolvedValueOnce()
      .mockRejectedValueOnce({ statusCode: 410 });

    const findManySpy = vi.spyOn(prisma.notification, "findMany");
    const deleteManySpy = vi.spyOn(prisma.pushSubscription, "deleteMany");

    await deliverBulkPush([
      {
        issueId: issue.id,
        recipientIds: [member.id],
        events: [{ changeId: changeA.id }],
      },
      {
        issueId: otherIssue.id,
        recipientIds: [owner.id],
        events: [{ changeId: changeB.id }],
      },
    ]);

    expect(findManySpy).toHaveBeenCalledTimes(1);
    expect(deleteManySpy).toHaveBeenCalledTimes(1);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    const urls = sendPushMock.mock.calls
      .map((call) => JSON.parse(call[1] as string).url)
      .sort();
    expect(urls).toEqual([`/issues/${issue.id}`, `/issues/${otherIssue.id}`].sort());
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://127.0.0.1/bulk-unsafe" },
      })
    ).toBeNull();
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://push.example.test/owner-410" },
      })
    ).toBeNull();
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: "https://push.example.test/member-ok" },
      })
    ).not.toBeNull();

    findManySpy.mockRestore();
    deleteManySpy.mockRestore();
  });

  it("cleans up browser push subscription on sign-out, session expiry, and account switch", async () => {
    const unsubscribe = vi.fn(async () => true);
    const fakeSub = {
      endpoint: "https://push.example.test/browser-1",
      unsubscribe,
    };
    vi.stubGlobal("window", {
      PushManager: {},
      Notification: { permission: "granted" },
    });
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn(async () => ({
          pushManager: { getSubscription: vi.fn(async () => fakeSub) },
        })),
      },
    });

    try {
      const delSpy = vi
        .spyOn(axios, "delete")
        .mockResolvedValueOnce({ data: {} })
        .mockRejectedValueOnce(new Error("401"));
      const getSpy = vi.spyOn(axios, "get");

      // Explicit sign-out notifies server and unsubscribes browser.
      await unsubscribeBrowserPush({ notifyServer: true });
      expect(delSpy).toHaveBeenCalledWith("/api/push/subscribe", {
        data: { endpoint: fakeSub.endpoint },
      });
      expect(unsubscribe).toHaveBeenCalledTimes(1);

      // Even if server DELETE fails (e.g. session expired), browser still unsubscribes.
      await unsubscribeBrowserPush({ notifyServer: true });
      expect(unsubscribe).toHaveBeenCalledTimes(2);

      // next-auth also says "unauthenticated" when its request failed, so only
      // a clear "no session" answer from the server unsubscribes.
      getSpy.mockRejectedValueOnce(new Error("Network Error"));
      await syncPushSubscriptionWithSession("unauthenticated");
      getSpy.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
      await syncPushSubscriptionWithSession("unauthenticated");
      getSpy.mockResolvedValueOnce({ data: "<html>Wi-Fi login</html>" });
      await syncPushSubscriptionWithSession("unauthenticated");
      expect(unsubscribe).toHaveBeenCalledTimes(2);

      getSpy.mockResolvedValueOnce({ data: {} });
      await syncPushSubscriptionWithSession("unauthenticated");
      expect(getSpy).toHaveBeenLastCalledWith("/api/auth/session");
      expect(unsubscribe).toHaveBeenCalledTimes(3);

      // Authenticated session matching server keeps subscription.
      getSpy.mockResolvedValueOnce({
        data: { enabled: true, subscribed: true, demoBlocked: false },
      });
      await syncPushSubscriptionWithSession("authenticated");
      expect(unsubscribe).toHaveBeenCalledTimes(3);

      // Authenticated session for a different account unsubscribes stale subscription.
      getSpy.mockResolvedValueOnce({
        data: { enabled: true, subscribed: false, demoBlocked: false },
      });
      await syncPushSubscriptionWithSession("authenticated");
      expect(unsubscribe).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});
