import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as MEMBERS } from "@/app/api/groups/[groupId]/members/route";
import { GET as GROUPS } from "@/app/api/groups/route";
import { POST as COMMENT } from "@/app/api/issue/[id]/comments/route";
import { PATCH } from "@/app/api/issue/[id]/route";
import { GET as ME } from "@/app/api/me/route";
import { hashToken } from "@/lib/apiTokens";
import { DEMO_EMAIL } from "@/lib/demo";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createToken,
  createUser,
  resetDb,
  runAfter,
  signInAs,
} from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.unstubAllEnvs());

const bearer = (raw: string) => ({ authorization: `Bearer ${raw}` });

async function setup() {
  const owner = await createUser("owner");
  const member = await createUser("member");
  const group = await createGroup(owner, [member]);
  const issue = await createIssue({ group, author: owner });
  const raw = await createToken(owner);
  return { owner, member, group, issue, raw };
}

describe("who a request is", () => {
  test("a valid token answers with the user and the expiry only", async () => {
    const { owner, raw } = await setup();

    const res = await call(ME, { headers: bearer(raw) });

    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      user: { id: owner.id, name: "owner", email: "owner@test.dev" },
      expiresAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    });
  });

  test("a session on /api/me has no expiry", async () => {
    const { owner } = await setup();
    signInAs(owner);

    const res = await call(ME);

    expect(res.status).toBe(200);
    expect(res.json.expiresAt).toBeNull();
  });

  test("the token wins over the cookie", async () => {
    const { owner, member } = await setup();
    signInAs(owner);

    const res = await call(ME, { headers: bearer(await createToken(member)) });

    expect(res.json.user.id).toBe(member.id);
  });

  test("a bad token does not fall back to the cookie", async () => {
    const { owner } = await setup();
    signInAs(owner);

    const res = await call(ME, { headers: bearer("trk_nope") });

    expect(res.status).toBe(401);
  });

  test("unknown, expired and revoked tokens answer the same", async () => {
    const { owner } = await setup();
    const past = new Date(Date.now() - 1000);
    const raws = [
      "trk_unknown",
      await createToken(owner, { expiresAt: past }),
      await createToken(owner, { revokedAt: past }),
    ];

    const answers = [];
    for (const raw of raws) {
      answers.push(await call(ME, { headers: bearer(raw) }));
    }

    expect(answers[0]).toEqual({
      status: 401,
      json: { error: "Invalid or expired token" },
    });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });

  test("the scheme can be in lower case", async () => {
    const { raw } = await setup();

    const res = await call(ME, { headers: { authorization: `bearer ${raw}` } });

    expect(res.status).toBe(200);
  });

  test("another bearer value is ignored and the session is used", async () => {
    const { owner } = await setup();
    signInAs(owner);

    const res = await call(ME, { headers: bearer("abc") });

    expect(res.json.user.id).toBe(owner.id);
  });

  test("the database holds no raw token", async () => {
    const { raw } = await setup();

    const [row] = await prisma.apiToken.findMany();

    expect(row.tokenHash).toBe(hashToken(raw));
    expect(JSON.stringify(row)).not.toContain(raw);
  });

  test("a demo token works only while the demo is on", async () => {
    const demo = await prisma.user.create({
      data: { name: "Demo", email: DEMO_EMAIL },
    });
    const raw = await createToken(demo);

    vi.stubEnv("DEMO_ENABLED", "true");
    expect((await call(ME, { headers: bearer(raw) })).status).toBe(200);
    vi.stubEnv("DEMO_ENABLED", "");
    expect((await call(ME, { headers: bearer(raw) })).status).toBe(401);
  });

  test("lastUsedAt moves at most once a minute", async () => {
    const { raw } = await setup();
    const use = async () => {
      await call(ME, { headers: bearer(raw) });
      return (await prisma.apiToken.findFirstOrThrow()).lastUsedAt!;
    };
    const age = async (ms: number) => {
      const at = new Date(Date.now() - ms);
      await prisma.apiToken.updateMany({ data: { lastUsedAt: at } });
      return at;
    };

    expect(await use()).toBeInstanceOf(Date);
    const recent = await age(30_000);
    expect(await use()).toEqual(recent);
    const old = await age(61_000);
    expect((await use()).getTime()).toBeGreaterThan(old.getTime());
  });
});

describe("what a token can do", () => {
  test("an outsider's token gets 404 on a group", async () => {
    const { group } = await setup();
    const raw = await createToken(await createUser("outsider"));

    const res = await call(MEMBERS, {
      params: { groupId: String(group.id) },
      headers: bearer(raw),
    });

    expect(res.status).toBe(404);
  });

  test("the token's user sees their own groups", async () => {
    const { group, raw } = await setup();

    const res = await call(GROUPS, { headers: bearer(raw) });

    expect(res.json.groups.map((g: { id: number }) => g.id)).toEqual([group.id]);
  });

  test("a comment signals the group like a web comment", async () => {
    const { issue, raw } = await setup();

    const res = await call(COMMENT, {
      params: { id: String(issue.id) },
      body: { body: "From the terminal" },
      headers: bearer(raw),
    });

    expect(res.status).toBe(201);
    expect((await runAfter()).length).toBeGreaterThan(0);
  });

  test.each([[[]], [["x"]]])(
    "a comment with attachmentIds %j is refused",
    async (attachmentIds) => {
      const { issue, raw } = await setup();

      const res = await call(COMMENT, {
        params: { id: String(issue.id) },
        body: { body: "A file", attachmentIds },
        headers: bearer(raw),
      });

      expect(res.status).toBe(403);
    }
  );

  test("closing an issue records the token's user", async () => {
    const { owner, issue, raw } = await setup();

    const res = await call(PATCH, {
      params: { id: String(issue.id) },
      body: { status: "CLOSED" },
      headers: bearer(raw),
    });

    expect(res.status).toBe(200);
    const changes = await prisma.issueChange.findMany();
    expect(changes).toHaveLength(1);
    expect(changes[0].actorId).toBe(owner.id);
  });
});
