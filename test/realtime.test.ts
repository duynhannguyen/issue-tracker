import type { Comment, Group, Issue, User } from "@prisma/client";
import { jwtVerify } from "jose";
import { format } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DELETE as DELETE_COMMENT,
  PATCH as EDIT_COMMENT,
} from "@/app/api/comments/[id]/route";
import { DELETE as REMOVE_MEMBER } from "@/app/api/groups/[groupId]/members/[userId]/route";
import { POST as POST_GROUP } from "@/app/api/groups/route";
import { POST as ACCEPT } from "@/app/api/invitations/[id]/accept/route";
import { POST as POST_COMMENT } from "@/app/api/issue/[id]/comments/route";
import {
  DELETE as DELETE_ISSUE,
  PATCH as PATCH_ISSUE,
} from "@/app/api/issue/[id]/route";
import { POST as POST_ISSUE } from "@/app/api/issue/route";
import { POST as POST_TOKEN } from "@/app/api/realtime/token/route";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  runAfter,
  signInAs,
  type PublishBody,
} from "./helpers";

let ana: User, ben: User, cat: User;
let group: Group, issue: Issue, comment: Comment;

/** Ana owns the group and wrote the issue. Ben is signed in. */
beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  cat = await createUser("cat");
  group = await createGroup(ana, [ben]);
  issue = await createIssue({ group, author: ana, assignee: ben });
  comment = await prisma.comment.create({
    data: { issueId: issue.id, authorId: ben.id, body: "Same here" },
  });
  signInAs(ben);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const verify = (token: string, audience: string) =>
  jwtVerify(
    token,
    new TextEncoder().encode(process.env.SOCKET_SECRET),
    { algorithms: ["HS256"], audience }
  );

const onIssue = (body?: unknown, id: number = issue.id) => ({
  params: { id: String(id) },
  body,
});
const onComment = (body?: unknown) => ({
  params: { id: String(comment.id) },
  body,
});

const invite = (user: User, to: Group) =>
  prisma.invitation.create({
    data: {
      groupId: to.id,
      email: user.email!,
      invitedById: to.creatorId,
      expiresAt: new Date(Date.now() + 60_000),
      lastSentAt: new Date(),
    },
  });

/** The body we expect to be published about a group or one of its issues. */
function published({
  groupId = group.id,
  issueId,
  notify = [],
  reconnect = [],
}: {
  groupId?: number;
  issueId?: number;
  notify?: User[];
  reconnect?: User[];
}): PublishBody {
  return {
    messages: [
      {
        room: `group:${groupId}`,
        event: "changed",
        data: { groupId, issueId },
      },
      ...notify.map((user) => ({
        room: `user:${user.id}`,
        event: "notified",
        data: {},
      })),
    ],
    reconnectUsers: reconnect.map((user) => user.id),
  };
}

describe("POST /api/realtime/token", () => {
  it("signs a ticket with only the caller's groups", async () => {
    const second = await createGroup(cat, [ben]);
    await createGroup(cat);

    const { status, json } = await call(POST_TOKEN);
    expect(status).toBe(200);

    const { payload } = await verify(json.token, "browser");
    // No other claims, so no name and no email.
    expect(Object.keys(payload).sort()).toEqual([
      "aud",
      "exp",
      "groups",
      "iat",
      "sub",
    ]);
    expect(payload.sub).toBe(ben.id);
    expect((payload.groups as number[]).sort()).toEqual(
      [group.id, second.id].sort()
    );
    expect(payload.exp! - payload.iat!).toBe(60);
  });

  it("refuses signed-out callers", async () => {
    signInAs(null);
    expect((await call(POST_TOKEN)).status).toBe(401);
  });

  it.each(["SOCKET_SECRET", "NEXT_PUBLIC_SOCKET_URL"])(
    "turns realtime off without %s",
    async (name) => {
      vi.stubEnv(name, "");

      expect((await call(POST_TOKEN)).json).toEqual({ token: null });
      signal({ groupId: group.id });
      expect(await runAfter()).toEqual([]);
    }
  );
});

