import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as ME } from "@/app/api/me/route";
import { DELETE } from "@/app/api/tokens/[id]/route";
import { GET, POST } from "@/app/api/tokens/route";
import { DEMO_EMAIL } from "@/lib/demo";
import prisma from "@/prisma/client";
import { call, createToken, createUser, resetDb, signInAs } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.unstubAllEnvs());

const DAY = 86_400_000;

async function signedIn(name = "owner") {
  const user = await createUser(name);
  signInAs(user);
  return user;
}

const create = (body: object = { name: "Laptop" }) => call(POST, { body });
const revoke = (id: string) => call(DELETE, { params: { id } });
const useToken = async (secret: string) =>
  (await call(ME, { headers: { authorization: `Bearer ${secret}` } })).status;

describe("creating a token", () => {
  test("returns the secret once and it works", async () => {
    await signedIn();

    const res = await create();

    expect(res.status).toBe(201);
    expect(res.json.secret).toMatch(/^trk_[A-Za-z0-9_-]{43}$/);
    expect(res.json.token.preview).toBe(res.json.secret.slice(0, 8));
    signInAs(null);
    expect(await useToken(res.json.secret)).toBe(200);
  });

  test("lasts 90 days, or what was asked", async () => {
    await signedIn();
    const days = async (body: object) => {
      const { token } = (await create(body)).json;
      return Math.round((Date.parse(token.expiresAt) - Date.now()) / DAY);
    };

    expect(await days({ name: "a" })).toBe(90);
    expect(await days({ name: "b", expiresInDays: 30 })).toBe(30);
  });

  test("the answer must not be cached", async () => {
    await signedIn();
    const response: Response = await POST(
      new (await import("next/server")).NextRequest("http://localhost/api/tokens", {
        method: "POST",
        body: JSON.stringify({ name: "a" }),
      }),
      {} as never
    );

    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test.each([
    { name: "" },
    { name: "a".repeat(51) },
    { name: "a\u0000" },
    { name: "a", expiresInDays: 31 },
  ])("refuses %j", async (body) => {
    await signedIn();

    expect((await create(body)).status).toBe(400);
  });

  test("an 11th active token is refused", async () => {
    const user = await signedIn();
    for (let i = 0; i < 10; i++) await createToken(user);

    const res = await create();

    expect(res).toEqual({
      status: 409,
      json: { error: "You can have 10 active tokens. Revoke one first." },
    });
  });

  test("two requests cannot both take the last place", async () => {
    const user = await signedIn();
    for (let i = 0; i < 9; i++) await createToken(user);

    const answers = await Promise.all([create(), create()]);

    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
  });

  test("expired and revoked tokens do not count", async () => {
    const user = await signedIn();
    const past = new Date(Date.now() - 1000);
    for (let i = 0; i < 9; i++) await createToken(user);
    await createToken(user, { expiresAt: past });
    await createToken(user, { revokedAt: past });

    expect((await create()).status).toBe(201);
  });

  test("the demo user cannot create one", async () => {
    vi.stubEnv("DEMO_ENABLED", "true");
    signInAs(
      await prisma.user.create({ data: { name: "Demo", email: DEMO_EMAIL } })
    );

    expect(await create()).toEqual({
      status: 403,
      json: { error: "API tokens are turned off in the demo." },
    });
  });
});

describe("listing and revoking", () => {
  test("lists only the caller's tokens, without secrets", async () => {
    const other = await createUser("other");
    await createToken(other);
    const user = await signedIn();
    const past = new Date(Date.now() - 1000);
    const raws = [
      await createToken(user),
      await createToken(user, { expiresAt: past }),
      await createToken(user, { expiresAt: past, revokedAt: past }),
    ];

    const res = await call(GET);

    expect(res.json.tokens.map((t: { state: string }) => t.state).sort()).toEqual(
      ["active", "expired", "revoked"]
    );
    const text = JSON.stringify(res.json);
    expect(text).not.toContain("tokenHash");
    for (const raw of raws) expect(text).not.toContain(raw);
  });

  test("a revoked token stops working and stays listed", async () => {
    await signedIn();
    const { token, secret } = (await create()).json;

    const first = await revoke(token.id);
    const at = (await prisma.apiToken.findUniqueOrThrow({
      where: { id: token.id },
    })).revokedAt;
    const second = await revoke(token.id);

    expect(first.json.token.state).toBe("revoked");
    expect(second.status).toBe(200);
    expect(
      (await prisma.apiToken.findUniqueOrThrow({ where: { id: token.id } }))
        .revokedAt
    ).toEqual(at);
    signInAs(null);
    expect(await useToken(secret)).toBe(401);
  });

  test("another user's token, or an unknown id, is not found", async () => {
    const other = await createUser("other");
    await createToken(other);
    const theirs = await prisma.apiToken.findFirstOrThrow();
    await signedIn();

    for (const id of [theirs.id, "nope", "a\u0000"]) {
      expect((await revoke(id)).status, id).toBe(404);
    }
    expect(
      (await prisma.apiToken.findFirstOrThrow()).revokedAt
    ).toBeNull();
  });

  test("signed out gets 401", async () => {
    expect((await call(GET)).status).toBe(401);
    expect((await create()).status).toBe(401);
    expect((await revoke("x")).status).toBe(401);
  });
});
