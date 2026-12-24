import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/cron/demo-reset/route";
import { DEMO_GROUP_NAME } from "@/lib/demo";
import prisma from "@/prisma/client";
import { resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("DEMO_ENABLED", "true");
  vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
});
afterEach(() => vi.unstubAllEnvs());

const reset = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/demo-reset", {
      headers: authorization ? { authorization } : {},
    })
  );
const demoGroups = () =>
  prisma.group.count({ where: { name: DEMO_GROUP_NAME } });

describe("GET /api/cron/demo-reset", () => {
  test("answers 404 when the demo is off", async () => {
    vi.stubEnv("DEMO_ENABLED", "");

    const res = await reset("Bearer cron-secret-for-tests");

    expect(res.status).toBe(404);
    expect(await demoGroups()).toBe(0);
  });

  test("answers 401 without the secret", async () => {
    expect((await reset()).status).toBe(401);
    expect(await demoGroups()).toBe(0);
  });

  test("answers 401 with a wrong secret", async () => {
    expect((await reset("Bearer wrong")).status).toBe(401);
    expect(await demoGroups()).toBe(0);
  });

  test("never runs when CRON_SECRET is not set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await reset("Bearer ")).status).toBe(401);
    expect((await reset("Bearer undefined")).status).toBe(401);

    vi.unstubAllEnvs();
    vi.stubEnv("DEMO_ENABLED", "true");
    delete process.env.CRON_SECRET;
    expect((await reset("Bearer undefined")).status).toBe(401);
    expect(await demoGroups()).toBe(0);
  });

  test("seeds the demo with the right secret, again and again", async () => {
    const first = await reset("Bearer cron-secret-for-tests");
    const second = await reset("Bearer cron-secret-for-tests");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await second.json()).issueCount).toBe(36);
    expect(await demoGroups()).toBe(1);
  });
});