describe("publishing", () => {
  it("publishes ids only", async () => {
    await call(POST_COMMENT, onIssue({ body: "Only on Safari" }));

    expect(await runAfter()).toEqual([
      published({ issueId: issue.id, notify: [ana] }),
    ]);
  });

  it("signs each publish and gives up after 5 seconds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    signal({ groupId: group.id });
    await runAfter(send);

    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toBe("http://socket.test/publish");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    const [scheme, token] = headers.get("Authorization")!.split(" ");
    expect(scheme).toBe("Bearer");

    const { payload } = await verify(token, "publish");
    expect(Object.keys(payload).sort()).toEqual(["aud", "exp", "iat"]);
    expect(payload.exp! - payload.iat!).toBe(60);
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(init.signal).toBe(timeout.mock.results[0].value);
  });

  it("takes an address that ends with a slash", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOCKET_URL", "http://socket.test/");
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    signal({ groupId: group.id });
    await runAfter(send);

    const [url] = send.mock.calls[0] as unknown as [URL];
    expect(String(url)).toBe("http://socket.test/publish");
  });

  it.each<[string, () => Promise<PublishBody>]>([
    [
      "a new issue",
      async () => {
        const { json } = await call(POST_ISSUE, {
          body: {
            title: "Search is slow",
            description: "Ten seconds",
            priority: "LOW",
            groupId: group.id,
          },
        });
        return published({ issueId: json.issue.id });
      },
    ],
    [
      "a deleted issue",
      async () => {
        signInAs(ana);
        await call(DELETE_ISSUE, onIssue());
        return published({ issueId: issue.id });
      },
    ],
    [
      "a changed issue",
      async () => {
        await call(PATCH_ISSUE, onIssue({ status: "CLOSED" }));
        return published({ issueId: issue.id, notify: [ana] });
      },
    ],
    [
      "a change nobody is notified about",
      async () => {
        await call(PATCH_ISSUE, onIssue({ title: "Login is broken" }));
        return published({ issueId: issue.id });
      },
    ],
    [
      "a new comment",
      async () => {
        signInAs(ana);
        await call(POST_COMMENT, onIssue({ body: "Fixed" }));
        return published({ issueId: issue.id, notify: [ben] });
      },
    ],
    [
      "an edited comment",
      async () => {
        await call(EDIT_COMMENT, onComment({ body: "Only on Safari" }));
        return published({ issueId: issue.id });
      },
    ],
    [
      "a deleted comment",
      async () => {
        await call(DELETE_COMMENT, onComment());
        return published({ issueId: issue.id });
      },
    ],
    [
      "a new group",
      async () => {
        const { json } = await call(POST_GROUP, { body: { groupName: "QA" } });
        return published({ groupId: json.group.id, reconnect: [ben] });
      },
    ],
    [
      "an accepted invite",
      async () => {
        const { id } = await invite(cat, group);
        signInAs(cat);
        await call(ACCEPT, { params: { id } });
        return published({ reconnect: [cat] });
      },
    ],
    [
      "a removed member",
      async () => {
        signInAs(ana);
        await call(REMOVE_MEMBER, {
          params: { groupId: String(group.id), userId: ben.id },
        });
        return published({ reconnect: [ben] });
      },
    ],
  ])("publishes %s", async (_change, act) => {
    const expected = await act();
    expect(await runAfter()).toEqual([expected]);
  });

  it("sends nothing when nothing was saved", async () => {
    const { id } = await invite(cat, group);
    signInAs(cat);
    await call(ACCEPT, { params: { id } });
    await runAfter();

    // A second click on the invite.
    expect((await call(ACCEPT, { params: { id } })).status).toBe(200);
    // Cat can't touch Ana's issue or Ben's comment.
    expect((await call(DELETE_ISSUE, onIssue())).status).toBe(403);
    expect(
      (await call(PATCH_ISSUE, onIssue({ status: "CLOSED" }))).status
    ).toBe(403);
    expect((await call(DELETE_COMMENT, onComment())).status).toBe(403);

    signInAs(ben);
    // The same value and the same text again.
    expect(
      (await call(PATCH_ISSUE, onIssue({ status: "OPEN" }))).status
    ).toBe(200);
    expect(
      (await call(EDIT_COMMENT, onComment({ body: comment.body }))).status
    ).toBe(200);
    expect((await call(POST_COMMENT, onIssue({ body: " " }))).status).toBe(400);

    expect(await runAfter()).toEqual([]);
  });

  it.each<[string, string, typeof fetch]>([
    [
      "cannot be reached",
      "ECONNREFUSED",
      // `fetch` puts the reason in `cause`.
      async () => {
        const cause = new Error("connect ECONNREFUSED");
        throw new TypeError("fetch failed", { cause });
      },
    ],
    [
      "answers 500",
      "status 500",
      async () => new Response(null, { status: 500 }),
    ],
  ])("succeeds when the socket server %s", async (_case, reason, broken) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const { status } = await call(POST_COMMENT, onIssue({ body: "Still here" }));
    expect(status).toBe(201);
    await runAfter(broken);

    // One entry that says why, without the token or the secret.
    expect(log).toHaveBeenCalledOnce();
    const line = format(...log.mock.calls[0]);
    expect(line).toMatch(/^Realtime publish failed: /);
    expect(line).toContain(reason);
    expect(line).not.toContain("eyJ");
    expect(line).not.toContain(process.env.SOCKET_SECRET);
  });

  it("succeeds when the address is not a URL", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_SOCKET_URL", "socket.test");

    const { status } = await call(POST_COMMENT, onIssue({ body: "Still here" }));
    expect(status).toBe(201);
    expect(await runAfter()).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
  });
});
