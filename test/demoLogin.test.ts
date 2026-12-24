import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { authorizeDemo } from "@/app/auth/demoProvider";
import { DEMO_EMAIL } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import prisma from "@/prisma/client";
import { resetDb } from "./helpers";

beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("authorizeDemo", () => {
  test("returns the demo user", async () => {
    await seedDemo(prisma);
    const demo = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_EMAIL },
    });

    expect(await authorizeDemo()).toEqual({
      id: demo.id,
      name: "Demo",
      email: DEMO_EMAIL,
    });
  });

  test("returns null when there is no demo user", async () => {
    expect(await authorizeDemo()).toBeNull();
  });
});

describe("authOptions", () => {
  async function providerIds() {
    vi.resetModules();
    const { default: authOptions } = await import("@/app/auth/authOptions");
    // NextAuth keeps the id we pass under `options` until it parses the list.
    return authOptions.providers.map((p) => p.options?.id ?? p.id);
  }

  test("has no demo provider unless DEMO_ENABLED is true", async () => {
    vi.stubEnv("DEMO_ENABLED", "");
    expect(await providerIds()).toEqual(["google"]);
  });

  test("has the demo provider when DEMO_ENABLED is true", async () => {
    vi.stubEnv("DEMO_ENABLED", "true");
    expect(await providerIds()).toEqual(["google", "demo"]);
  });
});
